"""LLM gateway: one door for every model call KUBER makes.

What it does, in the order a call meets it:

1. **Routing.** A pool of free models (several Groq models, each with its own quota, then Gemini
   and Cloudflare Workers AI).
   Callers either ask the gateway to pick (``complete``) or pin one model for a tool loop
   (``pinned``), because tool-call history from one provider is not valid on another.
2. **Circuit breaker.** A model that fails three times in a row is skipped for 30 seconds; a 429
   opens its breaker for as long as the provider asked us to wait.
3. **Token budget.** Each model has a tokens-per-minute budget that mirrors the free-tier limit.
   A call that would overrun it ranks the model below ones with room, so load spreads across
   quotas instead of tripping 429s.
4. **Concurrency.** A semaphore per model caps parallel calls, so a team of agents cannot burst
   one quota.
5. **Fallback.** ``complete`` and ``run`` move to the next model when one fails.
6. **Response cache.** Tool-free calls with identical input are served from memory for a few
   minutes (a semantic-free, exact-match cache; the provider's own prefix cache is the other
   layer, see docs/24).
7. **Accounting.** Calls, failures, prompt/completion/cached tokens and latency per model, served
   by ``GET /v1/ai/status``; each call is also a "generation" span in the request's trace
   (``kuber_api.ai.tracing``).
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
from collections import OrderedDict, deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, TypeVar

import httpx

from kuber_api.ai.tracing import span
from kuber_api.ask.llm import LlmUnavailable, Provider, ProviderClient, Reply, parse_model_list
from kuber_api.settings import Settings

log = logging.getLogger(__name__)

T = TypeVar("T")

FAILURES_TO_OPEN = 3
OPEN_FOR_S = 30.0
MAX_OPEN_FOR_S = 120.0
# A spent daily quota says so ("try again in 13m"); believe it, up to this long.
MAX_STATED_WAIT_S = 900.0
CONCURRENCY_PER_MODEL = 2
CACHE_TTL_S = 600.0
CACHE_MAX_ENTRIES = 256

# Free-tier tokens per minute, by model-name prefix (first match wins). Kept a little under the
# published limits so our estimate's error does not tip a call into a 429.
TPM_BUDGETS: tuple[tuple[str, int], ...] = (
    ("openai/gpt-oss-120b", 7500),
    ("openai/gpt-oss-20b", 7500),
    ("qwen/", 5500),
    ("gemini", 200_000),
    # Cloudflare limits neurons per day, not tokens per minute; this only spreads bursts.
    ("@cf/", 30_000),
)
DEFAULT_TPM = 6000


def tpm_for(model: str) -> int:
    for prefix, budget in TPM_BUDGETS:
        if model.lower().startswith(prefix):
            return budget
    return DEFAULT_TPM


def estimate_tokens(messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None) -> int:
    """About four characters a token for English and JSON; close enough to budget with."""
    chars = len(json.dumps(messages, default=str))
    if tools:
        chars += len(json.dumps(tools))
    return chars // 4 + 1


@dataclass
class Breaker:
    """Closed -> open after repeated failures -> half-open once the timer passes."""

    failures: int = 0
    open_until: float = 0.0

    def is_open(self, now: float) -> bool:
        return now < self.open_until

    def success(self) -> None:
        self.failures = 0
        self.open_until = 0.0

    def failure(self, now: float, status: int | None, wait: float | None = None) -> None:
        self.failures += 1
        if status == 429:
            self.open_until = now + min(wait or OPEN_FOR_S, MAX_STATED_WAIT_S)
        elif status in (401, 403, 404):
            # Bad key or retired model: no point asking again soon.
            self.open_until = now + MAX_OPEN_FOR_S
        elif self.failures >= FAILURES_TO_OPEN:
            self.open_until = now + OPEN_FOR_S

    def state(self, now: float) -> str:
        if self.is_open(now):
            return "open"
        return "half-open" if self.failures >= FAILURES_TO_OPEN else "closed"


@dataclass
class TokenBudget:
    """Sliding one-minute window of tokens spent."""

    per_minute: int
    spent: deque[tuple[float, int]] = field(default_factory=deque)

    def used(self, now: float) -> int:
        while self.spent and now - self.spent[0][0] >= 60:
            self.spent.popleft()
        return sum(n for _, n in self.spent)

    def fits(self, tokens: int, now: float) -> bool:
        return self.used(now) + tokens <= self.per_minute

    def spend(self, tokens: int, now: float) -> None:
        self.spent.append((now, tokens))


@dataclass
class Usage:
    calls: int = 0
    failures: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cached_tokens: int = 0
    latency_ms: float = 0.0
    last_error: str | None = None

    def record(self, usage: dict[str, Any], latency_ms: float) -> int:
        """Add one reply's usage; returns the tokens it spent."""
        counts = token_counts(usage)
        prompt = counts["prompt_tokens"]
        completion = counts["completion_tokens"]
        cached = counts["cached_tokens"]
        self.calls += 1
        self.prompt_tokens += prompt
        self.completion_tokens += completion
        self.cached_tokens += cached
        self.latency_ms += latency_ms
        return prompt + completion


