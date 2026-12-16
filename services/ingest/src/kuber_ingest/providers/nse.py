"""NSE equity master list → Indian listed securities.

Source: NSE public archive EQUITY_L.csv (daily-updated list of listed equities).
"""

import csv
import io
from typing import Any

import httpx
from kuber_core import AssetClass, Market
from kuber_core.symbology import make_security_id

from kuber_ingest.http import get_with_retry

URL = "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv"
SOURCE = "NSE"
# Rolling-settlement and trade-for-trade series that represent normal listed shares.
SERIES = {"EQ", "BE", "BZ", "SM", "ST"}


def parse(text: str) -> list[dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(text))
    reader.fieldnames = [f.strip() for f in reader.fieldnames or []]
    rows: list[dict[str, Any]] = []
    for rec in reader:
        symbol = (rec.get("SYMBOL") or "").strip().upper()
        series = (rec.get("SERIES") or "").strip()
        if not symbol or series not in SERIES:
            continue
        isin = (rec.get("ISIN NUMBER") or "").strip() or None
        rows.append(
            {
                "security_id": make_security_id(symbol, AssetClass.EQUITY, Market.IN),
                "ticker": symbol,
                "market": Market.IN.value,
                "asset_class": AssetClass.EQUITY.value,
                "name": (rec.get("NAME OF COMPANY") or symbol).strip(),
                "exchange": "NSE",
                "currency": "INR",
                "country": "IN",
                "isin": isin,
                "is_active": True,
                "source": SOURCE,
            }
        )
    return rows


async def fetch(client: httpx.AsyncClient) -> list[dict[str, Any]]:
    # NSE rejects clients without a browser-like User-Agent; this is a public file.
    res = await get_with_retry(
        client, URL, headers={"User-Agent": "Mozilla/5.0 (KUBER research)", "Accept": "text/csv"}
    )
    return parse(res.text)
