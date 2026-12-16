"""GET /v1/ai/status: the LLM gateway's models, circuit breakers, token use and cache hits."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request

from kuber_api.ai.gateway import get_gateway
from kuber_api.settings import get_settings

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status")
async def ai_status(request: Request) -> dict[str, Any]:
    gateway = get_gateway(request.app, get_settings())
    return {
        "data": gateway.status(),
        "meta": {
            "source": "KUBER LLM gateway (in-process counters since the last restart)",
            "as_of": datetime.now(UTC).isoformat(),
        },
    }
