"""Live web search for the Ask, Advisor and trading agents.

Providers in order, first usable answer wins:
  1. Tavily, when TAVILY_API_KEY is set (free tier: 1,000 searches a month).
  2. Groq's built-in browser on a gpt-oss model, using the key KUBER already has. The reply's
     `executed_tools` lists the pages it searched and opened; KUBER keeps those pages and their
     text and throws the model's own summary away, so every claim traces to a real URL.
  3. GDELT headlines (no key, titles only, one request per five seconds).

Web pages are untrusted: text is cleaned, lines that look like instructions to a model are
dropped, and results are capped before any agent sees them. KUBER never fetches a result URL
itself, so a hostile page cannot point the server at an internal address.
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import logging
import re
import time
import unicodedata
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any
from urllib.parse import urlsplit

import httpx
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.ai.guardrails import is_injection
from kuber_api.cache import Cached, UpstreamError, cached_json
from kuber_api.settings import Settings

log = logging.getLogger(__name__)

TAVILY = "https://api.tavily.com/search"
GROQ = "https://api.groq.com/openai/v1/chat/completions"
GDELT = "https://api.gdeltproject.org/api/v2/doc/doc"
TTL = timedelta(minutes=30)
MAX_RESULTS = 8
MAX_TEXT = 900

# Established financial press, filings and official bodies rank first; nothing is excluded.
TRUSTED = (
    "reuters.com", "bloomberg.com", "ft.com", "wsj.com", "cnbc.com", "marketwatch.com",
    "apnews.com", "bbc.com", "bbc.co.uk", "economist.com", "barrons.com", "morningstar.com",
    "economictimes.indiatimes.com", "livemint.com", "business-standard.com", "moneycontrol.com",
    "businesstoday.in", "thehindubusinessline.com", "cnbctv18.com", "financialexpress.com",
    "nseindia.com", "bseindia.com", "sebi.gov.in", "rbi.org.in", "pib.gov.in", "sec.gov",
    "federalreserve.gov", "ecb.europa.eu", "imf.org", "worldbank.org", "nikkei.com",
)  # fmt: skip

_TAG = re.compile(r"<(script|style)\b.*?</\1>|<[^>]{1,500}>", re.IGNORECASE | re.DOTALL)
_LINE_NO = re.compile(r"^L\d+:\s?", re.MULTILINE)
_BROWSER_NOISE = re.compile(r"^(URL:.*|https?://\S+|[*#\s]*)$", re.MULTILINE)
_LONG_DATE = re.compile(
    r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}),? (20\d\d)\b", re.I
)
_ISO_DATE = re.compile(r"\b(20\d\d)[-/](\d{2})[-/](\d{2})\b")
_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")


def clean_text(text: str, limit: int = MAX_TEXT) -> str:
    """Plain, visible text with instruction-like lines removed."""
    text = html.unescape(_TAG.sub(" ", text))
    text = _BROWSER_NOISE.sub("", _LINE_NO.sub("", text))
    text = unicodedata.normalize("NFKC", text)
    # Zero-width and bidirectional controls hide text from people but not from models.
    text = "".join(c for c in text if c == "\n" or unicodedata.category(c) not in ("Cf", "Cc"))
    sentences = re.split(r"(?<=[.!?])\s+", re.sub(r"\s+", " ", text).strip())
    kept = " ".join(s for s in sentences if not is_injection(s))
    return kept if len(kept) <= limit else kept[:limit].rsplit(" ", 1)[0] + "…"


def domain_of(url: str) -> str | None:
    """The host of an http(s) URL without 'www.', or None for anything else."""
    try:
        parts = urlsplit(url)
        host = parts.hostname
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not host or "." not in host:
        return None
    return host.lower().removeprefix("www.")


def is_trusted(domain: str) -> bool:
    return any(domain == t or domain.endswith("." + t) for t in TRUSTED)


def find_date(*texts: str) -> str | None:
    """The first date written in a page or its URL, as YYYY-MM-DD."""
    for text in texts:
        if m := _LONG_DATE.search(text):
            y, mo, d = int(m[3]), _MONTHS.index(m[1].lower()) + 1, int(m[2])
        elif m := _ISO_DATE.search(text):
            y, mo, d = int(m[1]), int(m[2]), int(m[3])
        else:
            continue
        try:
            return datetime(y, mo, d, tzinfo=UTC).date().isoformat()
        except ValueError:
            continue
    return None


def _result(title: Any, url: Any, text: Any, published: str | None) -> dict[str, Any] | None:
    domain = domain_of(str(url or ""))
    name = clean_text(str(title or ""), 200)
    if not domain or not name:
        return None
    return {
        "title": name,
        "url": str(url),
        "domain": domain,
        "trusted": is_trusted(domain),
        "published": published,
        "text": clean_text(str(text or "")) or None,
    }


def rank(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop repeats (same URL or near-identical title), then text, trust and recency first."""
    kept: list[dict[str, Any]] = []
    seen: list[set[str]] = []
    for r in results:
        words = set(re.findall(r"[a-z0-9]+", r["title"].lower()))
        same = next(
            (k for k, w in zip(kept, seen, strict=True)
             if k["url"] == r["url"] or (words and len(words & w) / len(words | w) >= 0.8)),
            None,
        )  # fmt: skip
        if same is None:
            kept.append(dict(r))
            seen.append(words)
        elif r["text"] and len(r["text"]) > len(same["text"] or ""):
            same.update(text=r["text"], published=r["published"] or same["published"])
    kept.sort(key=lambda r: r["published"] or "", reverse=True)
    kept.sort(key=lambda r: (r["text"] is None, not r["trusted"]))
    return kept[:MAX_RESULTS]


