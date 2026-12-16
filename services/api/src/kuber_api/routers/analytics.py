"""Analytics inputs and data health: aligned close series and source status."""

from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from kuber_core.db import bars_1d, ingest_runs, securities
from sqlalchemy import and_, func, select

from kuber_api.db import Conn
from kuber_api.routers.markets import _resolve_symbols, parse_symbols
from kuber_api.schemas import (
    ClosesEnvelope,
    CloseSeries,
    IngestRunOut,
    Meta,
    SourceCoverage,
    StatusEnvelope,
    StatusOut,
)

router = APIRouter(tags=["analytics"])


@router.get("/closes", response_model=ClosesEnvelope)
async def closes(
    conn: Conn,
    symbols: Annotated[str, Query(description="Comma-separated symbols (max 20)")],
    days: Annotated[int, Query(ge=5, le=3650)] = 365,
) -> ClosesEnvelope:
    """Daily closes per symbol over the window (each series keeps its own trading calendar)."""
    parsed = parse_symbols(symbols)[:20]
    if not parsed:
        raise HTTPException(422, "symbols must not be empty")
    secs = await _resolve_symbols(conn, parsed)
    ids = [s.security_id for s in secs]
    latest = await conn.scalar(
        select(func.max(bars_1d.c.date)).where(bars_1d.c.security_id.in_(ids))
    )
    series: dict[str, list[Any]] = {i: [] for i in ids}
    if latest is not None:
        stmt = (
            select(bars_1d.c.security_id, bars_1d.c.date, bars_1d.c.close)
            .where(
                and_(
                    bars_1d.c.security_id.in_(ids),
                    bars_1d.c.date >= latest - timedelta(days=days),
                )
            )
            .order_by(bars_1d.c.date)
        )
        for r in (await conn.execute(stmt)).all():
            series[r.security_id].append(r)
    data = [
        CloseSeries(
            security_id=s.security_id,
            display=f"{s.ticker} {s.market}" if s.market else s.ticker,
            ticker=s.ticker,
            market=s.market,
            asset_class=s.asset_class,
            name=s.name,
            currency=s.currency,
            dates=[r.date for r in series[s.security_id]],
            closes=[r.close for r in series[s.security_id]],
        )
        for s in secs
    ]
    return ClosesEnvelope(
        data=data, meta=Meta(source="KUBER price store", as_of=latest, note="End-of-day closes")
    )


@router.get("/status", response_model=StatusEnvelope)
async def status(conn: Conn) -> StatusEnvelope:
    """Latest run per ingest job/provider and price coverage per source."""
    last_id = (
        select(func.max(ingest_runs.c.id).label("id"))
        .group_by(ingest_runs.c.job, ingest_runs.c.provider)
        .subquery()
    )
    runs = (
        await conn.execute(
            select(ingest_runs)
            .where(ingest_runs.c.id.in_(select(last_id.c.id)))
            .order_by(ingest_runs.c.job, ingest_runs.c.provider)
        )
    ).all()
    coverage = (
        await conn.execute(
            select(
                bars_1d.c.source,
                func.count().label("bars"),
                func.count(func.distinct(bars_1d.c.security_id)).label("securities"),
                func.min(bars_1d.c.date).label("first"),
                func.max(bars_1d.c.date).label("last"),
            ).group_by(bars_1d.c.source)
        )
    ).all()
    by_class = (
        await conn.execute(
            select(securities.c.asset_class, func.count()).group_by(securities.c.asset_class)
        )
    ).all()
    return StatusEnvelope(
        data=StatusOut(
            runs=[
                IngestRunOut(
                    job=r.job,
                    provider=r.provider,
                    status=r.status,
                    rows=r.rows or 0,
                    started_at=r.started_at,
                    finished_at=r.finished_at,
                    error=r.error,
                )
                for r in runs
            ],
            coverage=[
                SourceCoverage(
                    source=c.source,
                    bars=c.bars,
                    securities=c.securities,
                    first=c.first,
                    last=c.last,
                )
                for c in coverage
            ],
            securities_by_class={k: v for k, v in by_class},
        ),
        meta=Meta(source="KUBER ingest"),
    )
