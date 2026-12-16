"""Live country data for the website: Wikipedia intro, currency, ETF market proxy, FRED macro,
the world markets board and an FX table.

Market changes and returns are fractions (0.012 = +1.2%), as everywhere else in the API.
Macro values are in percent, as FRED publishes them.
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from kuber_core.currencies import currency_for
from kuber_core.db import bars_1d, countries, securities
from kuber_core.fred_series import MacroSeries, macro_series
from kuber_core.geo import COUNTRY_ETFS, common_name, wiki_title
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.cache import Cached, UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.routers.countries import find_country
from kuber_api.schemas import (
    CountryLive,
    CountryLiveEnvelope,
    CountryMarket,
    CountryMarketHistory,
    CountryMarketsEnvelope,
    Fx,
    FxEnvelope,
    LiveCurrency,
    MacroPoint,
    Meta,
    Wiki,
    WikiEnvelope,
)
from kuber_api.settings import Settings, get_settings

log = logging.getLogger(__name__)
router = APIRouter(tags=["world"])

WIKI = "https://en.wikipedia.org/api/rest_v1/page/summary/"
WIKI_AGENT = "KUBER/0.1 (open-source financial terminal; {contact})"
ERAPI = "https://open.er-api.com/v6/latest/USD"
FRED = "https://api.stlouisfed.org/fred/series/observations"
HISTORY_DAYS = 400  # covers 1-year return plus the prior year-end for YTD
MACRO_YEARS = 5
MACRO_MAX_AGE = timedelta(days=730)  # drop discontinued series
FRED_CONCURRENCY = 3

Cfg = Annotated[Settings, Depends(get_settings)]


# ── Wikipedia ─────────────────────────────────────────────────────────────────


async def _wiki(http: httpx.AsyncClient, title: str, contact: str) -> dict[str, Any]:
    headers = {"User-Agent": WIKI_AGENT.format(contact=contact), "Accept": "application/json"}
    res = await http.get(WIKI + title, headers=headers)
    if res.status_code != 200:
        raise RuntimeError(f"Wikipedia HTTP {res.status_code}")
    d = res.json()
    return {
        "title": d.get("title") or title.replace("_", " "),
        "description": d.get("description") or None,
        "extract": d.get("extract") or "",
        "thumbnail": (d.get("thumbnail") or {}).get("source"),
        "url": ((d.get("content_urls") or {}).get("desktop") or {}).get("page")
        or f"https://en.wikipedia.org/wiki/{title}",
    }


@router.get("/countries/{code}/wiki", response_model=WikiEnvelope)
async def country_wiki(conn: Conn, request: Request, cfg: Cfg, code: str) -> WikiEnvelope:
    """Wikipedia introduction for a country (cached 7 days)."""
    row = await find_country(conn, code)
    title = wiki_title(row.iso3, row.name)
    http = request.app.state.http
    try:
        hit = await cached_json(
            request.app.state.engine,
            f"wiki:summary:{row.iso3}",
            timedelta(days=7),
            lambda: _wiki(http, title, cfg.wiki_contact),
        )
    except UpstreamError as exc:
        raise HTTPException(502, "Wikipedia unavailable") from exc
    return WikiEnvelope(
        data=Wiki.model_validate(hit.payload),
        meta=Meta(
            source="Wikipedia (CC BY-SA 4.0)",
            as_of=hit.fetched_at,
            note="Text from Wikipedia, licensed CC BY-SA 4.0",
        ),
    )


# ── Currencies (open.er-api.com, keyless) ─────────────────────────────────────


async def _fetch_rates(http: httpx.AsyncClient) -> dict[str, Any]:
    res = await http.get(ERAPI)
    body = res.json() if res.status_code == 200 else {}
    if body.get("result") != "success" or not isinstance(body.get("rates"), dict):
        raise RuntimeError(f"open.er-api HTTP {res.status_code}")
    ts = body.get("time_last_update_unix")
    as_of = (
        datetime.fromtimestamp(ts, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        if isinstance(ts, int | float)
        else None
    )
    rates = {k: float(v) for k, v in body["rates"].items() if isinstance(v, int | float) and v > 0}
    return {"as_of": as_of, "rates": rates}


async def usd_rates(engine: AsyncEngine, http: httpx.AsyncClient) -> Cached:
    """Units of each currency per 1 USD, refreshed every 6 hours."""
    return await cached_json(
        engine, "erapi:latest:USD", timedelta(hours=6), lambda: _fetch_rates(http)
    )


@router.get("/fx", response_model=FxEnvelope)
async def fx(
    request: Request, base: Annotated[str, Query(min_length=3, max_length=3)] = "USD"
) -> FxEnvelope:
    """Units of each currency per 1 `base` (re-based from the USD table)."""
    base = base.upper()
    try:
        hit = await usd_rates(request.app.state.engine, request.app.state.http)
    except UpstreamError as exc:
        raise HTTPException(502, "FX provider unavailable (open.er-api.com)") from exc
    usd: dict[str, float] = hit.payload["rates"]
    if base not in usd:
        raise HTTPException(404, f"Unknown currency '{base}'")
    rates = usd if base == "USD" else {k: v / usd[base] for k, v in usd.items()}
    note = "Daily reference rates · refreshed every 6 h"
    if hit.stale:
        note += " · provider unavailable, showing last good copy"
    return FxEnvelope(
        data=Fx(base=base, as_of=hit.payload.get("as_of"), rates=rates),
        meta=Meta(source="open.er-api.com", as_of=hit.fetched_at, note=note),
    )


async def _currency(request: Request, iso3: str) -> LiveCurrency | None:
    ccy = currency_for(iso3)
    if ccy is None:
        return None
    code, name = ccy
    try:
        hit = await usd_rates(request.app.state.engine, request.app.state.http)
    except UpstreamError:
        return LiveCurrency(code=code, name=name, per_usd=None, per_inr=None, as_of=None)
    rates: dict[str, float] = hit.payload["rates"]
    per_usd = rates.get(code)
    inr = rates.get("INR")
    return LiveCurrency(
        code=code,
        name=name,
        per_usd=per_usd,
        per_inr=per_usd / inr if per_usd is not None and inr else None,
        as_of=hit.payload.get("as_of"),
    )


# ── Country markets (US-listed country ETFs, daily bars) ──────────────────────


def _ret_since(dates: list[date], closes: list[float], days: int) -> float | None:
    """Return from the first close on/after `last - days`; None if history is too short."""
    last = dates[-1]
    cutoff = last - timedelta(days=days)
    if dates[0] > cutoff + timedelta(days=7):
        return None
    for d, c in zip(dates, closes, strict=True):
        if d >= cutoff:
            return closes[-1] / c - 1 if c and d != last else None
    return None


def market_stats(dates: list[date], closes: list[float]) -> dict[str, Any]:
    last = closes[-1]
    prev = closes[-2] if len(closes) > 1 else None
    year_start = date(dates[-1].year, 1, 1)
    base = next(
        (c for d, c in zip(reversed(dates), reversed(closes), strict=True) if d < year_start), None
    )
    return {
        "last": last,
        "change_pct": last / prev - 1 if prev else None,
        "return_1m": _ret_since(dates, closes, 30),
        "return_ytd": last / base - 1 if base else None,
        "return_1y": _ret_since(dates, closes, 365),
        "as_of": dates[-1].isoformat(),
    }


async def _etf_securities(conn: Conn, tickers: list[str]) -> dict[str, str]:
    """ETF ticker → security_id for US listings, preferring the ETF asset class."""
    rows = (
        await conn.execute(
            select(securities.c.ticker, securities.c.security_id, securities.c.asset_class).where(
                securities.c.ticker.in_(tickers), securities.c.market == "US"
            )
        )
    ).all()
    out: dict[str, str] = {}
    for r in sorted(rows, key=lambda r: r.asset_class != "etf", reverse=True):
        out[r.ticker] = r.security_id  # the ETF row is written last and wins
    return out


async def _closes(conn: Conn, ids: list[str]) -> dict[str, tuple[list[date], list[float]]]:
    """~HISTORY_DAYS of daily closes per security, in one query."""
    if not ids:
        return {}
    latest = await conn.scalar(
        select(func.max(bars_1d.c.date)).where(bars_1d.c.security_id.in_(ids))
    )
    if latest is None:
        return {}
    rows = (
        await conn.execute(
            select(bars_1d.c.security_id, bars_1d.c.date, bars_1d.c.close)
            .where(
                bars_1d.c.security_id.in_(ids),
                bars_1d.c.date >= latest - timedelta(days=HISTORY_DAYS),
            )
            .order_by(bars_1d.c.security_id, bars_1d.c.date)
        )
    ).all()
    out: dict[str, tuple[list[date], list[float]]] = defaultdict(lambda: ([], []))
    for r in rows:
        out[r.security_id][0].append(r.date)
        out[r.security_id][1].append(float(r.close))
    return dict(out)


@router.get("/world/markets", response_model=CountryMarketsEnvelope)
async def world_markets(conn: Conn) -> CountryMarketsEnvelope:
    """Every country market (ETF proxy) that has daily bars loaded."""
    ids = await _etf_securities(conn, [t for t, _ in COUNTRY_ETFS.values()])
    hist = await _closes(conn, list(ids.values()))
    names = {
        r.iso3: r
        for r in (
            await conn.execute(
                select(countries.c.iso3, countries.c.iso2, countries.c.name).where(
                    countries.c.iso3.in_(list(COUNTRY_ETFS))
                )
            )
        ).all()
    }
    data: list[CountryMarket] = []
    for iso3, (ticker, tracks) in COUNTRY_ETFS.items():
        sid, row = ids.get(ticker), names.get(iso3)
        if sid is None or row is None or sid not in hist:
            continue
        dates, closes = hist[sid]
        data.append(
            CountryMarket(
                iso3=iso3,
                iso2=row.iso2,
                name=common_name(iso3, row.name),
                ticker=ticker,
                tracks=tracks,
                **market_stats(dates, closes),
            )
        )
    note = None if data else "No country ETF bars loaded yet. Run the ETF ingest job."
    as_of = max((m.as_of for m in data), default=None)
    return CountryMarketsEnvelope(
        data=data,
        meta=Meta(
            source="Country ETFs (US-listed), daily bars",
            as_of=date.fromisoformat(as_of) if as_of else None,
            note=note or "Each market via a US-listed ETF tracking its MSCI/FTSE index, in USD",
        ),
    )


async def _market(conn: Conn, row: Any) -> CountryMarketHistory | None:
    etf = COUNTRY_ETFS.get(row.iso3)
    if etf is None:
        return None
    ticker, tracks = etf
    sid = (await _etf_securities(conn, [ticker])).get(ticker)
    if sid is None:
        return None
    hist = (await _closes(conn, [sid])).get(sid)
    if not hist:
        return None
    dates, closes = hist
    cutoff = dates[-1] - timedelta(days=366)
    keep = [i for i, d in enumerate(dates) if d >= cutoff]
    return CountryMarketHistory(
        iso3=row.iso3,
        iso2=row.iso2,
        name=common_name(row.iso3, row.name),
        ticker=ticker,
        tracks=tracks,
        **market_stats(dates, closes),
        dates=[dates[i].isoformat() for i in keep],
        closes=[closes[i] for i in keep],
    )


# ── FRED monthly macro ────────────────────────────────────────────────────────


class Pacer:
    """Spaces request starts at least `interval` seconds apart (FRED allows ~120/minute)."""

    def __init__(self, interval: float) -> None:
        self.interval = interval
        self._lock = asyncio.Lock()
        self._next = 0.0

    async def wait(self) -> None:
        async with self._lock:
            loop = asyncio.get_running_loop()
            delay = self._next - loop.time()
            if delay > 0:
                await asyncio.sleep(delay)
            self._next = loop.time() + self.interval


async def _fred_series(
    http: httpx.AsyncClient,
    key: str,
    s: MacroSeries,
    sem: asyncio.Semaphore,
    pacer: Pacer | None = None,
) -> dict[str, Any] | None:
    """One series as a MacroPoint dict; None if FRED has no such series or it is stale."""
    start = date.today() - timedelta(days=365 * MACRO_YEARS + 31)
    params = {
        "series_id": s.series_id,
        "api_key": key,
        "file_type": "json",
        "observation_start": start.isoformat(),
        "units": s.units,
    }
    if s.frequency:
        params |= {"frequency": s.frequency, "aggregation_method": "eop"}
    async with sem:
        if pacer is not None:
            await pacer.wait()
        res = await http.get(FRED, params=params)
    if res.status_code == 400:  # unknown series id
        return None
    if res.status_code != 200:
        raise RuntimeError(f"FRED HTTP {res.status_code} for {s.series_id}")
    obs = [
        (o["date"], float(o["value"]))
        for o in res.json().get("observations", [])
        if o.get("value") not in (None, "", ".")
    ]
    if not obs or date.fromisoformat(obs[-1][0]) < date.today() - MACRO_MAX_AGE:
        return None
    return {
        "key": s.key,
        "label": s.label,
        "unit": "pct",
        "value": round(obs[-1][1], 4),
        "date": obs[-1][0],
        "previous": round(obs[-2][1], 4) if len(obs) > 1 else None,
        "series_id": s.series_id,
        "dates": [d for d, _ in obs],
        "values": [round(v, 4) for _, v in obs],
    }


async def fetch_macro(
    http: httpx.AsyncClient,
    key: str,
    iso2: str,
    sem: asyncio.Semaphore | None = None,
    pacer: Pacer | None = None,
) -> list[dict[str, Any]]:
    series = macro_series(iso2)
    sem = sem or asyncio.Semaphore(FRED_CONCURRENCY)
    results = await asyncio.gather(
        *(_fred_series(http, key, s, sem, pacer) for s in series), return_exceptions=True
    )
    errors = [r for r in results if isinstance(r, BaseException)]
    points = [r for r in results if isinstance(r, dict)]
    if errors and not points:
        raise RuntimeError(f"FRED unavailable: {errors[0]}")
    for e in errors:
        log.warning("FRED series failed for %s: %s", iso2, e)
    return points


async def _macro(request: Request, cfg: Settings, iso2: str) -> list[MacroPoint]:
    key = cfg.fred_api_key
    if not key or not macro_series(iso2):
        return []
    http = request.app.state.http
    try:
        hit = await cached_json(
            request.app.state.engine,
            f"fred:macro:{iso2.upper()}",
            timedelta(hours=12),
            lambda: fetch_macro(http, key, iso2),
        )
    except UpstreamError:
        return []
    return [MacroPoint.model_validate(p) for p in hit.payload]


@router.get("/countries/{code}/live", response_model=CountryLiveEnvelope)
async def country_live(conn: Conn, request: Request, cfg: Cfg, code: str) -> CountryLiveEnvelope:
    """Currency vs USD and INR, stock market via its ETF (1y of closes), and FRED monthly macro."""
    row = await find_country(conn, code)
    currency = await _currency(request, row.iso3)
    market = await _market(conn, row)
    macro = await _macro(request, cfg, row.iso2)
    return CountryLiveEnvelope(
        data=CountryLive(iso3=row.iso3, currency=currency, market=market, macro=macro),
        meta=Meta(
            source="open.er-api.com · country ETF daily bars · FRED",
            as_of=datetime.now(UTC),
            note="Market returns are fractions; macro values are percent",
        ),
    )
