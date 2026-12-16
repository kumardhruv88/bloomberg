"""Monitor endpoints: watchlist rows by symbol and market movers (end-of-day)."""

from collections import defaultdict
from datetime import date, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Query
from kuber_core.db import bars_1d, securities
from sqlalchemy import and_, case, func, select

from kuber_api.db import Conn
from kuber_api.schemas import Meta, MonitorEnvelope, MonitorRow

router = APIRouter(tags=["markets"])

SPARK_DAYS = 30
YEAR_DAYS = 370  # calendar days covering ~252 sessions
MAX_SYMBOLS = 100


def parse_symbols(raw: str) -> list[tuple[str, str | None]]:
    """'RELIANCE IN, NIFTY, AAPL US' → [('RELIANCE', 'IN'), ('NIFTY', None), ('AAPL', 'US')]."""
    out: list[tuple[str, str | None]] = []
    for part in raw.split(","):
        tokens = part.strip().upper().split()
        if not tokens:
            continue
        market = tokens[1] if len(tokens) > 1 and len(tokens[1]) == 2 else None
        out.append((tokens[0], market))
    return out[:MAX_SYMBOLS]


async def _resolve_symbols(conn: Conn, symbols: list[tuple[str, str | None]]) -> list[Any]:
    """Resolve symbols in request order; unknown symbols are skipped."""
    tickers = sorted({t for t, _ in symbols})
    rows = (await conn.execute(select(securities).where(securities.c.ticker.in_(tickers)))).all()
    by_ticker: dict[str, list[Any]] = defaultdict(list)
    for r in rows:
        by_ticker[r.ticker].append(r)

    resolved: list[Any] = []
    for ticker, market in symbols:
        candidates = by_ticker.get(ticker, [])
        if market:
            candidates = [c for c in candidates if c.market == market]
        # Without a market: reference instruments (no market) first, then the US listing.
        candidates.sort(key=lambda c: (c.market is not None, c.market != "US"))
        if candidates:
            resolved.append(candidates[0])
    return resolved


async def _monitor_rows(conn: Conn, secs: list[Any]) -> list[MonitorRow]:
    """Build monitor rows (last, change, 52W range, spark) from the last year of bars."""
    if not secs:
        return []
    ids = [s.security_id for s in secs]
    latest = await conn.scalar(
        select(func.max(bars_1d.c.date)).where(bars_1d.c.security_id.in_(ids))
    )
    history: dict[str, list[Any]] = defaultdict(list)
    if latest is not None:
        stmt = (
            select(
                bars_1d.c.security_id,
                bars_1d.c.date,
                bars_1d.c.high,
                bars_1d.c.low,
                bars_1d.c.close,
                bars_1d.c.volume,
                bars_1d.c.source,
            )
            .where(
                and_(
                    bars_1d.c.security_id.in_(ids),
                    bars_1d.c.date >= latest - timedelta(days=YEAR_DAYS),
                )
            )
            .order_by(bars_1d.c.security_id, bars_1d.c.date)
        )
        for r in (await conn.execute(stmt)).all():
            history[r.security_id].append(r)

    out: list[MonitorRow] = []
    for s in secs:
        bars = history.get(s.security_id, [])
        base: dict[str, Any] = {
            "security_id": s.security_id,
            "ticker": s.ticker,
            "market": s.market,
            "asset_class": s.asset_class,
            "name": s.name,
            "currency": s.currency,
            "region": s.region,
            "display": f"{s.ticker} {s.market}" if s.market else s.ticker,
        }
        if not bars:
            out.append(MonitorRow(**base))
            continue
        last = bars[-1]
        prev = bars[-2].close if len(bars) > 1 else None
        chg = last.close - prev if prev is not None else None
        year = bars[-252:]
        out.append(
            MonitorRow(
                **base,
                last=last.close,
                prev_close=prev,
                change=chg,
                change_pct=chg / prev if chg is not None and prev else None,
                volume=last.volume,
                traded_value=last.close * last.volume if last.volume is not None else None,
                high52=max(b.high for b in year),
                low52=min(b.low for b in year),
                spark=[b.close for b in bars[-SPARK_DAYS:]],
                as_of=last.date,
                source=last.source,
            )
        )
    return out


