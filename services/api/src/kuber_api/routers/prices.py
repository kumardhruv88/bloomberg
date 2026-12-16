from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from kuber_core.db import bars_1d, securities
from sqlalchemy import and_, func, select

from kuber_api.db import Conn
from kuber_api.schemas import BarOut, BarsEnvelope, Meta, QuoteOut, QuotesEnvelope

router = APIRouter(tags=["prices"])

EOD_NOTE = "End-of-day data"


@router.get("/securities/{security_id}/bars", response_model=BarsEnvelope)
async def get_bars(
    conn: Conn,
    security_id: str,
    start: date | None = None,
    end: date | None = None,
    limit: Annotated[int, Query(ge=1, le=5000)] = 1000,
) -> BarsEnvelope:
    exists = await conn.scalar(
        select(securities.c.security_id).where(securities.c.security_id == security_id)
    )
    if exists is None:
        raise HTTPException(404, f"Security '{security_id}' not found")

    conds = [bars_1d.c.security_id == security_id]
    if start:
        conds.append(bars_1d.c.date >= start)
    if end:
        conds.append(bars_1d.c.date <= end)
    # Latest `limit` bars, returned oldest → newest for charting.
    stmt = select(bars_1d).where(and_(*conds)).order_by(bars_1d.c.date.desc()).limit(limit)
    rows = list(reversed((await conn.execute(stmt)).all()))
    sources = sorted({r.source for r in rows})
    return BarsEnvelope(
        data=[
            BarOut(date=r.date, open=r.open, high=r.high, low=r.low, close=r.close, volume=r.volume)
            for r in rows
        ],
        meta=Meta(
            source=", ".join(sources) or "none",
            as_of=rows[-1].date if rows else None,
            note=EOD_NOTE if rows else "No price history loaded for this security yet",
        ),
    )


@router.get("/quotes", response_model=QuotesEnvelope)
async def get_quotes(
    conn: Conn,
    ids: Annotated[str, Query(description="Comma-separated security ids (max 100)")],
) -> QuotesEnvelope:
    id_list = [i.strip() for i in ids.split(",") if i.strip()][:100]
    if not id_list:
        raise HTTPException(422, "ids must not be empty")

    # Rank bars per security by date (window function works in SQLite and Postgres).
    rn = func.row_number().over(partition_by=bars_1d.c.security_id, order_by=bars_1d.c.date.desc())
    ranked = (
        select(
            bars_1d.c.security_id, bars_1d.c.date, bars_1d.c.close, bars_1d.c.source, rn.label("rn")
        )
        .where(bars_1d.c.security_id.in_(id_list))
        .subquery()
    )
    rows = (await conn.execute(select(ranked).where(ranked.c.rn <= 2))).all()
    secs = {
        r.security_id: r
        for r in (
            await conn.execute(select(securities).where(securities.c.security_id.in_(id_list)))
        ).all()
    }

    latest: dict[str, list[tuple[date, float, str]]] = {}
    for r in rows:
        latest.setdefault(r.security_id, []).append((r.date, r.close, r.source))

    quotes: list[QuoteOut] = []
    for sid in id_list:  # preserve request order
        sec, bars = secs.get(sid), sorted(latest.get(sid, []), reverse=True)
        if sec is None or not bars:
            continue
        (d, last, src), prev = bars[0], (bars[1][1] if len(bars) > 1 else None)
        chg = last - prev if prev is not None else None
        quotes.append(
            QuoteOut(
                security_id=sid,
                display=f"{sec.ticker} {sec.market}" if sec.market else sec.ticker,
                name=sec.name,
                currency=sec.currency,
                last=last,
                prev_close=prev,
                change=chg,
                change_pct=(chg / prev) if chg is not None and prev else None,
                as_of=d,
                source=src,
            )
        )
    return QuotesEnvelope(
        data=quotes,
        meta=Meta(
            source=", ".join(sorted({q.source for q in quotes})) or "none",
            as_of=max((q.as_of for q in quotes), default=None),
            note=EOD_NOTE,
        ),
    )
