"""Fetch SEC EDGAR JSON, parse it, and cache the parsed result in the database.

SEC fair access: identify with a descriptive User-Agent (SEC_USER_AGENT) and stay well
under 10 requests/second. Parsed payloads are cached for CACHE_TTL, so repeat views of
a company cost no SEC requests.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from kuber_core.db import edgar_cache, upsert
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.edgar.dividends import dividend_history
from kuber_api.edgar.filings import parse_filings, parse_profile
from kuber_api.edgar.financials import build_statements, latest_shares, public_float

BASE = "https://data.sec.gov"
CACHE_TTL = timedelta(hours=12)
ANNUAL_COLUMNS = 20
QUARTER_COLUMNS = 40


class EdgarError(Exception):
    """SEC unreachable or returned an unexpected response."""


class NotFiled(Exception):
    """SEC has no data of this kind for the CIK (e.g. no XBRL financials)."""


async def _get_json(http: httpx.AsyncClient, url: str) -> dict[str, Any]:
    try:
        res = await http.get(url)
    except httpx.HTTPError as exc:
        raise EdgarError(f"SEC EDGAR unreachable: {exc}") from exc
    if res.status_code == 404:
        raise NotFiled(url)
    if res.status_code != 200:
        raise EdgarError(f"SEC EDGAR returned HTTP {res.status_code}")
    data: dict[str, Any] = res.json()
    return data


def parse_submissions(sub: dict[str, Any]) -> dict[str, Any]:
    return {"profile": parse_profile(sub), "filings": parse_filings(sub)}


def parse_facts(facts: dict[str, Any]) -> dict[str, Any]:
    shares, shares_as_of = latest_shares(facts)
    flt, float_as_of = public_float(facts)
    return {
        "annual": build_statements(facts, "annual", ANNUAL_COLUMNS),
        "quarterly": build_statements(facts, "quarterly", QUARTER_COLUMNS),
        "shares_outstanding": shares,
        "shares_as_of": shares_as_of,
        "public_float": flt,
        "public_float_as_of": float_as_of,
        "dividends": dividend_history(facts),
    }


async def _cached(
    engine: AsyncEngine,
    http: httpx.AsyncClient,
    cik: int,
    kind: str,
    url: str,
    parse: Callable[[dict[str, Any]], dict[str, Any]],
    required: tuple[str, ...] = (),
) -> tuple[dict[str, Any], datetime]:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                select(edgar_cache.c.payload, edgar_cache.c.fetched_at).where(
                    and_(edgar_cache.c.cik == cik, edgar_cache.c.kind == kind)
                )
            )
        ).first()
    now = datetime.now(UTC)
    if row is not None:
        fetched = row.fetched_at if row.fetched_at.tzinfo else row.fetched_at.replace(tzinfo=UTC)
        if now - fetched < CACHE_TTL:
            cached: dict[str, Any] = json.loads(row.payload)
            # Copies parsed before a field was added are refetched rather than served short.
            if all(k in cached for k in required):
                return cached, fetched

    raw = await _get_json(http, url)
    # Company facts can be tens of MB for large filers: parse off the event loop.
    parsed = await asyncio.to_thread(parse, raw)
    async with engine.begin() as conn:
        await upsert(
            conn,
            edgar_cache,
            [{"cik": cik, "kind": kind, "fetched_at": now, "payload": json.dumps(parsed)}],
        )
    return parsed, now


async def submissions(
    engine: AsyncEngine, http: httpx.AsyncClient, cik: int
) -> tuple[dict[str, Any], datetime]:
    url = f"{BASE}/submissions/CIK{cik:010d}.json"
    return await _cached(engine, http, cik, "submissions", url, parse_submissions)


async def company_facts(
    engine: AsyncEngine, http: httpx.AsyncClient, cik: int
) -> tuple[dict[str, Any], datetime]:
    url = f"{BASE}/api/xbrl/companyfacts/CIK{cik:010d}.json"
    return await _cached(engine, http, cik, "facts", url, parse_facts, required=("dividends",))