def parse_tavily(body: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for r in body.get("results") or []:
        date = str(r.get("published_date") or "")
        parsed = None
        for fmt in ("%a, %d %b %Y %H:%M:%S %Z", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%d"):
            try:
                parsed = datetime.strptime(date, fmt).date().isoformat()
                break
            except ValueError:
                continue
        out.append(_result(r.get("title"), r.get("url"), r.get("content"), parsed))
    return [r for r in out if r]


def parse_groq(body: dict[str, Any]) -> list[dict[str, Any]]:
    """Pages from `executed_tools`: search hits give titles, opened pages give text."""
    message = ((body.get("choices") or [{}])[0] or {}).get("message") or {}
    titles: dict[str, str] = {}
    out = []
    for tool in message.get("executed_tools") or []:
        for r in ((tool.get("search_results") or {}).get("results")) or []:
            url, title = str(r.get("url") or ""), str(r.get("title") or "")
            opened = "viewing lines" in title
            if not opened:
                titles[url] = title
            text = str(r.get("content") or "")
            # The search tool's own index pages are not sources.
            if (domain_of(url) or "").endswith("exa.ai"):
                continue
            first = next((x for x in clean_lines(text) if len(x) > 15), "")
            name = titles.get(url) or (first if opened else title)
            out.append(_result(name, url, text, find_date(text[:1500], url)))
    return [r for r in out if r]


def clean_lines(text: str) -> list[str]:
    lines = _BROWSER_NOISE.sub("", _LINE_NO.sub("", text)).splitlines()
    return [x.strip("# ").strip() for x in lines if x.strip()]


def parse_gdelt(body: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for a in body.get("articles") or []:
        seen = str(a.get("seendate") or "")
        date = f"{seen[:4]}-{seen[4:6]}-{seen[6:8]}" if len(seen) >= 8 else None
        out.append(_result(a.get("title"), a.get("url"), None, date))
    return [r for r in out if r]


async def _tavily(http: httpx.AsyncClient, cfg: Settings, query: str) -> list[dict[str, Any]]:
    res = await http.post(
        TAVILY,
        json={
            "query": query,
            "topic": "finance",
            "search_depth": "basic",
            "time_range": "month",
            "include_published_date": True,
            "max_results": MAX_RESULTS,
        },
        headers={"Authorization": f"Bearer {cfg.tavily_api_key}"},
        timeout=20.0,
    )
    res.raise_for_status()
    return parse_tavily(res.json())


async def _groq(
    http: httpx.AsyncClient, cfg: Settings, query: str, model: str
) -> list[dict[str, Any]]:
    today = datetime.now(UTC).date().isoformat()
    res = await http.post(
        GROQ,
        json={
            "model": model,
            "messages": [
                {
                    "role": "user",
                    "content": f"Today is {today}. Search for: {query}\nRun one news search, open "
                    "the two most recent relevant pages, then reply with the word done.",
                }
            ],
            "tools": [{"type": "browser_search"}],
            "tool_choice": "required",
            "reasoning_effort": "low",
            "max_completion_tokens": 600,
        },
        headers={"Authorization": f"Bearer {cfg.groq_api_key}", "User-Agent": "KUBER/0.1"},
        timeout=45.0,
    )
    res.raise_for_status()
    return parse_groq(res.json())


_gdelt_lock = asyncio.Lock()
_gdelt_last = 0.0


async def _gdelt(http: httpx.AsyncClient, query: str) -> list[dict[str, Any]]:
    global _gdelt_last
    words = " ".join(re.findall(r"[\w&.-]{2,}", query)[:6])
    async with _gdelt_lock:
        await asyncio.sleep(max(0.0, 5.5 - (time.monotonic() - _gdelt_last)))
        try:
            res = await http.get(
                GDELT,
                params={
                    "query": f"{words} sourcelang:english",
                    "mode": "artlist",
                    "format": "json",
                    "maxrecords": 20,
                    "timespan": "7d",
                    "sort": "datedesc",
                },
                timeout=20.0,
            )
        finally:
            _gdelt_last = time.monotonic()
    if res.status_code != 200 or "json" not in res.headers.get("content-type", ""):
        raise RuntimeError(f"GDELT HTTP {res.status_code}")
    return parse_gdelt(res.json())


async def search_web(
    engine: AsyncEngine, http: httpx.AsyncClient, cfg: Settings, query: str
) -> Cached:
    """Cached results as {"provider", "results"}; raises UpstreamError if every provider fails."""
    query = re.sub(r"\s+", " ", query).strip()[:300]

    async def fetch() -> dict[str, Any]:
        chain: list[tuple[str, Any]] = []
        if cfg.tavily_api_key:
            chain.append(("Tavily", lambda: _tavily(http, cfg, query)))
        if cfg.groq_api_key:
            # Each model has its own free quota, so a second one takes over when the first is spent.
            for model in dict.fromkeys(m.strip() for m in cfg.web_search_model.split(",")):
                chain.append(("Groq browser search", partial(_groq, http, cfg, query, model)))
        chain.append(("GDELT", lambda: _gdelt(http, query)))
        failures = []
        for name, call in chain:
            try:
                results = rank(await call())
            except (httpx.HTTPError, RuntimeError, ValueError) as exc:
                # Status only: exception text can carry request details.
                code = getattr(getattr(exc, "response", None), "status_code", "")
                failures.append(f"{name} {type(exc).__name__} {code}".strip())
                continue
            if results:
                return {"provider": name, "results": results}
            failures.append(f"{name} found nothing")
        raise RuntimeError("; ".join(failures))

    key = "web:" + hashlib.sha256(query.lower().encode()).hexdigest()[:40]
    return await cached_json(engine, key, TTL, fetch)


__all__ = ["UpstreamError", "clean_text", "find_date", "rank", "search_web"]
