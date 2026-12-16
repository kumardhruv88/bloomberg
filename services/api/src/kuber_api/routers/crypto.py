"""Crypto market monitor and precious-metal proxies (CoinGecko public API, keyless)."""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Request
from kuber_core import AssetClass
from kuber_core.db import bars_1d, securities
from kuber_core.symbology import make_security_id
from sqlalchemy import select

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.schemas import (
    CommoditiesEnvelope,
    CommoditiesOut,
    Commodity,
    CryptoEnvelope,
    CryptoOut,
    Meta,
)

router = APIRouter(tags=["crypto & commodities"])

CG = "https://api.coingecko.com/api/v3"
SOURCE = "CoinGecko"
TROY_OUNCE_G = 31.1034768

# Spot metal pairs, preferred when ingest has loaded their daily bars.
SPOT = {"gold": "XAU/USD", "silver": "XAG/USD"}
SPOT_MIN_BARS = 20

# Exchange-traded tokens backed by physical metal: a keyless spot proxy until a metals key is set.
METALS = [
    ("gold", "Gold", "pax-gold", "PAX Gold (PAXG), 1 token = 1 troy oz"),
    ("silver", "Silver", "kinesis-silver", "Kinesis Silver (KAG), 1 token = 1 troy oz"),
]


async def _get(http: httpx.AsyncClient, path: str, **params: Any) -> Any:
    res = await http.get(f"{CG}{path}", params=params, headers={"Accept": "application/json"})
    if res.status_code != 200:
        raise RuntimeError(f"CoinGecko HTTP {res.status_code}")
    return res.json()


def _num(v: Any) -> float | None:
    return float(v) if isinstance(v, int | float) else None


def parse_coins(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "id": r["id"],
            "symbol": str(r.get("symbol", "")).upper(),
            "name": r.get("name"),
            "rank": r.get("market_cap_rank"),
            "image": r.get("image"),
            "price": _num(r.get("current_price")),
            "market_cap": _num(r.get("market_cap")),
            "volume_24h": _num(r.get("total_volume")),
            "high_24h": _num(r.get("high_24h")),
            "low_24h": _num(r.get("low_24h")),
            "change_1h": _num(r.get("price_change_percentage_1h_in_currency")),
            "change_24h": _num(r.get("price_change_percentage_24h_in_currency")),
            "change_7d": _num(r.get("price_change_percentage_7d_in_currency")),
            "change_30d": _num(r.get("price_change_percentage_30d_in_currency")),
            "change_1y": _num(r.get("price_change_percentage_1y_in_currency")),
            "ath": _num(r.get("ath")),
            "ath_change": _num(r.get("ath_change_percentage")),
            "circulating_supply": _num(r.get("circulating_supply")),
            "max_supply": _num(r.get("max_supply")),
            # 7-day hourly sparkline, thinned to ~42 points (every 4h) to keep payloads small.
            "spark_7d": [
                round(v, 8)
                for v in (r.get("sparkline_in_7d") or {}).get("price", [])[::4]
                if isinstance(v, int | float)
            ],
        }
        for r in rows
    ]


def parse_global(g: dict[str, Any]) -> dict[str, Any]:
    d = g.get("data", {})
    pct = d.get("market_cap_percentage", {})
    return {
        "total_market_cap": _num(d.get("total_market_cap", {}).get("usd")),
        "total_volume": _num(d.get("total_volume", {}).get("usd")),
        "market_cap_change_24h": _num(d.get("market_cap_change_percentage_24h_usd")),
        "btc_dominance": _num(pct.get("btc")),
        "eth_dominance": _num(pct.get("eth")),
        "active_cryptocurrencies": d.get("active_cryptocurrencies"),
        "markets": d.get("markets"),
    }


@router.get("/crypto", response_model=CryptoEnvelope)
async def crypto(request: Request) -> CryptoEnvelope:
    """Top 250 coins by market cap plus global market stats (refreshed every 5 minutes)."""
    engine, http = request.app.state.engine, request.app.state.http
    try:
        coins = await cached_json(
            engine,
            "coingecko:markets:250",
            timedelta(minutes=5),
            lambda: _fetch_coins(http),
        )
        glob = await cached_json(
            engine,
            "coingecko:global",
            timedelta(minutes=5),
            lambda: _fetch_global(http),
        )
    except UpstreamError as exc:
        raise HTTPException(502, f"CoinGecko unavailable: {exc}") from exc
    note = "Prices in USD · refreshed every 5 min"
    if coins.stale or glob.stale:
        note += " · provider rate-limited, showing last good copy"
    return CryptoEnvelope(
        data=CryptoOut.model_validate({"global": glob.payload, "coins": coins.payload}),
        meta=Meta(source=SOURCE, as_of=coins.fetched_at, note=note),
    )