def token_counts(usage: dict[str, Any]) -> dict[str, int]:
    """Prompt, completion and cached tokens from a provider's usage block."""
    details = usage.get("prompt_tokens_details")
    return {
        "prompt_tokens": _int(usage.get("prompt_tokens")),
        "completion_tokens": _int(usage.get("completion_tokens")),
        "cached_tokens": _int(details.get("cached_tokens")) if isinstance(details, dict) else 0,
    }


def _int(value: Any) -> int:
    return value if isinstance(value, int) and value >= 0 else 0


@dataclass
class Route:
    """One model in the pool with its guards and counters."""

    client: ProviderClient
    budget: TokenBudget
    breaker: Breaker = field(default_factory=Breaker)
    usage: Usage = field(default_factory=Usage)
    gate: asyncio.Semaphore = field(
        default_factory=lambda: asyncio.Semaphore(CONCURRENCY_PER_MODEL)
    )
    in_flight: int = 0

    @property
    def model(self) -> str:
        return self.client.model

    @property
    def provider(self) -> str:
        return self.client.name


class ResponseCache:
    """Exact-match LRU cache of tool-free replies, with a TTL."""

    def __init__(self, ttl: float = CACHE_TTL_S, size: int = CACHE_MAX_ENTRIES) -> None:
        self._ttl = ttl
        self._size = size
        self._items: OrderedDict[str, tuple[float, Reply]] = OrderedDict()
        self.hits = 0
        self.misses = 0

    @staticmethod
    def key(messages: list[dict[str, Any]], json_mode: bool, max_tokens: int) -> str:
        raw = json.dumps([messages, json_mode, max_tokens], sort_keys=True, default=str)
        return hashlib.sha256(raw.encode()).hexdigest()

    def get(self, key: str, now: float) -> Reply | None:
        item = self._items.get(key)
        if item is None or now - item[0] > self._ttl:
            self._items.pop(key, None)
            self.misses += 1
            return None
        self._items.move_to_end(key)
        self.hits += 1
        return item[1]

    def put(self, key: str, reply: Reply, now: float) -> None:
        self._items[key] = (now, reply)
        self._items.move_to_end(key)
        while len(self._items) > self._size:
            self._items.popitem(last=False)


