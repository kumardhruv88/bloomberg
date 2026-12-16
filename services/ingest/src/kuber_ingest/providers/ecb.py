"""ECB euro foreign-exchange reference rates (daily, ~16:00 CET) → FX close bars.

Rates are quoted as units of currency per 1 EUR; crosses are derived.
Reference rates are a single daily fixing, so open = high = low = close.
"""

import csv
import io
import zipfile
from datetime import date, timedelta
from typing import Any

import httpx
from kuber_core import AssetClass
from kuber_core.symbology import make_security_id

from kuber_ingest.http import get_with_retry

URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.zip"
SOURCE = "ECB reference rates"


def _pair_rate(pair: str, eur: dict[str, float]) -> float | None:
    base, quote = pair[:3], pair[3:]
    b = 1.0 if base == "EUR" else eur.get(base)
    q = 1.0 if quote == "EUR" else eur.get(quote)
    if not b or not q:
        return None
    return q / b


def parse(text: str, pairs: list[str], since: date) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for rec in csv.DictReader(io.StringIO(text)):
        day = date.fromisoformat(rec["Date"])
        if day < since:
            continue
        eur = {}
        for ccy, val in rec.items():
            if ccy and ccy != "Date" and val and val.strip() not in ("N/A", ""):
                eur[ccy.strip()] = float(val)
        for pair in pairs:
            rate = _pair_rate(pair, eur)
            if rate is None:
                continue
            rows.append(
                {
                    "security_id": make_security_id(pair, AssetClass.FX),
                    "date": day,
                    "open": rate,
                    "high": rate,
                    "low": rate,
                    "close": rate,
                    "volume": None,
                    "source": SOURCE,
                }
            )
    return rows


async def fetch(client: httpx.AsyncClient, pairs: list[str], days: int) -> list[dict[str, Any]]:
    res = await get_with_retry(client, URL)
    with zipfile.ZipFile(io.BytesIO(res.content)) as z:
        text = z.read(z.namelist()[0]).decode()
    return parse(text, pairs, date.today() - timedelta(days=days))