async def _fetch_coins(http: httpx.AsyncClient) -> list[dict[str, Any]]:
    rows = await _get(
        http,
        "/coins/markets",
        vs_currency="usd",
        order="market_cap_desc",
        per_page=250,
        page=1,
        sparkline="true",
        price_change_percentage="1h,24h,7d,30d,1y",
    )
    return parse_coins(rows)


async def _fetch_global(http: httpx.AsyncClient) -> dict[str, Any]:
    return parse_global(await _get(http, "/global"))


async def _metal_history(http: httpx.AsyncClient, coin: str) -> list[list[Any]]:
    data = await _get(
        http, f"/coins/{coin}/market_chart", vs_currency="usd", days=365, interval="daily"
    )
    out: dict[str, float] = {}
    for ts, price in data.get("prices", []):
        day = datetime.fromtimestamp(ts / 1000, UTC).date().isoformat()
        out[day] = float(price)  # last value per day wins
    return [[d, p] for d, p in sorted(out.items())]


async def _usdinr(conn: Conn) -> float | None:
    sid = make_security_id("USDINR", AssetClass.FX)
    row = (
        await conn.execute(
            select(bars_1d.c.close)
            .where(bars_1d.c.security_id == sid)
            .order_by(bars_1d.c.date.desc())
            .limit(1)
        )
    ).first()
    return float(row.close) if row else None


async def _spot_history(conn: Conn) -> dict[str, list[list[Any]]]:
    """metal key → [[date, close], ...] for ~1 year, for spot pairs with enough bars."""
    rows = (
        await conn.execute(
            select(securities.c.ticker, securities.c.security_id).where(
                securities.c.ticker.in_(list(SPOT.values()))
            )
        )
    ).all()
    out: dict[str, list[list[Any]]] = {}
    for key, ticker in SPOT.items():
        ids = [r.security_id for r in rows if r.ticker == ticker]
        if not ids:
            continue
        bars = (
            await conn.execute(
                select(bars_1d.c.date, bars_1d.c.close)
                .where(bars_1d.c.security_id.in_(ids))
                .order_by(bars_1d.c.date.desc())
                .limit(260)
            )
        ).all()
        if len(bars) >= SPOT_MIN_BARS:
            out[key] = [[b.date.isoformat(), float(b.close)] for b in reversed(bars)]
    return out


@router.get("/commodities", response_model=CommoditiesEnvelope)
async def commodities(conn: Conn, request: Request) -> CommoditiesEnvelope:
    """Gold and silver (USD per troy oz) with 1-year history and Indian retail units."""
    engine, http = request.app.state.engine, request.app.state.http
    items: list[Commodity] = []
    stale = False
    fetched: datetime | None = None
    spot = await _spot_history(conn)
    for key, name, coin, proxy in METALS:
        points: list[list[Any]]
        if key in spot:
            points, proxy = spot[key], f"Spot {SPOT[key]} (daily close)"
        else:
            try:
                hist = await cached_json(
                    engine,
                    f"coingecko:chart:{coin}:365",
                    timedelta(minutes=30),
                    lambda coin=coin: _metal_history(http, coin),  # type: ignore[misc]
                )
            except UpstreamError:
                continue
            stale = stale or hist.stale
            fetched = hist.fetched_at
            points = hist.payload
        if not points:
            continue
        last = float(points[-1][1])
        prev = float(points[-2][1]) if len(points) > 1 else None
        year = [float(p[1]) for p in points]
        items.append(
            Commodity(
                key=key,
                name=name,
                unit="USD / troy oz",
                proxy=proxy,
                price=last,
                change_pct=(last / prev - 1) if prev else None,
                high_52w=max(year),
                low_52w=min(year),
                return_1y=(last / year[0] - 1) if year[0] else None,
                dates=[p[0] for p in points],
                closes=[float(p[1]) for p in points],
            )
        )
    if not items:
        raise HTTPException(502, "Commodity proxies unavailable (CoinGecko)")
    source = "Spot metals (daily bars)" if len(spot) == len(SPOT) else SOURCE
    usdinr = await _usdinr(conn)
    by = {c.key: c.price for c in items}
    ratio = by["gold"] / by["silver"] if "gold" in by and "silver" in by and by["silver"] else None
    if spot and len(spot) == len(SPOT):
        note = "Spot gold and silver, daily closes; energy and agriculture need a market-data key"
    else:
        note = (
            "Spot proxies from metal-backed tokens; energy and agriculture need a market-data key"
        )
    if stale:
        note += " · provider rate-limited, showing last good copy"
    return CommoditiesEnvelope(
        data=CommoditiesOut(
            items=items,
            usdinr=usdinr,
            gold_silver_ratio=ratio,
            gold_inr_10g=by["gold"] * usdinr / TROY_OUNCE_G * 10
            if usdinr and "gold" in by
            else None,
            silver_inr_kg=(
                by["silver"] * usdinr / TROY_OUNCE_G * 1000 if usdinr and "silver" in by else None
            ),
        ),
        meta=Meta(source=source, as_of=fetched, note=note),
    )
