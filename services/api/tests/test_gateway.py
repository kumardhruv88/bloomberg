from __future__ import annotations

from typing import Any

import pytest
from kuber_api.ai.gateway import (
    FAILURES_TO_OPEN,
    Breaker,
    Gateway,
    TokenBudget,
    estimate_tokens,
    tpm_for,
)
from kuber_api.ask.llm import LlmUnavailable, Reply


class FakeClient:
    def __init__(self, model: str, fail: int | None = None, name: str = "Groq") -> None:
        self.name = name
        self.model = model
        self.fail = fail
        self.calls = 0

    async def complete(self, messages: Any, tools: Any, **_: Any) -> Reply:
        self.calls += 1
        if self.fail is not None:
            raise LlmUnavailable(f"{self.model}: HTTP {self.fail}", True, status=self.fail)
        usage = {
            "prompt_tokens": 100,
            "completion_tokens": 20,
            "prompt_tokens_details": {"cached_tokens": 64},
        }
        return Reply({"content": f"from {self.model}"}, self.name, self.model, usage)


class Clock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


MSG = [{"role": "user", "content": "hi"}]


def gw(*clients: FakeClient, clock: Clock | None = None) -> Gateway:
    return Gateway(list(clients), clock=clock or Clock())  # type: ignore[arg-type]


async def test_falls_back_to_the_next_model() -> None:
    a, b = FakeClient("openai/gpt-oss-20b", fail=500), FakeClient("qwen/qwen3")
    reply = await gw(a, b).complete(MSG, use_cache=False)
    assert reply.model == "qwen/qwen3"
    assert a.calls == 1


async def test_rate_limit_opens_the_breaker_and_skips_the_model() -> None:
    clock = Clock()
    a, b = FakeClient("openai/gpt-oss-20b", fail=429), FakeClient("qwen/qwen3")
    g = gw(a, b, clock=clock)
    await g.complete(MSG, use_cache=False)
    await g.complete(MSG, use_cache=False)
    assert a.calls == 1  # second call never reached the rate-limited model
    assert g.status()["models"][0]["breaker"] == "open"
    clock.t += 200
    assert g.status()["models"][0]["breaker"] == "closed"


async def test_every_model_down_raises() -> None:
    with pytest.raises(LlmUnavailable):
        await gw(FakeClient("m1", fail=500), FakeClient("m2", fail=500)).complete(
            MSG, use_cache=False
        )


async def test_cache_serves_identical_tool_free_calls() -> None:
    a = FakeClient("m1")
    g = gw(a)
    first = await g.complete(MSG)
    second = await g.complete(MSG)
    assert first is second and a.calls == 1
    assert g.status()["cache"] == {"hits": 1, "misses": 1}


async def test_usage_is_accounted() -> None:
    g = gw(FakeClient("m1"))
    await g.complete(MSG, use_cache=False)
    m = g.status()["models"][0]
    assert (m["calls"], m["prompt_tokens"], m["completion_tokens"], m["cached_tokens"]) == (
        1,
        100,
        20,
        64,
    )
    assert m["tokens_last_minute"] == 120


async def test_run_pins_one_model_and_rotates_start() -> None:
    a, b = FakeClient("m1"), FakeClient("m2")
    g = gw(a, b)
    seen = await g.run(lambda llm: _model_of(llm), skip=1)
    assert seen == "m2"


async def _model_of(llm: Any) -> str:
    reply = await llm.complete(MSG, None)
    return str(reply.model)


def test_model_over_budget_ranks_last() -> None:
    clock = Clock()
    a, b = FakeClient("openai/gpt-oss-20b"), FakeClient("qwen/qwen3")
    g = gw(a, b, clock=clock)
    g._routes[0].budget.spend(7400, clock())
    assert [r.model for r in g.ranked(tokens=500)] == ["qwen/qwen3", "openai/gpt-oss-20b"]


def test_breaker_opens_after_repeated_failures() -> None:
    br = Breaker()
    for _ in range(FAILURES_TO_OPEN - 1):
        br.failure(0, 500)
    assert not br.is_open(0)
    br.failure(0, 500)
    assert br.is_open(1) and not br.is_open(31)
    br.success()
    assert br.state(31) == "closed"


def test_budget_window_slides() -> None:
    b = TokenBudget(1000)
    b.spend(900, 0)
    assert not b.fits(200, 30)
    assert b.fits(200, 61)


