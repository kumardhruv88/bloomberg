"""Headlines: country and topic news (NewsData.io) and market news (Finnhub).

NewsData's free plan allows 200 credits a day, so every distinct query is cached for
15 minutes and the last good copy is served if the provider errors or rate-limits.
"""

from __future__ import annotations

import hashlib
import re
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from kuber_core.db import countries
from kuber_core.geo import COMMON_NAMES
from sqlalchemy import select

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.schemas import Article, ArticlesEnvelope, Meta, NewsEnvelope, NewsPage
from kuber_api.settings import Settings, get_settings

router = APIRouter(prefix="/news", tags=["news"])

NEWSDATA = "https://newsdata.io/api/1/latest"
FINNHUB = "https://finnhub.io/api/v1/news"
PAYWALL = "ONLY AVAILABLE IN PAID PLANS"

NewsCategory = Literal[
    "top", "business", "technology", "politics", "science", "world", "environment", "health"
]
MarketCategory = Literal["general", "forex", "crypto", "merger"]

# NewsData names countries in full; these differ from World Bank and common names.
_NEWSDATA_NAMES = {
    "united states of america": "us",
    "usa": "us",
    "uk": "gb",
    "england": "gb",
    "south korea": "kr",
    "north korea": "kp",
    "russia": "ru",
    "vietnam": "vn",
    "iran": "ir",
    "syria": "sy",
    "laos": "la",
    "turkey": "tr",
    "czech republic": "cz",
    "ivory coast": "ci",
    "dr congo": "cd",
    "macau": "mo",
    "palestine": "ps",
    "kyrgyzstan": "kg",
    "slovakia": "sk",
}

Cfg = Annotated[Settings, Depends(get_settings)]


