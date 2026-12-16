"""Text handling for retrieval: filing HTML to text, 10-K/10-Q sections, chunks and BM25.

Everything here is pure (no I/O) so it is tested directly. docs/07 §6 describes the pipeline.
"""

from __future__ import annotations

import html
import math
import re
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from html.parser import HTMLParser

# ── HTML to text ──────────────────────────────────────────────────────────────

_BLOCK = {
    "p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "section",
    "article", "ul", "ol", "dd", "dt", "blockquote", "pre", "hr",
}  # fmt: skip
_SKIP = {"script", "style", "head", "title", "noscript", "ix:header", "xbrli:context"}


_VOID = {"br", "hr", "img", "meta", "link", "input", "col", "area", "base", "wbr", "source"}


class _Text(HTMLParser):
    """Collects visible text. Tracks open elements so text inside a hidden or skipped element
    (inline XBRL headers, scripts, display:none blocks) is dropped until that element closes."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._stack: list[tuple[str, bool]] = []
        self._muted = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _BLOCK:
            self.parts.append("\n")
        elif tag in ("td", "th"):
            self.parts.append(" | ")
        if tag in _VOID:
            return
        style = (dict(attrs).get("style") or "").replace(" ", "").lower()
        mute = tag in _SKIP or "display:none" in style
        self._stack.append((tag, mute))
        self._muted += mute

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in _BLOCK:
            self.parts.append("\n")
        if not any(t == tag for t, _ in self._stack):
            return  # stray end tag
        while self._stack:
            t, mute = self._stack.pop()
            self._muted -= mute
            if t == tag:
                break

    def handle_data(self, data: str) -> None:
        if not self._muted:
            self.parts.append(data)


def html_to_text(raw: str) -> str:
    """Readable text from filing HTML: blocks become lines, tables become `a | b` rows."""
    parser = _Text()
    try:
        parser.feed(raw)
        parser.close()
    except AssertionError:  # malformed markup: keep what was parsed
        pass
    text = html.unescape("".join(parser.parts)).replace("\xa0", " ")
    lines = [re.sub(r"[ \t​]+", " ", ln).strip(" |") for ln in text.split("\n")]
    out: list[str] = []
    for ln in lines:
        if ln or (out and out[-1]):
            out.append(ln)
    return "\n".join(out).strip()


# ── 10-K / 10-Q sections ──────────────────────────────────────────────────────

# (key, title, start pattern, end pattern) — matched case-insensitively on line starts.
SECTIONS: dict[str, list[tuple[str, str, str, str]]] = {
    "10-K": [
        ("business", "Business", r"item\s*1\.?\s*business", r"item\s*1a\.?"),
        ("risk", "Risk factors", r"item\s*1a\.?\s*risk\s*factors", r"item\s*(1b|1c|2)\.?"),
        ("mdna", "Management's discussion", r"item\s*7\.?\s*management", r"item\s*(7a|8)\.?"),
    ],
    "10-Q": [
        ("mdna", "Management's discussion", r"item\s*2\.?\s*management", r"item\s*(3|4)\.?"),
        ("risk", "Risk factors", r"item\s*1a\.?\s*risk\s*factors", r"item\s*(2|5|6)\.?"),
    ],
    "20-F": [
        ("risk", "Risk factors", r"(item\s*3\.?\s*)?d\.\s*risk\s*factors", r"item\s*4\.?"),
        ("mdna", "Operating review", r"item\s*5\.?\s*operating", r"item\s*6\.?"),
    ],
}


def split_sections(text: str, form: str) -> list[tuple[str, str, str]]:
    """(key, title, body) for each known item. A filing lists every item twice (contents page
    and body), so for each item the occurrence that yields the longest section wins."""
    base = form.removesuffix("/A")
    out: list[tuple[str, str, str]] = []
    for key, title, start, end in SECTIONS.get(base, []):
        best = ""
        for m in re.finditer(rf"(?im)^\s*{start}", text):
            rest = text[m.end() :]
            stop = re.search(rf"(?im)^\s*{end}", rest)
            body = rest[: stop.start()] if stop else rest[:200_000]
            if len(body) > len(best):
                best = body
        best = best.strip()
        if len(best) > 400:
            out.append((key, title, best))
    return out


# ── Chunking ──────────────────────────────────────────────────────────────────

CHUNK_CHARS = 1400  # about 350 tokens: small enough for free embedding quotas
OVERLAP_CHARS = 200


def chunk(text: str, size: int = CHUNK_CHARS, overlap: int = OVERLAP_CHARS) -> list[str]:
    """Split on paragraph boundaries into chunks of at most size + overlap characters;
    consecutive chunks share about `overlap` characters so a sentence cut at a boundary is
    still found whole."""
    paras = [p.strip() for p in re.split(r"\n\s*\n|\n", text) if p.strip()]
    pieces: list[str] = []
    for p in paras:
        while len(p) > size:  # one huge paragraph: cut at a sentence end if possible
            cut = p.rfind(". ", int(size * 0.6), size)
            cut = cut + 1 if cut > 0 else size
            pieces.append(p[:cut].strip())
            p = p[cut:].strip()
        if p:
            pieces.append(p)
    chunks: list[str] = []
    cur = ""
    for piece in pieces:
        if cur and len(cur) + len(piece) + 1 > size:
            chunks.append(cur)
            tail = cur[-overlap:]
            space = tail.find(" ")
            cur = (tail[space + 1 :] if space >= 0 else tail) + "\n" + piece
        else:
            cur = f"{cur}\n{piece}" if cur else piece
    if cur.strip():
        chunks.append(cur)
    return [c.strip() for c in chunks if len(c.strip()) > 40]


# ── BM25 ──────────────────────────────────────────────────────────────────────

STOP = frozenset(
    [
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "been",
        "but",
        "by",
        "can",
        "could",
        "did",
        "do",
        "does",
        "for",
        "from",
        "had",
        "has",
        "have",
        "how",
        "i",
        "if",
        "in",
        "into",
        "is",
        "it",
        "its",
        "may",
        "might",
        "more",
        "most",
        "of",
        "on",
        "or",
        "our",
        "over",
        "so",
        "such",
        "than",
        "that",
        "the",
        "their",
        "them",
        "then",
        "there",
        "these",
        "they",
        "this",
        "those",
        "to",
        "under",
        "up",
        "was",
        "we",
        "were",
        "what",
        "when",
        "where",
        "which",
        "while",
        "who",
        "why",
        "will",
        "with",
        "would",
        "you",
        "your",
        "about",
        "also",
        "any",
        "other",
    ]
)


def stem(word: str) -> str:
    """A light suffix stripper: 'rates' -> 'rate', 'rising' -> 'ris', 'companies' -> 'company'."""
    for suffix in ("ing", "edly", "ed", "ies", "s"):
        if len(word) > len(suffix) + 2 and word.endswith(suffix):
            if suffix == "s" and word.endswith("ss"):
                return word
            return word[: -len(suffix)] + ("y" if suffix == "ies" else "")
    return word


def tokens(text: str) -> list[str]:
    return [stem(w) for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 1]


@dataclass
class Bm25:
    """Okapi BM25 over a small in-memory corpus (the candidate set of one query)."""

    docs: Sequence[list[str]]
    k1: float = 1.4
    b: float = 0.75

    def __post_init__(self) -> None:
        self._tf = [Counter(d) for d in self.docs]
        self._len = [len(d) for d in self.docs]
        self._avg = (sum(self._len) / len(self._len)) if self._len else 0.0
        df: Counter[str] = Counter()
        for tf in self._tf:
            df.update(tf.keys())
        n = len(self.docs)
        self._idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def scores(self, query: list[str]) -> list[float]:
        out: list[float] = []
        terms = [t for t in dict.fromkeys(query) if t in self._idf]
        for tf, length in zip(self._tf, self._len, strict=True):
            s = 0.0
            norm = self.k1 * (1 - self.b + self.b * length / (self._avg or 1))
            for t in terms:
                f = tf.get(t)
                if f:
                    s += self._idf[t] * f * (self.k1 + 1) / (f + norm)
            out.append(s)
        return out


def rrf(rankings: Sequence[Sequence[int]], k: int = 60) -> list[tuple[int, float]]:
    """Reciprocal rank fusion: each list ranks item indices best first."""
    fused: dict[int, float] = {}
    for ranking in rankings:
        for rank, item in enumerate(ranking):
            fused[item] = fused.get(item, 0.0) + 1.0 / (k + rank + 1)
    return sorted(fused.items(), key=lambda x: -x[1])


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b, strict=False))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0
