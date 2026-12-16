"""Request tracing for the AI layer: what ran, in what order, how long it took and what it cost.

A *trace* is one user request (an Ask question, an advisor run). Inside it, *spans* record each
step: guardrail checks, every model call (a "generation", with model and token counts), every
tool call, the figure verifier. The current trace travels in a ``ContextVar``, so the gateway and
the agents record spans without passing a trace object around, and ``asyncio.gather`` children
(parallel tools, parallel specialists) land in the same trace.

Finished traces go to two places:

* an in-memory ring buffer behind ``GET /v1/ai/traces`` (content-free summaries for anyone; the
  question and answer only with the admin token), and
* Langfuse, when ``LANGFUSE_PUBLIC_KEY`` and ``LANGFUSE_SECRET_KEY`` are set (free cloud tier or
  self-hosted), through its public batch-ingestion API. Export is fire-and-forget: a Langfuse
  outage never slows or fails a user request.

What is stored is already redacted: traces take the guardrail-cleaned question, never the raw one.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

import httpx

log = logging.getLogger(__name__)

SpanKind = Literal["guardrail", "generation", "tool", "verify", "agent", "cache", "step"]

MAX_SPANS = 200
MAX_TEXT = 2000
MAX_ATTR_TEXT = 300
STORE_SIZE = 50


def _clip(value: Any, limit: int = MAX_ATTR_TEXT) -> Any:
    if isinstance(value, str) and len(value) > limit:
        return value[: limit - 1] + "…"
    return value


@dataclass
class Span:
    id: str
    kind: SpanKind
    name: str
    start: float  # seconds since the trace started
    duration_ms: float = 0.0
    status: Literal["ok", "error"] = "ok"
    error: str | None = None
    attrs: dict[str, Any] = field(default_factory=dict)

    def set(self, **attrs: Any) -> None:
        for key, value in attrs.items():
            if value is not None:
                self.attrs[key] = _clip(value)

    def summary(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "name": self.name,
            "start_ms": round(self.start * 1000, 1),
            "duration_ms": round(self.duration_ms, 1),
            "status": self.status,
            "error": self.error,
            "attrs": self.attrs,
        }


@dataclass
class Trace:
    name: str
    input: str
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    started_at: datetime = field(default_factory=lambda: datetime.now(UTC))
    output: str | None = None
    status: Literal["running", "ok", "error", "refused"] = "running"
    tags: list[str] = field(default_factory=list)
    spans: list[Span] = field(default_factory=list)
    duration_ms: float = 0.0
    dropped_spans: int = 0
    _t0: float = field(default_factory=time.perf_counter, repr=False)

    def elapsed(self) -> float:
        return time.perf_counter() - self._t0

    def totals(self) -> dict[str, Any]:
        gens = [s for s in self.spans if s.kind == "generation"]
        return {
            "model_calls": len(gens),
            "failed_model_calls": sum(1 for s in gens if s.status == "error"),
            "tool_calls": sum(1 for s in self.spans if s.kind == "tool"),
            "prompt_tokens": sum(int(s.attrs.get("prompt_tokens", 0)) for s in gens),
            "completion_tokens": sum(int(s.attrs.get("completion_tokens", 0)) for s in gens),
            "cached_tokens": sum(int(s.attrs.get("cached_tokens", 0)) for s in gens),
            "models": sorted({str(s.attrs["model"]) for s in gens if s.attrs.get("model")}),
        }

    def summary(self, *, content: bool) -> dict[str, Any]:
        out: dict[str, Any] = {
            "id": self.id,
            "name": self.name,
            "status": self.status,
            "started_at": self.started_at.isoformat(),
            "duration_ms": round(self.duration_ms, 1),
            "tags": self.tags,
            "totals": self.totals(),
            "spans": [s.summary() for s in self.spans],
            "dropped_spans": self.dropped_spans,
        }
        if content:
            out["input"] = self.input
            out["output"] = self.output
        return out

    def snapshot(self) -> dict[str, Any]:
        """The content-free summary of a trace that is about to finish successfully, for the
        response that is still being built inside it."""
        out = self.summary(content=False)
        out["duration_ms"] = round(self.elapsed() * 1000, 1)
        if self.status == "running":
            out["status"] = "ok"
        return out


_current: ContextVar[Trace | None] = ContextVar("kuber_trace", default=None)


def current() -> Trace | None:
    return _current.get()


@contextmanager
def span(kind: SpanKind, name: str, **attrs: Any) -> Iterator[Span]:
    """Time one step of the current trace. Without a trace it still yields a span, unrecorded."""
    trace = _current.get()
    s = Span(
        id=uuid.uuid4().hex[:16],
        kind=kind,
        name=name,
        start=trace.elapsed() if trace else 0.0,
    )
    s.set(**attrs)
    t0 = time.perf_counter()
    try:
        yield s
    except BaseException as exc:
        s.status = "error"
        s.error = _clip(str(exc) or type(exc).__name__)
        raise
    finally:
        s.duration_ms = (time.perf_counter() - t0) * 1000
        if trace is not None:
            if len(trace.spans) < MAX_SPANS:
                trace.spans.append(s)
            else:
                trace.dropped_spans += 1


class TraceStore:
    """The last few finished traces, newest first, plus the optional Langfuse exporter."""

    def __init__(self, size: int = STORE_SIZE, exporter: LangfuseExporter | None = None) -> None:
        self._items: deque[Trace] = deque(maxlen=size)
        self.exporter = exporter
        self.finished = 0

    def add(self, trace: Trace) -> None:
        self._items.appendleft(trace)
        self.finished += 1
        if self.exporter is not None:
            self.exporter.submit(trace)

    def recent(self, limit: int = 20) -> list[Trace]:
        return list(self._items)[:limit]

    def get(self, trace_id: str) -> Trace | None:
        return next((t for t in self._items if t.id == trace_id), None)


@contextmanager
def start_trace(
    store: TraceStore | None, name: str, input_text: str, tags: list[str] | None = None
) -> Iterator[Trace]:
    """Open a trace for one request; it is finished and stored when the block exits."""
    trace = Trace(name=name, input=_clip(input_text, MAX_TEXT), tags=list(tags or []))
    token = _current.set(trace)
    try:
        yield trace
        if trace.status == "running":
            trace.status = "ok"
    except BaseException:
        trace.status = "error"
        raise
    finally:
        _current.reset(token)
        trace.duration_ms = trace.elapsed() * 1000
        if trace.output is not None:
            trace.output = _clip(trace.output, MAX_TEXT)
        if store is not None:
            store.add(trace)


# --- Langfuse ------------------------------------------------------------------------------------


def _iso(base: datetime, offset_s: float) -> str:
    return datetime.fromtimestamp(base.timestamp() + offset_s, UTC).isoformat()


def langfuse_batch(trace: Trace) -> list[dict[str, Any]]:
    """One trace as Langfuse ingestion events (trace-create, then a span or generation per step)."""
    now = datetime.now(UTC).isoformat()
    events: list[dict[str, Any]] = [
        {
            "id": uuid.uuid4().hex,
            "timestamp": now,
            "type": "trace-create",
            "body": {
                "id": trace.id,
                "name": trace.name,
                "timestamp": trace.started_at.isoformat(),
                "input": trace.input,
                "output": trace.output,
                "tags": trace.tags,
                "metadata": {"status": trace.status, **trace.totals()},
            },
        }
    ]
    for s in trace.spans:
        body: dict[str, Any] = {
            "id": s.id,
            "traceId": trace.id,
            "name": f"{s.kind}:{s.name}",
            "startTime": _iso(trace.started_at, s.start),
            "endTime": _iso(trace.started_at, s.start + s.duration_ms / 1000),
            "metadata": s.attrs,
            "level": "ERROR" if s.status == "error" else "DEFAULT",
        }
        if s.error:
            body["statusMessage"] = s.error
        if s.kind == "generation":
            prompt = int(s.attrs.get("prompt_tokens", 0))
            completion = int(s.attrs.get("completion_tokens", 0))
            body["model"] = s.attrs.get("model")
            body["usage"] = {
                "input": prompt,
                "output": completion,
                "total": prompt + completion,
                "unit": "TOKENS",
            }
            kind = "generation-create"
        else:
            kind = "span-create"
        events.append({"id": uuid.uuid4().hex, "timestamp": now, "type": kind, "body": body})
    return events


class LangfuseExporter:
    """Sends finished traces to Langfuse in the background. Never raises into a request."""

    def __init__(self, http: httpx.AsyncClient, host: str, public_key: str, secret_key: str):
        self._http = http
        self._url = host.rstrip("/") + "/api/public/ingestion"
        self._auth = httpx.BasicAuth(public_key, secret_key)
        self._tasks: set[asyncio.Task[None]] = set()
        self.sent = 0
        self.failed = 0

    def submit(self, trace: Trace) -> None:
        try:
            task = asyncio.get_running_loop().create_task(self._send(trace))
        except RuntimeError:  # no loop (sync tests): skip export
            return
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _send(self, trace: Trace) -> None:
        try:
            res = await self._http.post(
                self._url,
                json={"batch": langfuse_batch(trace)},
                auth=self._auth,
                timeout=10.0,
            )
            if res.status_code >= 400:
                self.failed += 1
                log.warning("Langfuse rejected trace %s: HTTP %s", trace.id, res.status_code)
            else:
                self.sent += 1
        except httpx.HTTPError as exc:
            self.failed += 1
            log.warning("Langfuse export failed: %s", exc)

    async def drain(self) -> None:
        """Wait for pending exports (tests and shutdown)."""
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)


def get_trace_store(app: Any) -> TraceStore:
    """The app-wide trace store, built on first use; exports to Langfuse when keys are set."""
    store = getattr(app.state, "trace_store", None)
    if store is None:
        from kuber_api.settings import get_settings

        settings = get_settings()
        exporter = None
        if settings.langfuse_public_key and settings.langfuse_secret_key:
            exporter = LangfuseExporter(
                app.state.http,
                settings.langfuse_host,
                settings.langfuse_public_key,
                settings.langfuse_secret_key,
            )
        store = TraceStore(exporter=exporter)
        app.state.trace_store = store
    return store
