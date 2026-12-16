"""BIS residential property prices (nominal and real, quarterly) from FRED.

Needs FRED_API_KEY. FRED allows about 120 requests a minute, so calls are paced.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date
from typing import Any

import httpx
from kuber_core.housing import BIS_ISO2, nominal_id, real_id

from kuber_ingest.http import get_with_retry

log = logging.getLogger(__name__)

FRED = "https://api.stlouisfed.org/fred/series/observations"
SOURCE = "BIS via FRED"
PACE_SEC = 0.6  # ~100 requests/minute, under FRED's limit


def parse_observations(payload: dict[str, Any]) -> dict[date, float]:
    out: dict[date, float] = {}
    for o in payload.get("observations") or []:
        v = o.get("value")
        if v in (None, "", "."):
            continue
        try:
            out[date.fromisoformat(o["date"])] = float(v)
        except (KeyError, ValueError):
            continue
    return out


def merge(iso3: str, nominal: dict[date, float], real: dict[date, float]) -> list[dict[str, Any]]:
    """One row per quarter present in either series."""
    return [
        {"iso3": iso3, "date": d, "nominal": nominal.get(d), "real": real.get(d)}
        for d in sorted(nominal.keys() | real.keys())
    ]


async def _series(client: httpx.AsyncClient, key: str, series_id: str) -> dict[date, float]:
    params = {"series_id": series_id, "api_key": key, "file_type": "json"}
    try:
        res = await get_with_retry(client, FRED, params=params, retries=3, backoff=5.0)
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code == 400:  # FRED: unknown series id
            log.warning("FRED has no series %s", series_id)
            return {}
        # Re-raise without the request URL, which carries the API key.
        raise RuntimeError(f"FRED HTTP {exc.response.status_code} for {series_id}") from None
    await asyncio.sleep(PACE_SEC)
    return parse_observations(res.json())


async def fetch(
    client: httpx.AsyncClient, key: str, iso2_to_iso3: dict[str, str]
) -> tuple[list[dict[str, Any]], list[str]]:
    """Rows for every BIS economy we know; returns (rows, ISO3 codes loaded)."""
    rows: list[dict[str, Any]] = []
    loaded: list[str] = []
    for iso2 in BIS_ISO2:
        iso3 = iso2_to_iso3.get(iso2)
        if iso3 is None:
            log.warning("BIS %s: not in the countries table, skipped", iso2)
            continue
        nominal = await _series(client, key, nominal_id(iso2))
        real = await _series(client, key, real_id(iso2))
        part = merge(iso3, nominal, real)
        if part:
            rows.extend(part)
            loaded.append(iso3)
        log.info("bis %s %-3s %4d quarters", iso2, iso3, len(part))
    return rows, loaded