class Gateway:
    def __init__(
        self,
        clients: list[ProviderClient],
        *,
        clock: Callable[[], float] = time.monotonic,
        cache: ResponseCache | None = None,
    ) -> None:
        self._routes = [Route(c, TokenBudget(tpm_for(c.model))) for c in clients]
        self._clock = clock
        self.cache = cache or ResponseCache()

    @classmethod
    def from_settings(cls, http: httpx.AsyncClient, settings: Settings) -> Gateway:
        seen: set[tuple[str, str]] = set()
        providers: list[Provider] = []
        for p in parse_model_list(
            f"{settings.advisor_lead_models},{settings.advisor_models}", settings
        ):
            if (p.name, p.model) not in seen:
                seen.add((p.name, p.model))
                providers.append(p)
        return cls([ProviderClient(http, p) for p in providers])

    @property
    def models(self) -> list[str]:
        return [r.model for r in self._routes]

    def ranked(self, tokens: int = 0, prefer: list[str] | None = None) -> list[Route]:
        """Usable models, best first: room in the budget, preferred order, then load."""
        now = self._clock()
        order = {m: i for i, m in enumerate(prefer or [])}
        # Preferred models go first; the rest of the pool stays behind them as fallbacks.
        usable = [r for r in self._routes if not r.breaker.is_open(now)]
        return sorted(
            usable,
            key=lambda r: (
                not r.budget.fits(tokens, now),
                order.get(r.model, len(order)) if prefer else 0,
                r.in_flight,
                self._routes.index(r),
            ),
        )

    def ready_in(self) -> float | None:
        """Seconds until some model can be tried again; 0 when one can now, None with no models."""
        now = self._clock()
        return min((max(0.0, r.breaker.open_until - now) for r in self._routes), default=None)

    def pinned(self, route: Route, max_tokens: int = 1500, json_mode: bool = False) -> GatewayLlm:
        return GatewayLlm(self, route, max_tokens, json_mode)

    async def call(
        self,
        route: Route,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        *,
        max_tokens: int,
        json_mode: bool,
    ) -> Reply:
        """One guarded call to one model."""
        now = self._clock()
        if route.breaker.is_open(now):
            raise LlmUnavailable(f"{route.provider} {route.model}: circuit open", configured=True)
        estimate = estimate_tokens(messages, tools) + max_tokens
        with span(
            "generation",
            route.model,
            model=route.model,
            provider=route.provider,
            tools=len(tools or []),
            messages=len(messages),
        ) as s:
            async with route.gate:
                route.in_flight += 1
                started = time.perf_counter()
                try:
                    reply = await route.client.complete(
                        messages, tools, max_tokens=max_tokens, json_mode=json_mode
                    )
                except LlmUnavailable as exc:
                    route.usage.failures += 1
                    route.usage.last_error = str(exc)
                    route.breaker.failure(self._clock(), exc.status, exc.wait)
                    # A failed call still counted against the provider's window.
                    route.budget.spend(estimate // 2, self._clock())
                    s.set(http_status=exc.status)
                    raise
                finally:
                    route.in_flight -= 1
            s.set(**token_counts(reply.usage), tool_calls=len(reply.tool_calls))
        spent = route.usage.record(reply.usage, (time.perf_counter() - started) * 1000)
        route.budget.spend(spent or estimate, self._clock())
        route.breaker.success()
        return reply

    async def complete(
        self,
        messages: list[dict[str, Any]],
        *,
        max_tokens: int = 800,
        json_mode: bool = False,
        prefer: list[str] | None = None,
        use_cache: bool = True,
        patience: float = 0.0,
    ) -> Reply:
        """A tool-free call: cached, then tried on each usable model in turn.

        ``patience`` is how many seconds to wait for a model to come free when all are resting.
        Free quotas refill every minute, so a short wait usually beats a failed answer.
        """
        key = ResponseCache.key(messages, json_mode, max_tokens)
        if use_cache:
            hit = self.cache.get(key, self._clock())
            if hit is not None:
                with span("cache", "response cache hit", model=hit.model):
                    return hit
        reply = await self.run(
            lambda llm: llm.complete(messages, None),
            tokens=estimate_tokens(messages, None) + max_tokens,
            prefer=prefer,
            max_tokens=max_tokens,
            json_mode=json_mode,
            patience=patience,
        )
        if use_cache and reply.content:
            self.cache.put(key, reply, self._clock())
        return reply

    async def run(
        self,
        job: Callable[[GatewayLlm], Awaitable[T]],
        *,
        tokens: int = 2000,
        prefer: list[str] | None = None,
        max_tokens: int = 1500,
        json_mode: bool = False,
        skip: int = 0,
        patience: float = 0.0,
    ) -> T:
        """Run a whole job (often a tool loop) on one model; on failure rerun it on the next.

        ``skip`` rotates the starting model so parallel agents begin on different quotas.
        ``patience`` is how many seconds in all to spend waiting for a model to come free. Only
        waiting counts, so a long job does not use it up.
        """
        while True:
            try:
                return await self._try_each(job, tokens, prefer, max_tokens, json_mode, skip)
            except LlmUnavailable:
                ready = self.ready_in()
                # At least two seconds, so a provider that fails instantly is not hammered.
                wait = max(2.0, ready or 0.0)
                if ready is None or wait > patience:
                    raise
                patience -= wait
                await asyncio.sleep(wait)

    async def _try_each(
        self,
        job: Callable[[GatewayLlm], Awaitable[T]],
        tokens: int,
        prefer: list[str] | None,
        max_tokens: int,
        json_mode: bool,
        skip: int,
    ) -> T:
        routes = self.ranked(tokens, prefer)
        if not routes:
            raise LlmUnavailable("Every model is resting after errors. Try again shortly.", True)
        if skip and len(routes) > 1:
            k = skip % len(routes)
            routes = routes[k:] + routes[:k]
        failures: list[str] = []
        for route in routes:
            try:
                return await job(self.pinned(route, max_tokens, json_mode))
            except LlmUnavailable as exc:
                failures.append(str(exc))
                log.info("Gateway falling back from %s: %s", route.model, exc)
        raise LlmUnavailable("; ".join(failures), configured=True)

    def status(self) -> dict[str, Any]:
        now = self._clock()
        models = []
        for r in self._routes:
            u = r.usage
            models.append(
                {
                    "provider": r.provider,
                    "model": r.model,
                    "breaker": r.breaker.state(now),
                    "tokens_last_minute": r.budget.used(now),
                    "tokens_per_minute": r.budget.per_minute,
                    "in_flight": r.in_flight,
                    "calls": u.calls,
                    "failures": u.failures,
                    "prompt_tokens": u.prompt_tokens,
                    "completion_tokens": u.completion_tokens,
                    "cached_tokens": u.cached_tokens,
                    "avg_latency_ms": round(u.latency_ms / u.calls) if u.calls else None,
                    "last_error": u.last_error,
                }
            )
        return {"models": models, "cache": {"hits": self.cache.hits, "misses": self.cache.misses}}


class GatewayLlm:
    """One pool model behind the ``Llm`` protocol, so agent loops run through the gateway."""

    def __init__(self, gateway: Gateway, route: Route, max_tokens: int, json_mode: bool) -> None:
        self._gw = gateway
        self._route = route
        self._max_tokens = max_tokens
        self._json_mode = json_mode
        self.name = route.provider

    @property
    def model(self) -> str:
        return self._route.model

    async def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None
    ) -> Reply:
        return await self._gw.call(
            self._route,
            messages,
            tools,
            max_tokens=self._max_tokens,
            # JSON mode and tools do not mix on every provider; tools win.
            json_mode=self._json_mode and not tools,
        )


def model_names(spec: str) -> list[str]:
    """'groq:openai/gpt-oss-120b,gemini:gemini-flash-latest' -> the model ids."""
    return [item.partition(":")[2].strip() for item in spec.split(",") if ":" in item]


def get_gateway(app: Any, settings: Settings) -> Gateway:
    """The app-wide gateway, built on first use (breakers and budgets must be shared)."""
    gw = getattr(app.state, "ai_gateway", None)
    if gw is None:
        gw = Gateway.from_settings(app.state.http, settings)
        app.state.ai_gateway = gw
    return gw
