"""Document search (RAG) for Ask KUBER: GET /v1/rag/search and GET /v1/rag/status.

Search indexes a company's latest SEC filings on first use, folds in recent headlines, and
returns the best passages with their source. Ask KUBER reaches it through the
`search_documents` tool, like every other tool, so the model never fetches anything itself.
"""

from __future__ import annotations

import logging
from dataclasses import asdict
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, FastAPI, HTTPException, Query, Request
from kuber_core.db import countries, securities
from pydantic import BaseModel
from sqlalchemy import select

from kuber_api.db import Conn
from kuber_api.rag.embed import Embedder
from kuber_api.rag.service import Rag
from kuber_api.routers.ask import RateLimiter
from kuber_api.schemas import Meta
from kuber_api.settings import get_settings

log = logging.getLogger(__name__)
router = APIRouter(prefix="/rag", tags=["rag"])

SEARCHES_PER_MINUTE = 30


class RagHit(BaseModel):
    chunk_id: str
    doc_id: str
    kind: str
    title: str
    section: str | None
    url: str | None
    published: str | None
    text: str
    score: float


class RagSearch(BaseModel):
    query: str
    mode: str
    indexed: list[str]
    hits: list[RagHit]


class RagSearchEnvelope(BaseModel):
    data: RagSearch
    meta: Meta


class RagStatusEnvelope(BaseModel):
    data: dict[str, Any]
    meta: Meta


def get_rag(app: FastAPI) -> Rag:
    rag = getattr(app.state, "rag", None)
    if rag is None:
        s = get_settings()
        embedder = Embedder(
            app.state.http, s.gemini_api_key, s.rag_embedding_model, s.rag_embedding_dims
        )
        rag = Rag(app.state.engine, app.state.http, embedder, backfill=s.rag_embed_backfill)
        app.state.rag = rag
    return rag


def _limiter(app: FastAPI) -> RateLimiter:
    limiter = getattr(app.state, "rag_limiter", None)
    if limiter is None:
        limiter = RateLimiter(SEARCHES_PER_MINUTE)
        app.state.rag_limiter = limiter
    return limiter


@router.get("/search", response_model=RagSearchEnvelope)
async def search(
    request: Request,
    conn: Conn,
    q: Annotated[str, Query(min_length=2, max_length=300)],
    security_id: Annotated[str | None, Query(max_length=12)] = None,
    country: Annotated[str | None, Query(min_length=2, max_length=3)] = None,
    kind: Literal["filing", "news"] | None = None,
    k: Annotated[int, Query(ge=1, le=10)] = 6,
) -> RagSearchEnvelope:
    client = request.client.host if request.client else "unknown"
    if not _limiter(request.app).allow(client):
        raise HTTPException(429, "Too many document searches in a minute.")
    rag = get_rag(request.app)

    indexed: list[str] = []
    if security_id:
        sec = (
            await conn.execute(
                select(securities.c.cik, securities.c.name).where(
                    securities.c.security_id == security_id
                )
            )
        ).first()
        if sec is None:
            raise HTTPException(404, f"Unknown security {security_id}")
        if sec.cik and kind != "news":
            indexed = await rag.ensure_filings(security_id, int(sec.cik), sec.name)

    iso2 = None
    if country:
        code = country.upper()
        if len(code) == 3:
            code = (
                await conn.scalar(select(countries.c.iso2).where(countries.c.iso3 == code))
            ) or ""
        iso2 = code or None

    await rag.sync_news()
    await rag.backfill()
    result = await rag.search(q, security_id=security_id, country=iso2, kind=kind, k=k)
    return RagSearchEnvelope(
        data=RagSearch(
            query=q,
            mode=result.mode,
            indexed=indexed,
            hits=[RagHit(**asdict(h)) for h in result.hits],
        ),
        meta=Meta(
            source="SEC EDGAR filings and news indexed by KUBER",
            as_of=datetime.now(UTC),
            note="Hybrid keyword + embedding search"
            if result.mode == "hybrid"
            else "Keyword search (embeddings unavailable)",
        ),
    )


@router.get("/status", response_model=RagStatusEnvelope)
async def status(request: Request) -> RagStatusEnvelope:
    data = await get_rag(request.app).status()
    return RagStatusEnvelope(data=data, meta=Meta(source="KUBER", as_of=datetime.now(UTC)))
