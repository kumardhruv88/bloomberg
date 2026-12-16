"""The AI layer's own observability.

* ``GET /v1/ai/status``: the LLM gateway's models, circuit breakers, token use and cache hits.
* ``GET /v1/ai/traces``: recent request traces (steps, timings, models, tokens), newest first.
* ``GET /v1/ai/traces/{id}``: one trace.

Traces never show the question or answer unless the request carries
``Authorization: Bearer <KUBER_ADMIN_TOKEN>``: they are other people's questions.
"""

from __future__ import annotations

import hmac
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Header, HTTPException, Query, Request

from kuber_api.ai.gateway import get_gateway
from kuber_api.ai.tracing import get_trace_store
from kuber_api.settings import get_settings

router = APIRouter(prefix="/ai", tags=["ai"])


def is_admin(authorization: str | None) -> bool:
    token = get_settings().admin_token
    if not token or not authorization:
        return False
    scheme, _, value = authorization.partition(" ")
    return scheme.lower() == "bearer" and hmac.compare_digest(value.strip(), token)


@router.get("/status")
async def ai_status(request: Request) -> dict[str, Any]:
    gateway = get_gateway(request.app, get_settings())
    store = get_trace_store(request.app)
    data = gateway.status()
    data["tracing"] = {
        "finished": store.finished,
        "langfuse": store.exporter is not None,
        "langfuse_sent": store.exporter.sent if store.exporter else 0,
        "langfuse_failed": store.exporter.failed if store.exporter else 0,
    }
    return {
        "data": data,
        "meta": {
            "source": "KUBER LLM gateway (in-process counters since the last restart)",
            "as_of": datetime.now(UTC).isoformat(),
        },
    }


@router.get("/traces")
async def ai_traces(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    authorization: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    store = get_trace_store(request.app)
    content = is_admin(authorization)
    return {
        "data": [t.summary(content=content) for t in store.recent(limit)],
        "meta": {
            "source": "KUBER AI traces (in memory, last 50 since the last restart)",
            "as_of": datetime.now(UTC).isoformat(),
            "note": None if content else "Questions and answers are hidden.",
        },
    }


@router.get("/traces/{trace_id}")
async def ai_trace(
    trace_id: str,
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    trace = get_trace_store(request.app).get(trace_id)
    if trace is None:
        raise HTTPException(404, "No such trace (only the last 50 are kept).")
    return {
        "data": trace.summary(content=is_admin(authorization)),
        "meta": {"source": "KUBER AI traces", "as_of": datetime.now(UTC).isoformat()},
    }
