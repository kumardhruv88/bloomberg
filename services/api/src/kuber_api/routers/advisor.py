"""POST /v1/advisor: the multi-agent advisor, streamed as server-sent events.

Events, in order: note? -> plan -> (agent | tool)* -> report | error -> trace -> done. Each is a
line pair `event: <name>` / `data: <json>`. Streaming lets the page show the team working instead
of a spinner for the 20-60 seconds a full report takes on free models.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from kuber_api.advisor.orchestrator import Advisor, AdvisorInput, Holding, Profile, ReportCache
from kuber_api.ai.gateway import get_gateway
from kuber_api.ai.guardrails import check_input
from kuber_api.ai.tracing import get_trace_store, start_trace
from kuber_api.ask.llm import NOT_CONFIGURED
from kuber_api.ask.tools import InternalApi
from kuber_api.routers.ask import RateLimiter
from kuber_api.settings import get_settings

log = logging.getLogger(__name__)
router = APIRouter(tags=["advisor"])

DONE = object()


class AdvisorRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    profile: Profile | None = None
    holdings: list[Holding] = Field(default_factory=list, max_length=30)
    base: str = Field(default="INR", pattern="^(INR|USD)$")


def advisor_limiter(request: Request) -> RateLimiter:
    limiter = getattr(request.app.state, "advisor_limiter", None)
    if limiter is None:
        limiter = RateLimiter(get_settings().advisor_requests_per_minute)
        request.app.state.advisor_limiter = limiter
    return limiter


def report_cache(request: Request) -> ReportCache:
    cache = getattr(request.app.state, "advisor_cache", None)
    if cache is None:
        cache = ReportCache()
        request.app.state.advisor_cache = cache
    return cache


def sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


@router.post("/advisor")
async def advisor(
    body: AdvisorRequest,
    request: Request,
    limiter: Annotated[RateLimiter, Depends(advisor_limiter)],
    cache: Annotated[ReportCache, Depends(report_cache)],
) -> StreamingResponse:
    client = request.client.host if request.client else "unknown"
    if not limiter.allow(client):
        raise HTTPException(429, "Too many advisor requests in a minute. Wait a moment.")
    settings = get_settings()
    gateway = get_gateway(request.app, settings)
    if not gateway.models:
        raise HTTPException(503, NOT_CONFIGURED)

    queue: asyncio.Queue[Any] = asyncio.Queue()

    traces = get_trace_store(request.app)
    outcome: dict[str, Any] = {}

    async def emit(event: str, data: dict[str, Any]) -> None:
        if event in ("report", "error"):
            outcome[event] = data
        await queue.put(sse(event, data))

    async def work() -> None:
        # The trace keeps the redacted question only.
        with start_trace(
            traces, "advisor", check_input(body.question).text, tags=["advisor"]
        ) as trace:
            await research()
            report = (outcome.get("report") or {}).get("report") or {}
            trace.output = report.get("summary") or report.get("headline")
            if "error" in outcome:
                trace.status = "error"
            elif (outcome.get("report") or {}).get("refused"):
                trace.status = "refused"
            snapshot = trace.snapshot()
        await queue.put(sse("trace", snapshot))
        await queue.put(sse("done", {}))
        await queue.put(DONE)

    async def research() -> None:
        transport = httpx.ASGITransport(app=request.app)
        try:
            async with httpx.AsyncClient(
                transport=transport, base_url="http://kuber.internal", timeout=30.0
            ) as internal:
                advisor = Advisor(
                    gateway,
                    InternalApi(internal),
                    cache,
                    fast_models=settings.advisor_models,
                    lead_models=settings.advisor_lead_models,
                )
                await advisor.run(
                    AdvisorInput(body.question, body.profile, body.holdings, body.base), emit
                )
        except Exception:
            log.exception("Advisor run failed")
            await emit("error", {"message": "The advisor hit an unexpected error. Try again."})

    async def stream() -> AsyncIterator[str]:
        task = asyncio.create_task(work())
        try:
            while True:
                item = await queue.get()
                if item is DONE:
                    break
                yield item
        finally:
            # Client went away: stop spending model quota on an unread report.
            if not task.done():
                task.cancel()

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
