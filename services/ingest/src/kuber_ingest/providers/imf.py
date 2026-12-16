"""IMF World Economic Outlook via DataMapper (keyless): history and projections.

One request per indicator returns every economy. Rows are stored in country_indicators
under the catalog's `imf_` keys; see kuber_core.imf for the forecast rule.
"""

from __future__ import annotations

import logging
from typing import Any

import httpx
from kuber_core.imf import DATAMAPPER, to_iso3, vintage_label
from kuber_core.indicators import IMF, Indicator

from kuber_ingest.http import get_with_retry

log = logging.getLogger(__name__)

SOURCE = "IMF DataMapper (WEO)"
TIMEOUT = httpx.Timeout(90.0, connect=20.0)


def parse_indicator(
    payload: dict[str, Any], ind: Indicator, iso3s: set[str]
) -> list[dict[str, Any]]:
    """`{"values": {CODE: {ISO: {"2024": 6.5, ...}}}}` → country_indicators rows."""
    by_country = ((payload.get("values") or {}).get(ind.code)) or {}
    out: list[dict[str, Any]] = []
    for code, years in by_country.items():
        iso3 = to_iso3(code)
        if iso3 not in iso3s or not isinstance(years, dict):
            continue
        for y, v in years.items():
            if not isinstance(v, int | float) or isinstance(v, bool):
                continue
            try:
                year = int(y)
            except ValueError:
                continue
            out.append({"iso3": iso3, "indicator": ind.key, "year": year, "value": float(v)})
    return out


def parse_vintage(payload: dict[str, Any]) -> str | None:
    """Vintage label from the indicators list, taken from the first catalog indicator."""
    meta = payload.get("indicators") or {}
    for ind in IMF:
        label = vintage_label((meta.get(ind.code) or {}).get("source"))
        if label:
            return label
    return None


async def fetch_vintage(client: httpx.AsyncClient) -> str | None:
    res = await get_with_retry(client, f"{DATAMAPPER}/indicators", timeout=TIMEOUT)
    return parse_vintage(res.json())


async def fetch_indicator(
    client: httpx.AsyncClient, ind: Indicator, iso3s: set[str]
) -> list[dict[str, Any]]:
    res = await get_with_retry(client, f"{DATAMAPPER}/{ind.code}", timeout=TIMEOUT, backoff=3.0)
    rows = parse_indicator(res.json(), ind, iso3s)
    log.info("imf %-24s %6d rows", ind.key, len(rows))
    return rows
