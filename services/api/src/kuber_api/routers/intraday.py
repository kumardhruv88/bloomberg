"""Intraday bars for GIP: Binance for crypto (no key), Twelve Data for US stocks, ETFs and FX.

Both are fetched on demand and cached briefly in the database, so a panel left open costs one
upstream call per interval. Indian stocks are not covered: NSE intraday data is not free from
any provider we can use (Twelve Data sells it on paid plans only).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from kuber_core.db import securities
from pydantic import BaseModel
from sqlalchemy import select

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.schemas import Meta
from kuber_api.settings import Settings, get_settings

router = APIRouter(tags=["intraday"])
Cfg = Annotated[Settings, Depends(get_settings)]

Interval = Literal["1min", "5min", "15min", "1h"]
BINANCE = "https://api.binance.com/api/v3/klines"
TWELVEDATA = "https://api.twelvedata.com/time_series"
BINANCE_INTERVAL: dict[str, str] = {"1min": "1m", "5min": "5m", "15min": "15m", "1h": "1h"}
MINUTES: dict[str, int] = {"1min": 1, "5min": 5, "15min": 15, "1h": 60}
MAX_BARS = 1000
TTL: dict[str, timedelta] = {
    "1min": timedelta(seconds=45),
    "5min": timedelta(minutes=2),
    "15min": timedelta(minutes=5),
    "1h": timedelta(minutes=15),
}
COVERAGE = "Intraday charts cover crypto, US-listed stocks and ETFs, and major currency pairs"


class IntradayBar(BaseModel):
    t: int  # bar open, Unix seconds (UTC)
    o: float
    h: float
    low: float
    c: float
    v: float | None


class IntradayOut(BaseModel):
    security_id: str
    display: str
    interval: str
    currency: str
    timezone: str
    bars: list[IntradayBar]


class IntradayEnvelope(BaseModel):
    data: IntradayOut
    meta: Meta


@dataclass(frozen=True)
class Route:
    provider: Literal["binance", "twelvedata"]
    symbol: str
    timezone: str  # the market's local time zone, for the axis
    source: str


def route_for(ticker: str, market: str | None, asset_class: str) -> Route | None:
    """Which provider serves a security's intraday bars, and under which symbol."""
    if asset_class == "crypto" and ticker.endswith("USD"):
        return Route("binance", f"{ticker[:-3]}USDT", "UTC", "Binance (USDT pair)")
    if asset_class in ("equity", "etf") and market == "US":
        return Route("twelvedata", ticker, "America/New_York", "Twelve Data")
    if asset_class == "fx" and len(ticker) == 6 and ticker.isalpha():
        return Route("twelvedata", f"{ticker[:3]}/{ticker[3:]}", "UTC", "Twelve Data")
    return None


def parse_binance(rows: list[list[Any]]) -> list[dict[str, Any]]:
    return [
        {
            "t": int(r[0]) // 1000,
            "o": float(r[1]),
            "h": float(r[2]),
            "low": float(r[3]),
            "c": float(r[4]),
            "v": float(r[5]),
        }
        for r in rows
    ]


def parse_twelvedata(values: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Twelve Data values (newest first, UTC 'YYYY-MM-DD HH:MM:SS') → oldest-first bars."""
    out = []
    for v in reversed(values):
        ts = datetime.strptime(v["datetime"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC)
        vol = v.get("volume")
        out.append(
            {
                "t": int(ts.timestamp()),
                "o": float(v["open"]),
                "h": float(v["high"]),
                "low": float(v["low"]),
                "c": float(v["close"]),
                "v": float(vol) if vol not in (None, "") else None,
            }
        )
    return out


async def _fetch(
    http: httpx.AsyncClient, route: Route, interval: str, bars: int, key: str | None
) -> list[dict[str, Any]]:
    if route.provider == "binance":
        res = await http.get(
            BINANCE,
            params={"symbol": route.symbol, "interval": BINANCE_INTERVAL[interval], "limit": bars},
        )
        if res.status_code == 400:
            raise LookupError(f"Binance has no {route.symbol} market")
        if res.status_code != 200:
            raise RuntimeError(f"Binance HTTP {res.status_code}")
        return parse_binance(res.json())
    # The key goes in a header so it never appears in a logged URL.
    res = await http.get(
        TWELVEDATA,
        params={
            "symbol": route.symbol,
            "interval": interval,
            "outputsize": bars,
            "timezone": "UTC",
            "order": "desc",
        },
        headers={"Authorization": f"apikey {key}"},
    )
    body = res.json() if res.headers.get("content-type", "").startswith("application/json") else {}
    if body.get("status") == "error" or res.status_code != 200:
        code = body.get("code", res.status_code)
        if code in (400, 404):
            raise LookupError(str(body.get("message", "Unknown symbol"))[:200])
        raise RuntimeError(f"Twelve Data error {code}")
    return parse_twelvedata(body.get("values") or [])


@router.get("/securities/{security_id}/intraday", response_model=IntradayEnvelope)
async def intraday(
    conn: Conn,
    request: Request,
    cfg: Cfg,
    security_id: str,
    interval: Interval = "5min",
    days: Annotated[int, Query(ge=1, le=10)] = 1,
) -> IntradayEnvelope:
    """Recent intraday bars. `days` is calendar days of 24-hour trading; US sessions are shorter,
    so the bar count is capped rather than exact."""
    row = (
        await conn.execute(
            select(
                securities.c.ticker,
                securities.c.market,
                securities.c.asset_class,
                securities.c.currency,
            ).where(securities.c.security_id == security_id)
        )
    ).first()
    if row is None:
        raise HTTPException(404, f"Security '{security_id}' not found")
    display = f"{row.ticker} {row.market}" if row.market else row.ticker
    route = route_for(row.ticker, row.market, row.asset_class)
    if route is None:
        raise HTTPException(404, f"No intraday data for {display}. {COVERAGE}.")
    if route.provider == "twelvedata" and not cfg.twelvedata_api_key:
        raise HTTPException(503, "Intraday stock data is not configured: set TWELVEDATA_API_KEY")

    bars = min(MAX_BARS, days * 24 * 60 // MINUTES[interval])
    key = f"intraday:{route.provider}:{route.symbol}:{interval}:{bars}"
    http: httpx.AsyncClient = request.app.state.http
    try:
        hit = await cached_json(
            request.app.state.engine,
            key,
            TTL[interval],
            lambda: _fetch(http, route, interval, bars, cfg.twelvedata_api_key),
        )
    except UpstreamError as exc:
        if isinstance(exc.__cause__, LookupError):
            raise HTTPException(404, f"No intraday data for {display}: {exc.__cause__}") from exc
        raise HTTPException(502, f"{route.source} is unavailable; try again shortly") from exc

    note = f"{interval} bars in UTC"
    if hit.stale:
        note += " · provider unavailable, showing last good copy"
    return IntradayEnvelope(
        data=IntradayOut(
            security_id=security_id,
            display=display,
            interval=interval,
            currency=row.currency,
            timezone=route.timezone,
            bars=[IntradayBar.model_validate(b) for b in hit.payload],
        ),
        meta=Meta(source=route.source, as_of=hit.fetched_at, note=note),
    )
