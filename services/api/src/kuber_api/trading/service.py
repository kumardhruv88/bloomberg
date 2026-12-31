"""Data for the trading endpoints: adjusted bars, ranked groups, the backtest and quotes.

Indian prices are cut to those at least `india_price_lag_days` old before anything is computed,
because SEBI requires that lag for educational use of market prices (docs/26). The cut is made
where bars are loaded, so no endpoint can forget it.
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
from kuber_core.db import bars_1d, index_members, securities
from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.cache import Cached, UpstreamError, cached_json
from kuber_api.settings import Settings
from kuber_api.trading import backtest as bt
from kuber_api.trading.bars import Action, Bar, adjust
from kuber_api.trading.costs import round_trip_rate
from kuber_api.trading.industries import SENSEX
from kuber_api.trading.ledger import Call, record
from kuber_api.trading.signals import (
    Raw,
    Regime,
    raw_factors,
    regime_of,
    score_absolute,
    score_group,
    view_for,
)

log = logging.getLogger(__name__)

HISTORY_DAYS = 420  # calendar days covering a year of sessions plus indicator warm-up
STALE_AFTER_DAYS = 4
TWELVEDATA = "https://api.twelvedata.com/time_series"

GROUPS: dict[str, dict[str, str]] = {
    "us_stocks": {"market": "US", "label": "Large US companies", "benchmark": "SPY"},
    "country_funds": {"market": "US", "label": "Country and index funds", "benchmark": "SPY"},
    "india_stocks": {"market": "IN", "label": "NIFTY Total Market companies", "benchmark": "NIFTY"},
    "crypto": {"market": "CRYPTO", "label": "Major coins", "benchmark": "BTCUSD"},
    "currencies": {"market": "FX", "label": "Major currency pairs", "benchmark": ""},
}


def group_of(asset_class: str, market: str | None) -> str | None:
    if asset_class == "equity":
        return {"US": "us_stocks", "IN": "india_stocks"}.get(market or "")
    return {"etf": "country_funds", "crypto": "crypto", "fx": "currencies"}.get(asset_class)


@dataclass(frozen=True)
class History:
    bars: list[Bar]
    actions: list[Action]
    source: str
    lagged: bool


def cutoff(market: str | None, cfg: Settings, today: date | None = None) -> date | None:
    """The newest usable date for a market, or None for no limit."""
    if market != "IN":
        return None
    return (today or datetime.now(UTC).date()) - timedelta(days=cfg.india_price_lag_days)


class TradingData:
    def __init__(self, engine: AsyncEngine, http: httpx.AsyncClient, cfg: Settings) -> None:
        self.engine, self.http, self.cfg = engine, http, cfg

    # ── one security ─────────────────────────────────────────────────────────

    async def history(self, sec: Any, days: int = HISTORY_DAYS) -> History:
        """Adjusted daily bars, oldest first. US names the store lacks, or holds stale, are
        fetched from Twelve Data on demand, so any US listing works."""
        is_indian = sec.market == "IN" or (sec.currency == "INR" and sec.asset_class == "index")
        limit = cutoff("IN" if is_indian else None, self.cfg)
        newest = limit or datetime.now(UTC).date()
        conds = [
            bars_1d.c.security_id == sec.security_id,
            bars_1d.c.date >= newest - timedelta(days=days),
        ]
        if limit:
            conds.append(bars_1d.c.date <= limit)
        async with self.engine.connect() as conn:
            rows = (
                await conn.execute(select(bars_1d).where(and_(*conds)).order_by(bars_1d.c.date))
            ).all()
        bars = [Bar(r.date, r.open, r.high, r.low, r.close, r.volume or 0.0) for r in rows]
        source = rows[-1].source if rows else ""
        stale = not bars or (newest - bars[-1].date).days > STALE_AFTER_DAYS
        fetchable = sec.market == "US" and sec.asset_class in ("equity", "etf")
        if stale and fetchable and self.cfg.twelvedata_api_key:
            fresh = await self._fetch_us(sec.ticker, max(len(bars), 400))
            if fresh and (not bars or fresh[-1].date >= bars[-1].date):
                bars, source = fresh, "Twelve Data"
        actions: list[Action] = []
        if sec.market == "IN":
            bars, actions = adjust(bars)
        return History(bars, actions, _source_name(source), limit is not None)

    async def _fetch_us(self, ticker: str, size: int) -> list[Bar]:
        async def fetch() -> list[list[Any]]:
            res = await self.http.get(
                TWELVEDATA,
                params={"symbol": ticker, "interval": "1day", "outputsize": min(size, 5000)},
                headers={"Authorization": f"apikey {self.cfg.twelvedata_api_key}"},
            )
            body = res.json()
            if res.status_code != 200 or body.get("status") == "error":
                raise RuntimeError(f"Twelve Data error {body.get('code', res.status_code)}")
            return [
                [v["datetime"][:10], *(float(v[k]) for k in ("open", "high", "low", "close")),
                 float(v.get("volume") or 0)]
                for v in reversed(body.get("values") or [])
            ]  # fmt: skip

        try:
            hit = await cached_json(
                self.engine, f"trading:bars:{ticker}:{min(size, 5000)}", timedelta(hours=6), fetch
            )
        except UpstreamError:
            return []
        return [Bar(date.fromisoformat(r[0]), *r[1:]) for r in hit.payload]

    async def quote(self, sec: Any) -> tuple[float, datetime] | None:
        """A fresh price for US stocks (Finnhub) or coins (Binance); None for everything else."""
        if sec.asset_class == "crypto" and sec.ticker.endswith("USD"):
            url = "https://api.binance.com/api/v3/ticker/price"
            params = {"symbol": f"{sec.ticker[:-3]}USDT"}
            field = "price"
        elif sec.market == "US" and self.cfg.finnhub_api_key:
            url = "https://finnhub.io/api/v1/quote"
            params = {"symbol": sec.ticker, "token": self.cfg.finnhub_api_key}
            field = "c"
        else:
            return None

        async def fetch() -> dict[str, float]:
            res = await self.http.get(url, params=params, timeout=8.0)
            if res.status_code != 200:
                raise RuntimeError(f"quote HTTP {res.status_code}")
            body = res.json()
            price = float(body.get(field) or 0)
            if price <= 0:
                raise RuntimeError("no quote")
            return {"price": price, "at": float(body.get("t") or datetime.now(UTC).timestamp())}

        try:
            hit = await cached_json(
                self.engine, f"trading:quote:{sec.ticker}", timedelta(seconds=60), fetch
            )
        except UpstreamError:
            return None
        if hit.stale:
            return None
        return hit.payload["price"], datetime.fromtimestamp(hit.payload["at"], UTC)

    # ── ranked groups ────────────────────────────────────────────────────────

    async def _closes(
        self, group: str, days: int, newest: date | None = None
    ) -> tuple[dict[str, Any], dict[str, list[tuple[date, float, float]]]]:
        """(securities by id, [(date, open, close)] by id) for a group."""
        market = GROUPS[group]["market"]
        conds: list[ColumnElement[bool]] = [securities.c.is_active.is_(True)]
        if group == "country_funds":
            conds += [securities.c.asset_class == "etf", securities.c.market == "US"]
        elif market in ("US", "IN"):
            conds += [securities.c.asset_class == "equity", securities.c.market == market]
        else:
            conds.append(securities.c.asset_class == ("crypto" if group == "crypto" else "fx"))
        if group == "india_stocks":
            members = select(index_members.c.security_id).where(
                index_members.c.index_code == "NIFTYTOTAL"
            )
            conds.append(securities.c.security_id.in_(members))
        base = and_(*conds)
        limit = cutoff(market, self.cfg)
        async with self.engine.connect() as conn:
            if newest is None:
                when: list[ColumnElement[bool]] = [
                    base,
                    bars_1d.c.security_id == securities.c.security_id,
                ]
                if limit:
                    when.append(bars_1d.c.date <= limit)
                newest = await conn.scalar(select(func.max(bars_1d.c.date)).where(and_(*when)))
            if newest is None:
                return {}, {}
            rows = (
                await conn.execute(
                    select(bars_1d.c.security_id, bars_1d.c.date, bars_1d.c.open, bars_1d.c.close)
                    .join(securities, securities.c.security_id == bars_1d.c.security_id)
                    .where(
                        base,
                        bars_1d.c.date >= newest - timedelta(days=days),
                        bars_1d.c.date <= newest,
                    )
                    .order_by(bars_1d.c.security_id, bars_1d.c.date)
                )
            ).all()
            secs = {
                s.security_id: s for s in (await conn.execute(select(securities).where(base))).all()
            }
        series: dict[str, list[tuple[date, float, float]]] = defaultdict(list)
        for r in rows:
            series[r.security_id].append((r.date, r.open, r.close))
        return secs, dict(series)

    async def ranking(self, group: str) -> Cached:
        """Every scored member of a group, best first, with its factor inputs."""

        async def fetch() -> dict[str, Any]:
            secs, series = await self._closes(group, HISTORY_DAYS)
            ranked = await asyncio.to_thread(_rank, group, secs, series)
            if group == "india_stocks" and ranked["as_of"]:
                await self._describe_india(ranked)
            await self._write_down(group, ranked)
            return ranked

        lag = self.cfg.india_price_lag_days if group == "india_stocks" else 0
        return await cached_json(
            self.engine, f"trading:rank:v2:{group}:{lag}", timedelta(hours=3), fetch
        )

    async def _describe_india(self, ranked: dict[str, Any]) -> None:
        """Add each company's index membership and its usual daily trading in rupees, the best
        measure of size the store has."""
        as_of = date.fromisoformat(ranked["as_of"])
        b, m = bars_1d.c, index_members.c
        ids = [i["security_id"] for i in ranked["items"]]
        async with self.engine.connect() as conn:
            traded = {
                r.security_id: r.value
                for r in await conn.execute(
                    select(b.security_id, func.avg(b.close * b.volume).label("value"))
                    .where(
                        b.security_id.in_(ids), b.date <= as_of, b.date > as_of - timedelta(days=90)
                    )
                    .group_by(b.security_id)
                )
            }
            member: dict[str, list[str]] = defaultdict(list)
            for r in await conn.execute(select(m.security_id, m.index_code)):
                member[r.security_id].append(r.index_code)
        for i in ranked["items"]:
            i["traded"] = traded.get(i["security_id"])
            i["indices"] = [c for c in ("NIFTY50", "NIFTY500") if c in member[i["security_id"]]]
            if i["symbol"].removesuffix(" IN") in SENSEX:
                i["indices"].append("SENSEX")

    async def _write_down(self, group: str, ranked: dict[str, Any]) -> None:
        """Put today's views on record so they can be graded later. Unrated groups have none."""
        if not ranked["as_of"] or (group == "india_stocks" and not self.cfg.india_paper_trading):
            return
        regime = Regime(**ranked["regime"]) if ranked["regime"] else None
        made_on = date.fromisoformat(ranked["as_of"])
        calls = [
            Call(
                "rules", made_on, i["security_id"], group,
                view_for(i["score"], Raw(**i["raw"]), regime).view, i["score"],
            )
            for i in ranked["items"]
        ]  # fmt: skip
        try:
            await record(self.engine, calls)
        except SQLAlchemyError:
            # The record is for grading; losing one day of it must not take the ranking down.
            log.exception("Could not record views for %s", group)

    async def backtest(self, group: str) -> Cached:
        """Only groups with several years of adjusted history can be tested honestly."""

        async def fetch() -> dict[str, Any] | None:
            secs, series = await self._closes(group, 365 * 20)
            return await asyncio.to_thread(_backtest, group, secs, series)

        return await cached_json(
            self.engine, f"trading:backtest:v1:{group}", timedelta(hours=24), fetch
        )


