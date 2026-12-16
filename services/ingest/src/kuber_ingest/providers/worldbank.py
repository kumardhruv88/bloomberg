"""World Bank Indicators API (keyless): country master and annual indicators.

The API is slow for all-country queries (often 30-120 s per indicator), so requests use a
long timeout, retries and bounded concurrency.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from typing import Any

import httpx
from kuber_core.indicators import INDICATORS, Indicator

from kuber_ingest.http import get_with_retry

log = logging.getLogger(__name__)

BASE = "https://api.worldbank.org/v2"
SOURCE = "World Bank"
TIMEOUT = httpx.Timeout(240.0, connect=30.0)


def _float(v: Any) -> float | None:
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def parse_countries(payload: list[Any]) -> list[dict[str, Any]]:
    """Sovereign economies only: aggregates (regions, income groups) have region 'Aggregates'."""
    rows = payload[1] if len(payload) > 1 and payload[1] else []
    out: list[dict[str, Any]] = []
    for c in rows:
        region = (c.get("region") or {}).get("value", "").strip()
        if not region or region == "Aggregates" or not c.get("iso2Code"):
            continue
        out.append(
            {
                "iso3": c["id"],
                "iso2": c["iso2Code"],
                "name": c["name"],
                "region": region,
                "income_level": (c.get("incomeLevel") or {}).get("value", "").strip() or None,
                "lending_type": (c.get("lendingType") or {}).get("value", "").strip() or None,
                "capital": c.get("capitalCity") or None,
                "latitude": _float(c.get("latitude")),
                "longitude": _float(c.get("longitude")),
                "source": SOURCE,
            }
        )
    return out


def parse_indicator(payload: list[Any], ind: Indicator, iso3s: set[str]) -> list[dict[str, Any]]:
    rows = payload[1] if len(payload) > 1 and payload[1] else []
    out: list[dict[str, Any]] = []
    for r in rows:
        iso3 = r.get("countryiso3code") or ""
        value = _float(r.get("value"))
        if iso3 not in iso3s or value is None:
            continue
        try:
            year = int(r["date"])
        except (KeyError, ValueError):
            continue
        out.append({"iso3": iso3, "indicator": ind.key, "year": year, "value": value})
    return out


async def fetch_countries(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    res = await get_with_retry(
        client, f"{BASE}/country", params={"format": "json", "per_page": 400}, timeout=TIMEOUT
    )
    return parse_countries(res.json())


async def iter_indicators(
    client: httpx.AsyncClient,
    iso3s: set[str],
    start_year: int,
    end_year: int,
    concurrency: int = 4,
    only: tuple[str, ...] = (),
) -> AsyncIterator[list[dict[str, Any]]]:
    """Yield parsed rows per indicator as each finishes (failures are logged and skipped)."""
    sem = asyncio.Semaphore(concurrency)
    todo = [i for i in INDICATORS if not only or i.key in only]

    async def one(ind: Indicator) -> list[dict[str, Any]]:
        params = {
            "format": "json",
            "per_page": 20000,
            "date": f"{start_year}:{end_year}",
            "source": ind.source,
        }
        async with sem:
            try:
                res = await get_with_retry(
                    client,
                    f"{BASE}/country/all/indicator/{ind.code}",
                    params=params,
                    timeout=TIMEOUT,
                    retries=2,
                    backoff=5.0,
                )
                rows = parse_indicator(res.json(), ind, iso3s)
            except Exception as exc:  # one slow/failed indicator must not sink the job
                log.warning("world bank %s failed: %s", ind.code, exc)
                return []
        log.info("world bank %-22s %6d rows", ind.key, len(rows))
        return rows

    for task in asyncio.as_completed([one(i) for i in todo]):
        yield await task
