"""Market snapshot: per-security returns, technicals and liquidity for screening.

Computed once per market per trading day from daily bars and cached; the screener (EQS),
sector board (SECT) and heatmap (IMAP) all filter this one dataset client-side.
"""

from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import date, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request
from kuber_core.db import bars_1d, index_members, securities
from sqlalchemy import and_, func, select

from kuber_api.cache import cached_json
from kuber_api.db import Conn
from kuber_api.schemas import Meta, SnapshotEnvelope, SnapshotOut, SnapshotRow

router = APIRouter(tags=["screener"])

LOOKBACK_DAYS = 400


def _ret(closes: list[float], dates: list[date], last: date, days: int) -> float | None:
    """Return from the first close on/after `last - days` to the last close."""
    cutoff = last - timedelta(days=days)
    for d, c in zip(dates, closes, strict=True):
        if d >= cutoff:
            return closes[-1] / c - 1 if c and d != last else None
    return None


def _rsi(closes: list[float], period: int = 14) -> float | None:
    if len(closes) <= period:
        return None
    gain = loss = 0.0
    for i in range(1, period + 1):
        d = closes[i] - closes[i - 1]
        gain += max(d, 0)
        loss += max(-d, 0)
    gain /= period
    loss /= period
    for i in range(period + 1, len(closes)):
        d = closes[i] - closes[i - 1]
        gain = (gain * (period - 1) + max(d, 0)) / period
        loss = (loss * (period - 1) + max(-d, 0)) / period
    return 100.0 if loss == 0 else 100 - 100 / (1 + gain / loss)


def compute_row(bars: list[Any]) -> dict[str, Any] | None:
    """Metrics for one security from bars sorted oldest→newest (needs ≥ 2 bars)."""
    if len(bars) < 2:
        return None
    dates = [b.date for b in bars]
    closes = [float(b.close) for b in bars]
    last_d = dates[-1]
    last = closes[-1]
    year = bars[-252:]
    values = [float(b.close) * float(b.volume or 0) for b in bars[-20:]]
    sma50 = sum(closes[-50:]) / 50 if len(closes) >= 50 else None
    sma200 = sum(closes[-200:]) / 200 if len(closes) >= 200 else None
    ytd_start = date(last_d.year, 1, 1)
    ytd_base = next((c for d, c in zip(dates, closes, strict=True) if d >= ytd_start), None)
    high = max(float(b.high) for b in year)
    low = min(float(b.low) for b in year)
    return {
        "last": last,
        "as_of": last_d.isoformat(),
        "chg_1d": last / closes[-2] - 1 if closes[-2] else None,
        "ret_1w": _ret(closes, dates, last_d, 7),
        "ret_1m": _ret(closes, dates, last_d, 30),
        "ret_3m": _ret(closes, dates, last_d, 91),
        "ret_6m": _ret(closes, dates, last_d, 182),
        "ret_1y": _ret(closes, dates, last_d, 365),
        "ret_ytd": last / ytd_base - 1 if ytd_base and dates[-1] != ytd_start else None,
        "high_52w": high,
        "low_52w": low,
        "from_high": last / high - 1 if high else None,
        "volume": float(bars[-1].volume) if bars[-1].volume is not None else None,
        "traded_value": last * float(bars[-1].volume or 0),
        "avg_value_20d": sum(values) / len(values) if values else None,
        "sma50_gap": last / sma50 - 1 if sma50 else None,
        "sma200_gap": last / sma200 - 1 if sma200 else None,
        "rsi14": _rsi(closes[-120:]),
        "bars": len(bars),
    }


async def _build(conn: Conn, market: str, latest: date) -> dict[str, Any]:
    secs = (
        await conn.execute(
            select(
                securities.c.security_id,
                securities.c.ticker,
                securities.c.name,
                securities.c.sector,
            ).where(and_(securities.c.market == market, securities.c.asset_class == "equity"))
        )
    ).all()
    meta = {s.security_id: s for s in secs}
    members: dict[str, list[str]] = defaultdict(list)
    for m in (await conn.execute(select(index_members))).all():
        if m.security_id in meta:
            members[m.security_id].append(m.index_code)

    stmt = (
        select(
            bars_1d.c.security_id,
            bars_1d.c.date,
            bars_1d.c.high,
            bars_1d.c.low,
            bars_1d.c.close,
            bars_1d.c.volume,
        )
        .join(securities, securities.c.security_id == bars_1d.c.security_id)
        .where(
            and_(
                securities.c.market == market,
                securities.c.asset_class == "equity",
                bars_1d.c.date >= latest - timedelta(days=LOOKBACK_DAYS),
            )
        )
        .order_by(bars_1d.c.security_id, bars_1d.c.date)
    )
    by_sec: dict[str, list[Any]] = defaultdict(list)
    for r in (await conn.execute(stmt)).all():
        by_sec[r.security_id].append(r)

    def compute() -> list[dict[str, Any]]:
        rows = []
        for sid, bars in by_sec.items():
            # Only securities still trading in the latest session.
            if bars[-1].date != latest or sid not in meta:
                continue
            metrics = compute_row(bars)
            if metrics is None:
                continue
            s = meta[sid]
            rows.append(
                {
                    "security_id": sid,
                    "ticker": s.ticker,
                    "name": s.name,
                    "sector": s.sector,
                    "indices": sorted(members.get(sid, [])),
                    **metrics,
                }
            )
        return rows

    return {"as_of": latest.isoformat(), "rows": await asyncio.to_thread(compute)}


@router.get("/snapshot", response_model=SnapshotEnvelope)
async def snapshot(
    conn: Conn,
    request: Request,
    market: Annotated[str, Query(min_length=2, max_length=2)] = "IN",
) -> SnapshotEnvelope:
    mkt = market.upper()
    latest: date | None = await conn.scalar(
        select(func.max(bars_1d.c.date))
        .join(securities, securities.c.security_id == bars_1d.c.security_id)
        .where(and_(securities.c.market == mkt, securities.c.asset_class == "equity"))
    )
    if latest is None:
        return SnapshotEnvelope(
            data=SnapshotOut(market=mkt, as_of=None, rows=[]),
            meta=Meta(source="none", note=f"No equity prices loaded for market {mkt} yet"),
        )
    # Keyed by session date: a new day of bars produces a fresh snapshot automatically.
    cached = await cached_json(
        request.app.state.engine,
        f"snapshot:{mkt}:{latest.isoformat()}:v1",
        timedelta(days=30),
        lambda: _build(conn, mkt, latest),
    )
    payload = cached.payload
    return SnapshotEnvelope(
        data=SnapshotOut(
            market=mkt,
            as_of=payload["as_of"],
            rows=[SnapshotRow(**r) for r in payload["rows"]],
        ),
        meta=Meta(
            source="KUBER price store (NSE end-of-day)" if mkt == "IN" else "KUBER price store",
            as_of=latest,
            note=f"{len(payload['rows'])} securities traded in the latest session",
        ),
    )
