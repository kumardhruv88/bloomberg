from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from kuber_core.db import securities
from sqlalchemy import Select, case, func, or_, select

from kuber_api.db import Conn
from kuber_api.schemas import Meta, SearchEnvelope, SecurityEnvelope, SecurityOut

router = APIRouter(prefix="/securities", tags=["securities"])
search_router = APIRouter(tags=["securities"])

ASSET_CLASSES = {"equity", "etf", "index", "fx", "crypto", "govt", "fund", "cmdty"}


def _out(row: Any) -> SecurityOut:
    m = row._mapping
    display = f"{m['ticker']} {m['market']}" if m["market"] else m["ticker"]
    return SecurityOut(
        **{k: m[k] for k in SecurityOut.model_fields if k != "display"}, display=display
    )


def _meta(rows: list[Any]) -> Meta:
    sources = sorted({r._mapping["source"] for r in rows}) or ["KUBER security master"]
    as_of = max((r._mapping["updated_at"] for r in rows), default=None)
    return Meta(source=", ".join(sources), as_of=as_of)


def _search_stmt(q: str, asset_class: str | None, market: str | None, limit: int) -> Select[Any]:
    tokens = q.strip().upper().split()
    ticker_q = tokens[0] if tokens else ""
    market_q = tokens[1] if len(tokens) > 1 and len(tokens[1]) == 2 else None
    name_q = q.strip().upper()
    t, n = securities.c.ticker, func.upper(securities.c.name)

    score = case(
        (t == ticker_q, 100),
        (t.startswith(ticker_q), 80),
        (n.startswith(name_q), 60),
        else_=40,
    )
    # Reference instruments and major listings first among equal scores.
    priority = case((securities.c.asset_class != "equity", 0), else_=1)
    stmt = (
        select(securities, score.label("score"))
        .where(securities.c.is_active.is_(True))
        .where(or_(t.startswith(ticker_q), n.contains(name_q)))
    )
    if market_q:
        stmt = stmt.where(securities.c.market == market_q)
    if market:
        stmt = stmt.where(securities.c.market == market.upper())
    if asset_class:
        stmt = stmt.where(securities.c.asset_class == asset_class.lower())
    return stmt.order_by(
        score.desc(), priority, func.length(securities.c.ticker), securities.c.name
    ).limit(limit)


@search_router.get("/search", response_model=SearchEnvelope)
async def search(
    conn: Conn,
    q: Annotated[str, Query(min_length=1, max_length=60, description="Ticker or name")],
    asset_class: Annotated[str | None, Query(description="Filter by asset class")] = None,
    market: Annotated[
        str | None, Query(max_length=2, description="Market code, e.g. US, IN")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> SearchEnvelope:
    if asset_class and asset_class.lower() not in ASSET_CLASSES:
        raise HTTPException(422, f"Unknown asset_class '{asset_class}'")
    rows = list((await conn.execute(_search_stmt(q, asset_class, market, limit))).all())
    return SearchEnvelope(data=[_out(r) for r in rows], meta=_meta(rows))


@router.get("/resolve", response_model=SecurityEnvelope)
async def resolve(
    conn: Conn,
    ticker: Annotated[str, Query(min_length=1, max_length=20)],
    market: Annotated[str | None, Query(max_length=2)] = None,
    asset_class: str | None = None,
) -> SecurityEnvelope:
    """Resolve terminal notation (e.g. ticker=TCS&market=IN) to a security."""
    stmt = select(securities).where(securities.c.ticker == ticker.upper())
    if market:
        stmt = stmt.where(securities.c.market == market.upper())
    if asset_class:
        stmt = stmt.where(securities.c.asset_class == asset_class.lower())
    # Prefer US listing when no market given and the ticker exists in several markets.
    stmt = stmt.order_by(case((securities.c.market == "US", 0), else_=1)).limit(1)
    row = (await conn.execute(stmt)).first()
    if row is None:
        raise HTTPException(404, f"No security for ticker '{ticker}'")
    return SecurityEnvelope(data=_out(row), meta=_meta([row]))


@router.get("/{security_id}", response_model=SecurityEnvelope)
async def get_security(conn: Conn, security_id: str) -> SecurityEnvelope:
    row = (
        await conn.execute(select(securities).where(securities.c.security_id == security_id))
    ).first()
    if row is None:
        raise HTTPException(404, f"Security '{security_id}' not found")
    return SecurityEnvelope(data=_out(row), meta=_meta([row]))
