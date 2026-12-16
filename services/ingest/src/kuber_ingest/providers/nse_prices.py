"""NSE daily files → EOD bars for Indian equities (bhavcopy) and indices.

Public daily reports from nsearchives.nseindia.com. Fetched politely (one file per
trading day, throttled). Holidays/weekends return 404 and are skipped.
"""

import asyncio
import csv
import io
import logging
import zipfile
from collections.abc import AsyncIterator
from datetime import date, datetime, timedelta
from typing import Any

import httpx
from kuber_core import AssetClass, Market
from kuber_core.symbology import make_security_id

from kuber_ingest.providers.nse import SERIES

log = logging.getLogger(__name__)

BHAV_URL = (
    "https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_{d:%Y%m%d}_F_0000.csv.zip"
)
INDEX_URL = "https://nsearchives.nseindia.com/content/indices/ind_close_all_{d:%d%m%Y}.csv"
SOURCE = "NSE"
HEADERS = {"User-Agent": "Mozilla/5.0 (KUBER research)"}
INDEX_MAP = {"Nifty 50": "NIFTY", "Nifty Bank": "BANKNIFTY"}
THROTTLE_SEC = 0.6


def _f(v: str | None) -> float | None:
    v = (v or "").strip()
    return float(v) if v and v != "-" else None


def parse_bhavcopy(text: str) -> list[dict[str, Any]]:
    rows = []
    for rec in csv.DictReader(io.StringIO(text)):
        if rec.get("FinInstrmTp") != "STK" or rec.get("SctySrs") not in SERIES:
            continue
        o, h, lo, c = (_f(rec.get(k)) for k in ("OpnPric", "HghPric", "LwPric", "ClsPric"))
        if None in (o, h, lo, c):
            continue
        rows.append(
            {
                "security_id": make_security_id(
                    rec["TckrSymb"].strip(), AssetClass.EQUITY, Market.IN
                ),
                "date": date.fromisoformat(rec["TradDt"]),
                "open": o,
                "high": h,
                "low": lo,
                "close": c,
                "volume": _f(rec.get("TtlTradgVol")),
                "source": SOURCE,
            }
        )
    return rows


def parse_indices(text: str) -> list[dict[str, Any]]:
    rows = []
    for rec in csv.DictReader(io.StringIO(text)):
        ticker = INDEX_MAP.get((rec.get("Index Name") or "").strip())
        if not ticker:
            continue
        vals = [
            _f(rec.get(k))
            for k in (
                "Open Index Value",
                "High Index Value",
                "Low Index Value",
                "Closing Index Value",
            )
        ]
        o, h, lo, c = vals
        if c is None:
            continue
        rows.append(
            {
                "security_id": make_security_id(ticker, AssetClass.INDEX),
                "date": datetime.strptime(rec["Index Date"].strip(), "%d-%m-%Y").date(),
                "open": o or c,
                "high": h or c,
                "low": lo or c,
                "close": c,
                "volume": _f(rec.get("Volume")),
                "source": SOURCE,
            }
        )
    return rows


async def _get(client: httpx.AsyncClient, url: str) -> httpx.Response | None:
    res = await client.get(url, headers=HEADERS)
    if res.status_code == 404:
        return None  # holiday / weekend / not yet published
    res.raise_for_status()
    return res


async def iter_days(client: httpx.AsyncClient, days: int) -> AsyncIterator[list[dict[str, Any]]]:
    """Yield one trading day of equity + index bars at a time (newest first)."""
    day = date.today()
    end = day - timedelta(days=days)
    while day > end:
        if day.weekday() < 5:
            bhav = await _get(client, BHAV_URL.format(d=day))
            if bhav is not None:
                with zipfile.ZipFile(io.BytesIO(bhav.content)) as z:
                    rows = parse_bhavcopy(z.read(z.namelist()[0]).decode())
                idx = await _get(client, INDEX_URL.format(d=day))
                if idx is not None:
                    rows += parse_indices(idx.text)
                log.info("NSE %s: %d bars", day, len(rows))
                yield rows
            await asyncio.sleep(THROTTLE_SEC)
        day -= timedelta(days=1)