def _norm_title(title: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", title.lower())


def dedupe(articles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop near-identical headlines (same words, or ≥ 85% word overlap), keeping the first."""
    kept: list[dict[str, Any]] = []
    seen: list[set[str]] = []
    for a in articles:
        words = _norm_title(a["title"])
        ws = set(words)
        if not ws:
            continue
        if any(len(ws & s) / len(ws | s) >= 0.85 for s in seen):
            continue
        seen.append(ws)
        kept.append(a)
    return kept


def _iso_utc(raw: str | None, tz: str | None = None) -> str | None:
    """'2026-12-15 10:23:00' (+ optional tz name) → '2026-12-15T10:23:00Z'."""
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        try:
            dt = dt.replace(tzinfo=ZoneInfo(tz) if tz and tz.upper() != "UTC" else UTC)
        except (KeyError, ValueError):
            dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _clean_description(text: Any) -> str | None:
    if not isinstance(text, str):
        return None
    text = text.replace(PAYWALL, "").strip()
    return text or None


def _str_list(v: Any) -> list[str]:
    if isinstance(v, list):
        return [str(x).strip() for x in v if isinstance(x, str) and x.strip()]
    return []


def parse_newsdata(body: dict[str, Any], name_to_iso2: dict[str, str]) -> dict[str, Any]:
    articles: list[dict[str, Any]] = []
    for r in body.get("results") or []:
        title = (r.get("title") or "").strip()
        url = r.get("link")
        published = _iso_utc(r.get("pubDate"), r.get("pubDateTZ"))
        if not title or not url or not published:
            continue
        codes = []
        for c in _str_list(r.get("country")):
            iso2 = name_to_iso2.get(c.lower())
            if iso2 and iso2 not in codes:
                codes.append(iso2)
        articles.append(
            {
                "id": str(r.get("article_id") or hashlib.sha1(url.encode()).hexdigest()[:16]),
                "title": title,
                "description": _clean_description(r.get("description")),
                "url": url,
                "source": r.get("source_name") or r.get("source_id") or "Unknown",
                "source_icon": r.get("source_icon") or None,
                "image": r.get("image_url") or None,
                "published_at": published,
                "countries": codes,
                "categories": _str_list(r.get("category")),
                "keywords": _str_list(r.get("keywords"))[:10],
                "provider": "newsdata",
            }
        )
    total = body.get("totalResults")
    return {
        "articles": dedupe(articles),
        "next_page": body.get("nextPage") or None,
        "total": total if isinstance(total, int) else None,
    }


def parse_finnhub(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for r in rows:
        title = (r.get("headline") or "").strip()
        ts = r.get("datetime")
        if not title or not r.get("url") or not isinstance(ts, int | float):
            continue
        related = r.get("related") or ""
        out.append(
            {
                "id": str(r.get("id")),
                "title": title,
                "description": (r.get("summary") or "").strip() or None,
                "url": r["url"],
                "source": r.get("source") or "Unknown",
                "source_icon": None,
                "image": r.get("image") or None,
                "published_at": datetime.fromtimestamp(ts, UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "countries": [],
                "categories": [r["category"]] if r.get("category") else [],
                "keywords": [k.strip() for k in related.split(",") if k.strip()],
                "provider": "finnhub",
            }
        )
    out.sort(key=lambda a: a["published_at"], reverse=True)
    return dedupe(out)


async def _name_map(conn: Conn) -> dict[str, str]:
    rows = (await conn.execute(select(countries.c.iso3, countries.c.iso2, countries.c.name))).all()
    out = {r.name.lower(): r.iso2.lower() for r in rows}
    for r in rows:
        if r.iso3 in COMMON_NAMES:
            out[COMMON_NAMES[r.iso3].lower()] = r.iso2.lower()
    out.update(_NEWSDATA_NAMES)
    return out


async def _iso2(conn: Conn, code: str) -> str:
    code = code.strip().upper()
    if len(code) == 2 and code.isalpha():
        return code.lower()
    if len(code) == 3:
        iso2 = await conn.scalar(select(countries.c.iso2).where(countries.c.iso3 == code))
        if iso2:
            return str(iso2).lower()
    raise HTTPException(404, f"Country '{code}' not found")


def _cache_key(prefix: str, *parts: str) -> str:
    key = ":".join([prefix, *parts])
    if len(key) > 150:  # api_cache.key is 160 chars
        key = f"{prefix}:{hashlib.sha256(key.encode()).hexdigest()}"
    return key


async def _newsdata(http: httpx.AsyncClient, params: dict[str, str]) -> Any:
    res = await http.get(NEWSDATA, params=params)
    body = res.json() if res.headers.get("content-type", "").startswith("application/json") else {}
    if res.status_code != 200 or body.get("status") != "success":
        msg = (body.get("results") or {}).get("message") if isinstance(body, dict) else None
        raise RuntimeError(f"NewsData HTTP {res.status_code}{f': {msg}' if msg else ''}")
    return body


@router.get("", response_model=NewsEnvelope)
async def news(
    conn: Conn,
    request: Request,
    cfg: Cfg,
    country: Annotated[str | None, Query(max_length=3)] = None,
    category: NewsCategory | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[str | None, Query(max_length=120)] = None,
) -> NewsEnvelope:
    """Latest English headlines, filterable by country, topic and free text (NewsData.io)."""
    if not cfg.newsdata_api_key:
        raise HTTPException(503, "News is not configured: set NEWSDATA_API_KEY in .env")
    iso2 = await _iso2(conn, country) if country else None
    q = q.strip() if q and q.strip() else None
    names = await _name_map(conn)
    params = {"apikey": cfg.newsdata_api_key, "language": "en"}
    for k, v in (("country", iso2), ("category", category), ("q", q), ("page", page)):
        if v:
            params[k] = v
    http = request.app.state.http
    key = _cache_key("newsdata", iso2 or "", category or "", (q or "").lower(), page or "")
    try:
        hit = await cached_json(
            request.app.state.engine,
            key,
            timedelta(minutes=15),
            lambda: _fetch_news(http, params, names),
        )
    except UpstreamError as exc:
        raise HTTPException(502, "News provider unavailable (NewsData.io)") from exc
    note = "Refreshed every 15 min"
    if hit.stale:
        note += " · provider unavailable, showing last good copy"
    return NewsEnvelope(
        data=NewsPage.model_validate(hit.payload),
        meta=Meta(source="NewsData.io", as_of=hit.fetched_at, note=note),
    )


async def _fetch_news(
    http: httpx.AsyncClient, params: dict[str, str], names: dict[str, str]
) -> dict[str, Any]:
    return parse_newsdata(await _newsdata(http, params), names)


@router.get("/markets", response_model=ArticlesEnvelope)
async def market_news(
    request: Request, cfg: Cfg, category: MarketCategory = "general"
) -> ArticlesEnvelope:
    """Market headlines by category (Finnhub), newest first."""
    if not cfg.finnhub_api_key:
        raise HTTPException(503, "Market news is not configured: set FINNHUB_API_KEY in .env")
    http, token = request.app.state.http, cfg.finnhub_api_key

    async def fetch() -> list[dict[str, Any]]:
        res = await http.get(FINNHUB, params={"category": category, "token": token})
        if res.status_code != 200:
            raise RuntimeError(f"Finnhub HTTP {res.status_code}")
        rows = res.json()
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return parse_finnhub(rows)

    try:
        hit = await cached_json(
            request.app.state.engine, f"finnhub:news:{category}", timedelta(minutes=10), fetch
        )
    except UpstreamError as exc:
        raise HTTPException(502, "Market news provider unavailable (Finnhub)") from exc
    note = "Refreshed every 10 min"
    if hit.stale:
        note += " · provider unavailable, showing last good copy"
    return ArticlesEnvelope(
        data=[Article.model_validate(a) for a in hit.payload],
        meta=Meta(source="Finnhub", as_of=hit.fetched_at, note=note),
    )
