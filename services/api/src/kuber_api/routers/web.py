"""Live web search: recent pages with their text, for the agents and anyone using the API."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from kuber_api.cache import UpstreamError
from kuber_api.routers.ask import RateLimiter
from kuber_api.schemas import Meta
from kuber_api.settings import Settings, get_settings
from kuber_api.websearch import search_web

router = APIRouter(prefix="/web", tags=["news"])


class WebResult(BaseModel):
    title: str
    url: str
    domain: str
    trusted: bool
    published: str | None
    text: str | None


class WebEnvelope(BaseModel):
    data: list[WebResult]
    meta: Meta


def limiter(request: Request) -> RateLimiter:
    found = getattr(request.app.state, "web_limiter", None)
    if found is None:
        found = request.app.state.web_limiter = RateLimiter(10)
    return found


@router.get("/search", response_model=WebEnvelope)
async def web_search(
    request: Request,
    cfg: Annotated[Settings, Depends(get_settings)],
    limit: Annotated[RateLimiter, Depends(limiter)],
    q: Annotated[str, Query(min_length=2, max_length=300)],
) -> WebEnvelope:
    if not limit.allow(request.client.host if request.client else "unknown"):
        raise HTTPException(429, "Too many web searches in a minute. Wait a moment.")
    try:
        hit = await search_web(request.app.state.engine, request.app.state.http, cfg, q)
    except UpstreamError as exc:
        raise HTTPException(502, "Web search is unavailable right now") from exc
    note = "Third-party pages; check the source before relying on a claim"
    if hit.stale:
        note += " · search unavailable, showing the last good copy"
    return WebEnvelope(
        data=[WebResult.model_validate(r) for r in hit.payload["results"]],
        meta=Meta(source=f"Web ({hit.payload['provider']})", as_of=hit.fetched_at, note=note),
    )
