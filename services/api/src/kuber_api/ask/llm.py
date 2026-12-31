"""Chat-completion clients for OpenAI-compatible providers (Groq first, then Gemini).

A question runs start to finish on one provider: tool-call turns from one provider are not valid
history for another (Gemini, for one, requires its own signatures on function calls). Falling back
therefore means asking the next provider the whole question again, which the router does.
"""

from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx

from kuber_api.settings import Settings

log = logging.getLogger(__name__)

GROQ_BASE_URL = "https://api.groq.com/openai/v1"
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai"
CLOUDFLARE_BASE_URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1"

# A rate-limited provider that asks us to wait this long or less gets one retry.
MAX_RETRY_WAIT_S = 20.0
RETRY_IN_RE = re.compile(
    r"try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?", re.IGNORECASE
)


@dataclass(frozen=True)
class Provider:
    name: str
    base_url: str
    api_key: str
    model: str
    # Qwen on Groq rejects "low"; models without a reasoning knob take None.
    reasoning_effort: str | None = "low"


def reasoning_for(model: str) -> str | None:
    return None if any(name in model.lower() for name in ("qwen", "glm", "llama")) else "low"


@dataclass(frozen=True)
class Reply:
    """One assistant turn: text and/or tool calls, plus who produced it."""

    message: dict[str, Any]
    provider: str
    model: str
    # Provider token counts: prompt_tokens, completion_tokens, prompt_tokens_details.cached_tokens.
    usage: dict[str, Any] = field(default_factory=dict)

    @property
    def tool_calls(self) -> list[dict[str, Any]]:
        calls = self.message.get("tool_calls")
        return calls if isinstance(calls, list) else []

    @property
    def content(self) -> str:
        text = self.message.get("content")
        return text if isinstance(text, str) else ""


class LlmUnavailable(Exception):
    """No provider is configured, or a provider failed."""

    def __init__(
        self,
        message: str,
        configured: bool,
        status: int | None = None,
        wait: float | None = None,
    ) -> None:
        super().__init__(message)
        # Seconds the provider asked us to stay away, when it said.
        self.wait = wait
        self.configured = configured
        # HTTP status from the provider, when there was one (429 = rate limited).
        self.status = status


class Llm(Protocol):
    name: str

    async def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None
    ) -> Reply: ...


def providers_from(settings: Settings) -> list[Provider]:
    out: list[Provider] = []
    if settings.groq_api_key:
        out.append(Provider("Groq", GROQ_BASE_URL, settings.groq_api_key, settings.groq_model))
    if settings.gemini_api_key:
        out.append(
            Provider("Gemini", GEMINI_BASE_URL, settings.gemini_api_key, settings.gemini_model)
        )
    return out


def retry_after(res: httpx.Response) -> float | None:
    """Seconds a 429 asks us to wait, from the Retry-After header or the error text."""
    header = res.headers.get("retry-after")
    if header:
        try:
            return float(header)
        except ValueError:
            pass
    m = RETRY_IN_RE.search(res.text)
    if m and any(m.groups()):
        hours, minutes, value, unit = m.groups()
        seconds = float(value or 0) / (1000 if (unit or "").lower() == "ms" else 1)
        return int(hours or 0) * 3600 + int(minutes or 0) * 60 + seconds
    return None