def _meta(rows: list[MonitorRow], note: str) -> Meta:
    sources = sorted({r.source for r in rows if r.source})
    dates = [r.as_of for r in rows if r.as_of]
    return Meta(source=", ".join(sources) or "none", as_of=max(dates, default=None), note=note)


@router.get("/monitor", response_model=MonitorEnvelope)
async def monitor(
    conn: Conn,
    symbols: Annotated[
        str, Query(description="Comma-separated terminal symbols, e.g. 'RELIANCE IN,NIFTY,BTCUSD'")
    ],
) -> MonitorEnvelope:
    parsed = parse_symbols(symbols)
    if not parsed:
        raise HTTPException(422, "symbols must not be empty")
    rows = await _monitor_rows(conn, await _resolve_symbols(conn, parsed))
    return MonitorEnvelope(data=rows, meta=_meta(rows, "End-of-day data"))


MoverSort = Literal["gainers", "losers", "active"]


@router.get("/movers", response_model=MonitorEnvelope)
async def movers(
    conn: Conn,
    market: Annotated[str, Query(min_length=2, max_length=2)] = "IN",
    sort: MoverSort = "gainers",
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    min_value: Annotated[
        float, Query(ge=0, description="Minimum traded value (close x volume) in local currency")
    ] = 0,
) -> MonitorEnvelope:
    """Top equity movers between the market's last two sessions."""
    mkt = market.upper()
    in_market = and_(
        bars_1d.c.security_id == securities.c.security_id,
        securities.c.market == mkt,
        securities.c.asset_class == "equity",
    )
    latest: date | None = await conn.scalar(select(func.max(bars_1d.c.date)).where(in_market))
    if latest is None:
        return MonitorEnvelope(
            data=[], meta=Meta(source="none", note=f"No equity prices loaded for market {mkt} yet")
        )
    prev_date: date | None = await conn.scalar(
        select(func.max(bars_1d.c.date)).where(in_market, bars_1d.c.date < latest)
    )
    if prev_date is None:
        return MonitorEnvelope(
            data=[], meta=Meta(source="none", as_of=latest, note="Need two sessions of prices")
        )

    # One row per security with both sessions present: last close, previous close, volume.
    is_last = bars_1d.c.date == latest
    pair = (
        select(
            bars_1d.c.security_id,
            func.max(case((is_last, bars_1d.c.close))).label("last"),
            func.max(case((bars_1d.c.date == prev_date, bars_1d.c.close))).label("prev"),
            func.max(case((is_last, bars_1d.c.volume))).label("volume"),
        )
        .where(in_market, bars_1d.c.date.in_([latest, prev_date]))
        .group_by(bars_1d.c.security_id)
        .subquery()
    )
    candidates = [
        r
        for r in (await conn.execute(select(pair))).all()
        if r.last is not None and r.prev and (r.last * (r.volume or 0)) >= min_value
    ]

    def key(r: Any) -> float:
        if sort == "active":
            return -float(r.last * (r.volume or 0))
        pct = float((r.last - r.prev) / r.prev)
        return -pct if sort == "gainers" else pct

    top_ids = [r.security_id for r in sorted(candidates, key=key)[:limit]]
    sec_rows = {
        r.security_id: r
        for r in (
            await conn.execute(select(securities).where(securities.c.security_id.in_(top_ids)))
        ).all()
    }
    rows = await _monitor_rows(conn, [sec_rows[i] for i in top_ids if i in sec_rows])
    note = f"End-of-day · {len(candidates)} {mkt} equities ranked ({prev_date} → {latest})"
    return MonitorEnvelope(data=rows, meta=_meta(rows, note))