def _source_name(source: str) -> str:
    return "Twelve Data" if source.lower() == "twelvedata" else source


def _display(sec: Any) -> str:
    return f"{sec.ticker} {sec.market}" if sec.market else str(sec.ticker)


def _rank(
    group: str, secs: dict[str, Any], series: dict[str, list[tuple[date, float, float]]]
) -> dict[str, Any]:
    market = GROUPS[group]["market"]
    entries = []
    as_of: date | None = None
    for sid, rows in series.items():
        bars = [Bar(d, o, max(o, c), min(o, c), c, 0.0) for d, o, c in rows]
        if market == "IN":
            bars, _ = adjust(bars)
        closes = [b.close for b in bars]
        raw = raw_factors(closes)
        if raw is None or sid not in secs:
            continue
        as_of = max(as_of or rows[-1][0], rows[-1][0])
        entries.append((secs[sid], raw, closes, rows[-1][0]))
    # A name that stopped trading would be ranked on old prices.
    entries = [e for e in entries if as_of and (as_of - e[3]).days <= STALE_AFTER_DAYS]
    raws = [e[1] for e in entries]
    scored = (
        [score_absolute(r) for r in raws]
        if market in ("CRYPTO", "FX")
        else score_group(raws, market)
    )
    bench = next((e[2] for e in entries if e[0].ticker == GROUPS[group]["benchmark"]), None)
    regime = regime_of(bench) if bench else None
    items = [
        {
            "symbol": _display(sec),
            "security_id": sec.security_id,
            "name": sec.name,
            "currency": sec.currency,
            "sector": sec.sector,
            "last": closes[-1],
            "score": sc.score,
            "contributions": sc.contributions,
            "raw": asdict(raw),
            "spark": [round(c, 6) for c in closes[-60:][::3]],
        }
        for (sec, raw, closes, _), sc in zip(entries, scored, strict=True)
    ]
    items.sort(key=lambda i: (-i["score"], i["symbol"]))
    return {
        "as_of": as_of.isoformat() if as_of else None,
        "regime": asdict(regime) if regime else None,
        "items": items,
    }