def nullable_optionals(tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The same tools with optional parameters allowed to be null.

    Models often send null for a field they mean to leave out. Groq checks calls against the
    schema and rejects the whole reply for it, so the schema has to allow it.
    """
    out = []
    for tool in tools:
        fn = tool["function"]
        params = fn["parameters"]
        required = params.get("required") or []
        props = {}
        for name, spec in (params.get("properties") or {}).items():
            if name not in required and isinstance(spec.get("type"), str):
                spec = {**spec, "type": [spec["type"], "null"]}
                if "enum" in spec:
                    spec["enum"] = [*spec["enum"], None]
            props[name] = spec
        out.append({**tool, "function": {**fn, "parameters": {**params, "properties": props}}})
    return out


class ProviderClient:
    """One provider. Waits out a short rate limit once; otherwise raises LlmUnavailable."""

    def __init__(
        self,
        http: httpx.AsyncClient,
        provider: Provider,
        timeout: float = 45.0,
        max_wait: float = MAX_RETRY_WAIT_S,
    ) -> None:
        self._http = http
        self._p = provider
        self._timeout = timeout
        self._max_wait = max_wait
        self.name = provider.name

    @property
    def model(self) -> str:
        return self._p.model

    async def complete(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        *,
        max_tokens: int = 1500,
        json_mode: bool = False,
    ) -> Reply:
        p = self._p
        body: dict[str, Any] = {
            "model": p.model,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": max_tokens,
        }
        if p.reasoning_effort:
            # Current models reason before answering; keep it short and cheap.
            body["reasoning_effort"] = p.reasoning_effort
        if tools:
            body["tools"] = nullable_optionals(tools) if p.name == "Groq" else tools
            body["tool_choice"] = "auto"
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        for attempt in (1, 2):
            try:
                res = await self._http.post(
                    f"{p.base_url}/chat/completions",
                    json=body,
                    # Set our own User-Agent: the shared client's carries SEC contact details.
                    headers={"Authorization": f"Bearer {p.api_key}", "User-Agent": "KUBER-Ask/0.1"},
                    timeout=self._timeout,
                )
            except httpx.HTTPError as exc:
                raise LlmUnavailable(f"{p.name}: {type(exc).__name__}", configured=True) from exc
            if res.status_code == 429 and attempt == 1:
                wait = retry_after(res)
                if wait is not None and wait <= self._max_wait:
                    await asyncio.sleep(wait + 0.25)
                    continue
            if res.status_code == 503 and attempt == 1:
                # "High demand" on a free tier usually clears within seconds.
                await asyncio.sleep(min(2.0, self._max_wait))
                continue
            if res.status_code == 400 and attempt == 1 and "tool_use_failed" in res.text:
                # The model wrote a malformed tool call; a second try usually gets it right.
                continue
            if res.status_code >= 400:
                # Quota, auth, retired model or outage. These bodies hold no secrets.
                log.warning(
                    "Ask provider %s answered %s: %s", p.name, res.status_code, res.text[:300]
                )
                raise LlmUnavailable(
                    f"{p.name}: HTTP {res.status_code}",
                    configured=True,
                    status=res.status_code,
                    wait=retry_after(res) if res.status_code == 429 else None,
                )
            try:
                body_out = res.json()
                message = body_out["choices"][0]["message"]
            except (ValueError, KeyError, IndexError, TypeError) as exc:
                raise LlmUnavailable(f"{p.name}: unreadable reply", configured=True) from exc
            usage = body_out.get("usage") if isinstance(body_out.get("usage"), dict) else {}
            return Reply(message=message, provider=p.name, model=p.model, usage=usage)
        raise AssertionError("unreachable")  # pragma: no cover


def clients_from(http: httpx.AsyncClient, settings: Settings) -> list[Llm]:
    return [ProviderClient(http, p) for p in providers_from(settings)]


def parse_model_list(spec: str, settings: Settings) -> list[Provider]:
    """'groq:openai/gpt-oss-20b,gemini:gemini-flash-latest' -> providers that have a key."""
    out: list[Provider] = []
    for item in spec.split(","):
        vendor, _, model = item.strip().partition(":")
        vendor, model = vendor.strip().lower(), model.strip()
        if not model:
            continue
        if vendor == "groq" and settings.groq_api_key:
            out.append(
                Provider("Groq", GROQ_BASE_URL, settings.groq_api_key, model, reasoning_for(model))
            )
        elif vendor == "gemini" and settings.gemini_api_key:
            out.append(
                Provider(
                    "Gemini", GEMINI_BASE_URL, settings.gemini_api_key, model, reasoning_for(model)
                )
            )
        elif (
            vendor == "cloudflare"
            and settings.cloudflare_api_token
            and (account := settings.cloudflare_account_id)
            and account.isalnum()  # it goes into the URL
        ):
            out.append(
                Provider(
                    "Cloudflare",
                    CLOUDFLARE_BASE_URL.format(account=account),
                    settings.cloudflare_api_token,
                    model,
                    reasoning_for(model),
                )
            )
    return out


NOT_CONFIGURED = (
    "Ask KUBER is not set up: add GROQ_API_KEY, GEMINI_API_KEY or the CLOUDFLARE_* pair to .env"
)
