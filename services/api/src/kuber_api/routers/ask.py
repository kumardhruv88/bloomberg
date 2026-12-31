"""POST /v1/ask — Ask KUBER: answers from KUBER's own data, every figure cited (docs/07)."""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from kuber_api.ai.gateway import get_gateway, model_names
from kuber_api.ai.guardrails import check_input, check_output
from kuber_api.ai.tracing import Trace, TraceStore, get_trace_store, span, start_trace
from kuber_api.ask.agent import Agent
from kuber_api.ask.llm import NOT_CONFIGURED, Llm, LlmUnavailable
from kuber_api.ask.tools import InternalApi
from kuber_api.schemas import Meta
from kuber_api.settings import get_settings

router = APIRouter(tags=["ask"])


class AskTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class AskContext(BaseModel):
    security: str | None = Field(default=None, max_length=40)
    function: str | None = Field(default=None, max_length=10)
    page: str | None = Field(default=None, max_length=80)


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    history: list[AskTurn] = Field(default_factory=list, max_length=12)
    context: AskContext | None = None


class CitationOut(BaseModel):
    id: str
    tool: str
    label: str
    source: str | None
    as_of: str | None
    command: str | None
    url: str | None = None


class ActionOut(BaseModel):
    command: str
    label: str


class AskAnswer(BaseModel):
    answer: str
    citations: list[CitationOut]
    actions: list[ActionOut]
    unsupported: list[str]
    notes: list[str]
    provider: str
    model: str
    tool_calls: int
    # How the answer was made: steps, timings, models and tokens (no question or answer text).
    trace: dict[str, Any] | None = None


class AskEnvelope(BaseModel):
    data: AskAnswer
    meta: Meta


# Longest pause for a free quota to refill before giving up on a question.
MAX_WAIT_S = 50.0


class RateLimiter:
    """Sliding one-minute window per client, to protect the free provider quotas."""

    def __init__(self, per_minute: int) -> None:
        self.per_minute = per_minute
        self._hits: defaultdict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, now: float | None = None) -> bool:
        t = time.monotonic() if now is None else now
        hits = self._hits[key]
        while hits and t - hits[0] >= 60:
            hits.popleft()
        if len(hits) >= self.per_minute:
            return False
        hits.append(t)
        return True


def get_llms(request: Request) -> list[Llm]:
    """Lead models in fallback order, through the gateway (breakers, budgets, accounting)."""
    settings = get_settings()
    gateway = get_gateway(request.app, settings)
    lead = model_names(settings.advisor_lead_models)
    return [gateway.pinned(route) for route in gateway.ranked(prefer=lead)]


def get_traces(request: Request) -> TraceStore:
    return get_trace_store(request.app)


def get_limiter(request: Request) -> RateLimiter:
    limiter = getattr(request.app.state, "ask_limiter", None)
    if limiter is None:
        limiter = RateLimiter(get_settings().ask_requests_per_minute)
        request.app.state.ask_limiter = limiter
    return limiter


@router.post("/ask", response_model=AskEnvelope)
async def ask(
    body: AskRequest,
    request: Request,
    llms: Annotated[list[Llm], Depends(get_llms)],
    limiter: Annotated[RateLimiter, Depends(get_limiter)],
    traces: Annotated[TraceStore, Depends(get_traces)],
) -> AskEnvelope:
    client = request.client.host if request.client else "unknown"
    if not limiter.allow(client):
        raise HTTPException(429, "Too many questions in a minute. Wait a moment and ask again.")

    with span("guardrail", "input") as check:
        verdict = check_input(body.question)
        check.set(allowed=verdict.allowed, redacted=verdict.text != body.question)
    # The trace keeps the redacted question only.
    with start_trace(traces, "ask", verdict.text, tags=["ask"]) as trace:
        trace.spans.append(check)
        if not verdict.allowed:
            # Refused before any model sees it: costs no tokens, answers instantly.
            trace.status = "refused"
            trace.output = verdict.message
            return _guardrail_reply(verdict.message or "", trace)
        if not llms and not get_gateway(request.app, get_settings()).models:
            raise HTTPException(503, NOT_CONFIGURED)
        return await _answer(body, request, llms, verdict, trace)


async def _answer(
    body: AskRequest, request: Request, llms: list[Llm], verdict: Any, trace: Trace
) -> AskEnvelope:
    history = [t.model_dump() for t in body.history]
    context = body.context.model_dump() if body.context else None
    failures: list[str] = []
    outcome = None
    transport = httpx.ASGITransport(app=request.app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://kuber.internal", timeout=30.0
    ) as internal:
        # Each provider answers the whole question on its own; see kuber_api.ask.llm.
        for attempt in (1, 2):
            for llm in llms:
                try:
                    with span("agent", "ask agent", model=getattr(llm, "model", None)):
                        outcome = await Agent(llm, InternalApi(internal)).ask(
                            verdict.text, history, context
                        )
                    break
                except LlmUnavailable as exc:
                    failures.append(str(exc))
            # Free quotas refill within the minute, so one short wait usually gets an answer.
            wait = get_gateway(request.app, get_settings()).ready_in()
            if outcome or attempt == 2 or wait is None or wait > MAX_WAIT_S:
                break
            await asyncio.sleep(wait + 1)
            llms = get_llms(request)
    if outcome is None:
        trace.status = "error"
        raise HTTPException(
            502,
            "The AI providers did not answer (" + "; ".join(failures) + "). Try again shortly.",
        )

    with span("guardrail", "output") as check:
        checked = check_output(outcome.answer)
        check.set(changed=checked.text != outcome.answer)
    trace.output = checked.text
    notes = list(outcome.notes)
    if verdict.note:
        notes.insert(0, verdict.note)
    return AskEnvelope(
        data=AskAnswer(
            answer=checked.text,
            citations=[CitationOut(**c.__dict__) for c in outcome.citations],
            actions=[ActionOut(**a) for a in outcome.actions],
            unsupported=outcome.unsupported,
            notes=notes,
            provider=outcome.provider,
            model=outcome.model,
            tool_calls=outcome.tool_calls,
            trace=trace.snapshot(),
        ),
        meta=Meta(
            source=f"Ask KUBER via {outcome.provider} ({outcome.model})",
            as_of=datetime.now(UTC),
            note="AI-generated from KUBER data. Check the cited sources. Not investment advice.",
        ),
    )


def _guardrail_reply(message: str, trace: Trace | None = None) -> AskEnvelope:
    return AskEnvelope(
        data=AskAnswer(
            answer=message,
            citations=[],
            actions=[],
            unsupported=[],
            notes=[],
            provider="KUBER guardrails",
            model="rules",
            tool_calls=0,
            trace=trace.snapshot() if trace else None,
        ),
        meta=Meta(source="KUBER guardrails", as_of=datetime.now(UTC), note=None),
    )
