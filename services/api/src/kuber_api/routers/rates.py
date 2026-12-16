"""Rates and loans: policy rate, 10-year yield and CPI from FRED (monthly), World Bank lending,
real interest and spread (annual), and the US 30-year mortgage rate. All values in percent."""

from __future__ import annotations

import asyncio
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, Request
from kuber_core.db import countries
from kuber_core.fred_series import MacroSeries, macro_series
from kuber_core.geo import common_name
from kuber_core.housing import MORTGAGE_SERIES
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.routers.countries import latest_values
from kuber_api.routers.world import Pacer, _fred_series, fetch_macro
from kuber_api.schemas import CountryRates, LatestValue, Meta, RatePoint, RatesEnvelope, RatesOut
from kuber_api.settings import Settings, get_settings

router = APIRouter(tags=["rates"])
Cfg = Annotated[Settings, Depends(get_settings)]

FRED_KEYS = ("policy_rate", "yield_10y", "cpi_yoy")
WB_KEYS = ("lending_rate", "real_interest", "interest_spread", "private_credit")
TTL = timedelta(hours=12)
SPARK_POINTS = 24  # months
CONCURRENCY = 4
PACE_SEC = 0.55  # ≈109 requests/minute across all countries, under FRED's 120
MORTGAGE = MacroSeries("mortgage_30y", "US 30-year fixed mortgage rate", MORTGAGE_SERIES)
REAL_RATE_MAX_GAP = timedelta(days=183)  # CPI older than this vs the policy month is too stale
SOURCE = "FRED (OECD MEI, Eurostat, Federal Reserve, Freddie Mac) · World Bank WDI"

# One cold refresh at a time: concurrent callers then hit the fresh per-country cache.
_refresh = asyncio.Lock()


async def _country_macro(
    engine: AsyncEngine,
    http: httpx.AsyncClient,
    key: str,
    iso2: str,
    sem: asyncio.Semaphore,
    pacer: Pacer,
) -> list[dict[str, Any]]:
    """The country's FRED macro points, sharing the cache with /countries/{code}/live."""
    try:
        hit = await cached_json(
            engine,
            f"fred:macro:{iso2.upper()}",
            TTL,
            lambda: fetch_macro(http, key, iso2, sem, pacer),
        )
    except UpstreamError:
        return []
    payload: list[dict[str, Any]] = hit.payload
    return payload


async def _mortgage(engine: AsyncEngine, http: httpx.AsyncClient, key: str) -> RatePoint | None:
    async def fetch() -> dict[str, Any]:
        point = await _fred_series(http, key, MORTGAGE, asyncio.Semaphore(1))
        if point is None:
            raise RuntimeError(f"FRED has no current {MORTGAGE_SERIES}")
        return point

    try:
        hit = await cached_json(engine, f"fred:series:{MORTGAGE_SERIES}", TTL, fetch)
    except UpstreamError:
        return None
    return _point(hit.payload, spark=None)


def _point(p: dict[str, Any] | None, spark: int | None = SPARK_POINTS) -> RatePoint | None:
    if not p:
        return None
    dates, values = p["dates"], p["values"]
    if spark is not None:
        dates, values = dates[-spark:], values[-spark:]
    return RatePoint(
        value=p["value"],
        date=p["date"],
        previous=p.get("previous"),
        series_id=p["series_id"],
        label=p["label"],
        dates=dates,
        values=values,
    )


def real_rate(policy: dict[str, Any] | None, cpi: dict[str, Any] | None) -> float | None:
    """Policy rate minus CPI inflation, only when both readings are from about the same time:
    several OECD CPI series lag a year or more, and mixing months would mislead."""
    if not policy or not cpi:
        return None
    gap = abs(date.fromisoformat(policy["date"]) - date.fromisoformat(cpi["date"]))
    if gap > REAL_RATE_MAX_GAP:
        return None
    return round(float(policy["value"]) - float(cpi["value"]), 3)


def _lv(v: dict[str, Any] | None) -> LatestValue | None:
    return LatestValue(**v) if v else None


@router.get("/rates", response_model=RatesEnvelope)
async def rates(conn: Conn, request: Request, cfg: Cfg) -> RatesEnvelope:
    """Rates board: every country with at least one rate. FRED values are monthly (~2 years of
    history each); World Bank values are the latest year. A cold refresh paces ~150 FRED calls
    (about a minute); afterwards everything is served from the 12-hour cache."""
    rows = (await conn.execute(select(countries.c.iso3, countries.c.iso2, countries.c.name))).all()
    wb = await latest_values(conn, WB_KEYS)
    fred: dict[str, dict[str, dict[str, Any]]] = {}
    mortgage: RatePoint | None = None
    key = cfg.fred_api_key
    if key:
        engine, http = request.app.state.engine, request.app.state.http
        targets = [r.iso2 for r in rows if macro_series(r.iso2)]
        sem, pacer = asyncio.Semaphore(CONCURRENCY), Pacer(PACE_SEC)
        async with _refresh:
            results = await asyncio.gather(
                *(_country_macro(engine, http, key, iso2, sem, pacer) for iso2 in targets)
            )
            mortgage = await _mortgage(engine, http, key)
        for iso2, points in zip(targets, results, strict=True):
            fred[iso2] = {p["key"]: p for p in points if p.get("key") in FRED_KEYS}

    data: list[CountryRates] = []
    for r in rows:
        f, w = fred.get(r.iso2, {}), wb.get(r.iso3, {})
        if not f and not w:
            continue
        policy, cpi = f.get("policy_rate"), f.get("cpi_yoy")
        data.append(
            CountryRates(
                iso3=r.iso3,
                iso2=r.iso2,
                name=common_name(r.iso3, r.name),
                policy_rate=_point(policy),
                yield_10y=_point(f.get("yield_10y")),
                cpi_yoy=_point(cpi),
                real_policy_rate=real_rate(policy, cpi),
                lending_rate=_lv(w.get("lending_rate")),
                real_interest=_lv(w.get("real_interest")),
                interest_spread=_lv(w.get("interest_spread")),
                private_credit=_lv(w.get("private_credit")),
            )
        )
    data.sort(key=lambda c: c.name.casefold())
    note = (
        "Values in percent; FRED series are monthly, World Bank annual; the real policy rate"
        " is shown only when CPI is within six months of the policy reading"
    )
    if not key:
        note += " · FRED_API_KEY not set: World Bank values only"
    return RatesEnvelope(
        data=RatesOut(countries=data, us_mortgage_30y=mortgage),
        meta=Meta(source=SOURCE, as_of=datetime.now(UTC), note=note),
    )
