"""Deterministic check that every figure in an answer appears in the data the tools returned.

The model is told to quote only numbers from tool results. This is the backstop: each number in
the answer must match a number in some result, allowing for the rounding and unit changes a
careful writer makes (4.93 → "4.9%", 0.052 → "5.2%", 2.31e12 → "$2.3 trillion").
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable
from typing import Any

SCALES = {
    "k": 1e3,
    "thousand": 1e3,
    "m": 1e6,
    "mn": 1e6,
    "million": 1e6,
    "b": 1e9,
    "bn": 1e9,
    "billion": 1e9,
    "t": 1e12,
    "tn": 1e12,
    "trillion": 1e12,
    "lakh": 1e5,
    "crore": 1e7,
    "cr": 1e7,
}

NUMBER_RE = re.compile(
    r"(?<![\w.])(?P<num>[-\u2212]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[-\u2212]?\d+(?:\.\d+)?)"
    r"(?:\s?(?P<scale>thousand|million|billion|trillion|lakh|crore|mn|bn|tn|cr|k|m|b|t)\b)?",
    re.IGNORECASE,
)
CITATION_RE = re.compile(r"\[c\d+\]")
MONTH = r"(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?"
WORD_DATE_RE = re.compile(
    rf"\b\d{{1,2}}\s{MONTH}(?:,?\s\d{{4}})?|\b{MONTH}\s\d{{1,2}}(?:,?\s\d{{4}})?", re.IGNORECASE
)
# Model typography: wide citation brackets, grouped citations, narrow spaces, unicode hyphens.
# One citation id, optionally with a source-line suffix some models add: "c1\u2020L9-L13".
_CITE = "c\\d+(?:\u2020[^\\]\u3011\u3015\uff3d,;]*)?"
_WIDE_CITE_RE = re.compile(
    f"[\u3010\u3014\uff3b]\\s*({_CITE}(?:\\s*[,;]\\s*{_CITE})*)\\s*[\u3011\u3015\uff3d]"
)
_GROUP_CITE_RE = re.compile(f"\\[\\s*({_CITE}(?:\\s*[,;]\\s*{_CITE})*)\\s*\\]")
_SPACES = dict.fromkeys(map(ord, "\u00a0\u202f\u2009\u2007"), " ")
_DASHES = dict.fromkeys(map(ord, "\u2011\u2010"), "-")


def normalise(answer: str) -> str:
    """Tidy model output: '【c1】' and '[c1, c2]' become '[c1]' and '[c1][c2]'; odd spaces go."""
    text = answer.translate(_SPACES).translate(_DASHES)

    def split(m: re.Match[str]) -> str:
        ids = (c.strip().split("\u2020")[0] for c in re.split(r"[,;]", m.group(1)))
        return "".join(f"[{c}]" for c in ids)

    text = _WIDE_CITE_RE.sub(split, text)
    return _GROUP_CITE_RE.sub(split, text)


ISO_DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")


def numbers_in(value: Any) -> list[float]:
    """Every number inside a tool result: JSON numbers and numbers inside strings."""
    out: list[float] = []

    def walk(v: Any) -> None:
        if isinstance(v, bool):
            return
        if isinstance(v, int | float):
            if math.isfinite(v):
                out.append(float(v))
        elif isinstance(v, str):
            out.extend(n for n, _ in _parse(v))
        elif isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)

    walk(value)
    return out


def _parse(text: str) -> list[tuple[float, int]]:
    """(value, decimals shown) for each number in prose."""
    text = ISO_DATE_RE.sub(" ", CITATION_RE.sub(" ", text))
    text = WORD_DATE_RE.sub(" ", text)
    found: list[tuple[float, int]] = []
    for m in NUMBER_RE.finditer(text):
        raw = m.group("num").replace(",", "").replace("\u2212", "-")
        try:
            value = float(raw)
        except ValueError:
            continue
        decimals = len(raw.split(".")[1]) if "." in raw else 0
        scale = (m.group("scale") or "").lower()
        if scale:
            value *= SCALES[scale]
        found.append((value, decimals))
    return found


def _trivial(value: float, decimals: int) -> bool:
    """Counts, ordinals and years need no source: '3 reasons', 'top 10', 'in 2024'."""
    if decimals:
        return False
    if abs(value) <= 12:
        return True
    return float(value).is_integer() and 1900 <= value <= 2100


def _matches(claim: float, decimals: int, source: float) -> bool:
    candidates = (source, source * 100, source / 100)
    for c in candidates:
        if c == 0 and claim == 0:
            return True
        if c == 0:
            continue
        # Same figure rounded to the precision the answer shows (one unit of slack either way).
        tolerance = max(0.5 * 10 ** (-decimals), abs(c) * 0.005)
        if abs(claim - c) <= tolerance or abs(abs(claim) - abs(c)) <= tolerance:
            return True
        # Scaled figures ("$2.3 trillion"): match on the leading digits.
        if abs(claim) >= 1e3 and abs(claim - c) / abs(c) <= 0.05:
            return True
    return False


def unsupported_figures(answer: str, results: Iterable[Any]) -> list[str]:
    """Figures in the answer that no tool result supports, as written in the answer."""
    pool = [n for r in results for n in numbers_in(r)]
    text = WORD_DATE_RE.sub(" ", ISO_DATE_RE.sub(" ", CITATION_RE.sub(" ", normalise(answer))))
    missing: list[str] = []
    for m in NUMBER_RE.finditer(text):
        parsed = _parse(m.group(0))
        if not parsed:
            continue
        value, decimals = parsed[0]
        if _trivial(value, decimals):
            continue
        if not any(_matches(value, decimals, s) for s in pool):
            shown = m.group(0).strip()
            if shown not in missing:
                missing.append(shown)
    return missing


def cited_ids(answer: str) -> list[str]:
    return list(dict.fromkeys(m.group(0)[1:-1] for m in CITATION_RE.finditer(answer)))
