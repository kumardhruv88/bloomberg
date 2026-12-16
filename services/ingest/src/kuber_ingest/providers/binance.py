"""Binance public spot klines → daily crypto bars (no key). USDT pairs proxy USD."""

from datetime import UTC, datetime
from typing import Any

import httpx
from kuber_core import AssetClass
from kuber_core.symbology import make_security_id

from kuber_ingest.http import get_with_retry

URL = "https://api.binance.com/api/v3/klines"
SOURCE = "Binance"
PAIRS = {
    "BTCUSD": "BTCUSDT",
    "ETHUSD": "ETHUSDT",
    "SOLUSD": "SOLUSDT",
    "BNBUSD": "BNBUSDT",
    "XRPUSD": "XRPUSDT",
}


def parse(ticker: str, klines: list[list[Any]]) -> list[dict[str, Any]]:
    sid = make_security_id(ticker, AssetClass.CRYPTO)
    now_ms = datetime.now(UTC).timestamp() * 1000
    rows = []
    for k in klines:
        if k[6] > now_ms:  # close time in the future → today's candle still forming
            continue
        rows.append(
            {
                "security_id": sid,
                "date": datetime.fromtimestamp(k[0] / 1000, UTC).date(),
                "open": float(k[1]),
                "high": float(k[2]),
                "low": float(k[3]),
                "close": float(k[4]),
                "volume": float(k[5]),
                "source": SOURCE,
            }
        )
    return rows


async def fetch(client: httpx.AsyncClient, days: int) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for ticker, symbol in PAIRS.items():
        params = {"symbol": symbol, "interval": "1d", "limit": min(days + 1, 1000)}
        res = await get_with_retry(client, URL, params=params)
        rows += parse(ticker, res.json())
    return rows
