"""Chat-completion clients for OpenAI-compatible providers (Groq first, then Gemini).

A question runs start to finish on one provider: tool-call turns from one provider are not valid
history for another (Gemini, for one, requires its own signatures on function calls). Falling back
therefore means asking the next provider the whole question again, which the router does.
"""

from __future__ import annotations

import asyncio
import logging
import re
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from kuber_api.settings import Settings

log = logging.getLogger(__name__)

GROQ_BASE_URL = "https://api.groq.com/openai/v1"
GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai"

# A rate-limited provider that asks us to wait this long or less gets one retry.
MAX_RETRY_WAIT_S = 20.0
RETRY_IN_RE = re.compile(r"try again in ([\d.]+)\s*(ms|s)", re.IGNORECASE)


@dataclass(frozen=True)
class Provider:
    name: str
    base_url: str
    api_key: str
    model: str


@dataclass(frozen=True)
class Reply:
    """One assistant turn: text and/or tool calls, plus who produced it."""

    message: dict[str, Any]
    provider: str
    model: str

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

    def __init__(self, message: str, configured: bool) -> None:
        super().__init__(message)
        self.configured = configured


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
    if m:
        value = float(m.group(1))
        return value / 1000 if m.group(2).lower() == "ms" else value
    return None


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

    async def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None
    ) -> Reply:
        p = self._p
        body: dict[str, Any] = {
            "model": p.model,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": 1500,
            # Both providers' current models reason before answering; keep it short and cheap.
            "reasoning_effort": "low",
        }
        if tools:
            body["tools"] = tools
            body["tool_choice"] = "auto"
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
            if res.status_code >= 400:
                # Quota, auth, retired model or outage. These bodies hold no secrets.
                log.warning(
                    "Ask provider %s answered %s: %s", p.name, res.status_code, res.text[:300]
                )
                raise LlmUnavailable(f"{p.name}: HTTP {res.status_code}", configured=True)
            try:
                message = res.json()["choices"][0]["message"]
            except (ValueError, KeyError, IndexError, TypeError) as exc:
                raise LlmUnavailable(f"{p.name}: unreadable reply", configured=True) from exc
            return Reply(message=message, provider=p.name, model=p.model)
        raise AssertionError("unreachable")  # pragma: no cover


def clients_from(http: httpx.AsyncClient, settings: Settings) -> list[Llm]:
    return [ProviderClient(http, p) for p in providers_from(settings)]


NOT_CONFIGURED = "Ask KUBER is not set up: add GROQ_API_KEY or GEMINI_API_KEY to .env"