def _thin(values: list[Any], count: int = 260) -> list[Any]:
    step = max(1, len(values) // count)
    out = values[::step]
    return out if out[-1] == values[-1] else [*out, values[-1]]


def _backtest(
    group: str, secs: dict[str, Any], series: dict[str, list[tuple[date, float, float]]]
) -> dict[str, Any] | None:
    market = GROUPS[group]["market"]
    # Start where at least four in five members have prices, then keep the ones that do.
    starts = sorted(rows[0][0] for rows in series.values() if rows)
    if len(starts) < 5:
        return None
    begin = starts[min(len(starts) - 1, int(0.8 * len(starts)))]
    maps = {
        secs[sid].ticker: {d: c for d, _, c in rows if d >= begin}
        for sid, rows in series.items()
        if rows and rows[0][0] <= begin and sid in secs
    }
    if not maps:
        return None
    dates = sorted(set.intersection(*(set(m) for m in maps.values())))
    result = bt.run(
        dates, {t: [m[d] for d in dates] for t, m in maps.items()}, market, round_trip_rate(market)
    )
    if result is None:
        return None
    out = asdict(result)
    out["dates"] = [d.isoformat() for d in _thin(result.dates)]
    out["strategy"] = [round(v, 4) for v in _thin(result.strategy)]
    out["benchmark"] = [round(v, 4) for v in _thin(result.benchmark)]
    return out