def test_estimates() -> None:
    assert tpm_for("openai/gpt-oss-120b") == 7500
    assert tpm_for("gemini-flash-latest") > 100_000
    assert estimate_tokens([{"role": "user", "content": "x" * 400}], None) > 100


def test_status_endpoint_lists_models() -> None:
    from fastapi.testclient import TestClient
    from kuber_api.main import create_app

    with TestClient(create_app()) as client:
        res = client.get("/v1/ai/status")
    assert res.status_code == 200
    body = res.json()["data"]
    assert set(body) == {"models", "cache", "tracing"}
    assert body["tracing"]["finished"] >= 0
    for m in body["models"]:
        assert m["breaker"] in ("closed", "open", "half-open")


def test_model_names() -> None:
    from kuber_api.ai.gateway import model_names

    assert model_names("groq:openai/gpt-oss-120b, gemini:gemini-flash-latest") == [
        "openai/gpt-oss-120b",
        "gemini-flash-latest",
    ]


def test_prefer_orders_but_keeps_fallbacks() -> None:
    a, b, c = FakeClient("m1"), FakeClient("m2"), FakeClient("m3")
    g = gw(a, b, c)
    assert [r.model for r in g.ranked(prefer=["m3"])] == ["m3", "m1", "m2"]
    assert [r.model for r in g.ranked(prefer=["nope"])] == ["m1", "m2", "m3"]


def test_cloudflare_joins_the_pool_only_with_both_values() -> None:
    from kuber_api.ask.llm import parse_model_list
    from kuber_api.settings import get_settings

    keys = {"groq_api_key": None, "gemini_api_key": None, "cloudflare_api_token": "tok"}
    spec = "groq:openai/gpt-oss-20b,cloudflare:@cf/zai-org/glm-4.7-flash"
    half = get_settings().model_copy(update={**keys, "cloudflare_account_id": None})
    assert parse_model_list(spec, half) == []
    unsafe = get_settings().model_copy(update={**keys, "cloudflare_account_id": "../x"})
    assert parse_model_list(spec, unsafe) == []
    full = get_settings().model_copy(update={**keys, "cloudflare_account_id": "abc123"})
    (p,) = parse_model_list(spec, full)
    assert p.base_url == "https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1"
    assert (p.name, p.model, p.reasoning_effort) == (
        "Cloudflare",
        "@cf/zai-org/glm-4.7-flash",
        None,
    )


async def test_patience_waits_for_a_quota_to_refill(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = Clock()
    a = FakeClient("openai/gpt-oss-20b", fail=429)
    g = gw(a, clock=clock)

    async def sleep(seconds: float) -> None:
        clock.t += seconds
        a.fail = None  # the minute has passed

    monkeypatch.setattr("kuber_api.ai.gateway.asyncio.sleep", sleep)
    with pytest.raises(LlmUnavailable):
        await g.complete(MSG, use_cache=False, patience=5)  # the wait asked for is longer
    a.fail = 429
    clock.t += 200
    reply = await g.complete(MSG, use_cache=False, patience=60)
    assert reply.model == "openai/gpt-oss-20b" and a.calls == 3


async def test_a_long_job_does_not_use_up_its_patience(monkeypatch: pytest.MonkeyPatch) -> None:
    clock = Clock()
    a = FakeClient("openai/gpt-oss-20b", fail=429)
    g = gw(a, clock=clock)

    async def sleep(seconds: float) -> None:
        clock.t += seconds
        a.fail = None

    async def job(llm: Any) -> str:
        clock.t += 100  # tools ran for longer than the patience allows for waiting
        return str((await llm.complete(MSG, None)).model)

    monkeypatch.setattr("kuber_api.ai.gateway.asyncio.sleep", sleep)
    assert await g.run(job, patience=60) == "openai/gpt-oss-20b"


def test_ready_in_reports_the_soonest_model() -> None:
    clock = Clock()
    pool = gw(FakeClient("a"), FakeClient("b"), clock=clock)
    assert pool.ready_in() == 0 and gw().ready_in() is None
    pool._routes[0].breaker.failure(clock(), 429, 40.0)
    assert pool.ready_in() == 0
    pool._routes[1].breaker.failure(clock(), 429, 12.0)
    assert pool.ready_in() == 12.0


def test_a_stated_wait_keeps_a_spent_model_out_of_the_pool() -> None:
    b = Breaker()
    b.failure(0.0, 429, 832.0)
    assert b.is_open(800.0) and not b.is_open(833.0)
    b.failure(0.0, 429, 90_000.0)
    assert not b.is_open(901.0)  # capped, in case the provider is wrong
