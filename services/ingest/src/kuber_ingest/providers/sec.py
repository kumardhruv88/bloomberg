"""SEC EDGAR company tickers → US listed securities (public domain).

Source: https://www.sec.gov/files/company_tickers_exchange.json
"""

from typing import Any

import httpx
from kuber_core import AssetClass, Market
from kuber_core.symbology import make_security_id

from kuber_ingest.http import get_with_retry

URL = "https://www.sec.gov/files/company_tickers_exchange.json"
SOURCE = "SEC EDGAR"
LISTED_EXCHANGES = {"Nasdaq": "NASDAQ", "NYSE": "NYSE", "CBOE": "CBOE"}


def parse(payload: dict[str, Any]) -> list[dict[str, Any]]:
    fields: list[str] = payload["fields"]
    idx = {name: i for i, name in enumerate(fields)}
    rows: dict[str, dict[str, Any]] = {}
    for rec in payload["data"]:
        exchange = rec[idx["exchange"]]
        ticker = (rec[idx["ticker"]] or "").strip().upper().replace("-", ".")
        if exchange not in LISTED_EXCHANGES or not ticker:
            continue  # skip OTC / unlisted
        sid = make_security_id(ticker, AssetClass.EQUITY, Market.US)
        if sid in rows:
            continue  # first occurrence wins (SEC orders by relevance)
        rows[sid] = {
            "security_id": sid,
            "ticker": ticker,
            "market": Market.US.value,
            "asset_class": AssetClass.EQUITY.value,
            "name": rec[idx["name"]].strip(),
            "exchange": LISTED_EXCHANGES[exchange],
            "currency": "USD",
            "country": "US",
            "cik": int(rec[idx["cik"]]),
            "is_active": True,
            "source": SOURCE,
        }
    return list(rows.values())


async def fetch(client: httpx.AsyncClient, user_agent: str) -> list[dict[str, Any]]:
    res = await get_with_retry(client, URL, headers={"User-Agent": user_agent})
    return parse(res.json())
