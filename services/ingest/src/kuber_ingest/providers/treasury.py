"""US Treasury daily par yield curve (CMT) → yield 'bars' for every tenor, 1M-30Y (percent)."""

import csv
import io
from datetime import date, datetime, timedelta
from typing import Any

import httpx
from kuber_core import AssetClass
from kuber_core.symbology import make_security_id

from kuber_ingest.http import get_with_retry

URL = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
    "daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
    "&field_tdr_date_value={year}&page&_format=csv"
)
SOURCE = "US Treasury"
TENORS = {
    "US1M": "1 Mo",
    "US3M": "3 Mo",
    "US6M": "6 Mo",
    "US1Y": "1 Yr",
    "US2Y": "2 Yr",
    "US3Y": "3 Yr",
    "US5Y": "5 Yr",
    "US7Y": "7 Yr",
    "US10Y": "10 Yr",
    "US20Y": "20 Yr",
    "US30Y": "30 Yr",
}


def parse(text: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for rec in csv.DictReader(io.StringIO(text)):
        day = datetime.strptime(rec["Date"], "%m/%d/%Y").date()
        for ticker, col in TENORS.items():
            val = (rec.get(col) or "").strip()
            if not val:
                continue
            y = float(val)
            rows.append(
                {
                    "security_id": make_security_id(ticker, AssetClass.GOVT),
                    "date": day,
                    "open": y,
                    "high": y,
                    "low": y,
                    "close": y,
                    "volume": None,
                    "source": SOURCE,
                }
            )
    return rows


async def fetch(client: httpx.AsyncClient, days: int) -> list[dict[str, Any]]:
    since = date.today() - timedelta(days=days)
    rows: list[dict[str, Any]] = []
    for year in range(since.year, date.today().year + 1):
        res = await get_with_retry(client, URL.format(year=year))
        rows += [r for r in parse(res.text) if r["date"] >= since]
    return rows
