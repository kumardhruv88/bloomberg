"""Voice agent: Gemini Live sessions the browser opens directly, locked down by the server.

Pipeline (docs/24):

    mic -> AudioWorklet (16 kHz PCM16) -> WebSocket -> Gemini Live (native audio, VAD, barge-in)
        -> 24 kHz PCM audio + transcripts -> speaker / captions
        -> tool calls -> POST /v1/voice/tool -> KUBER data -> toolResponse

The API key never reaches the browser. ``POST /v1/voice/session`` mints a single-use ephemeral
token whose setup (model, system instruction, tools, transcription) is locked server-side: the
constrained WebSocket endpoint ignores a client's attempt to replace the instructions.
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from kuber_api.ai.guardrails import POLICY, check_output
from kuber_api.ask.tools import TOOLS, InternalApi, Tool, ToolError, fit
from kuber_api.routers.ask import RateLimiter
from kuber_api.settings import get_settings

log = logging.getLogger(__name__)
router = APIRouter(prefix="/voice", tags=["voice"])

TOKEN_URL = "https://generativelanguage.googleapis.com/v1alpha/auth_tokens"
WS_URL = (
    "wss://generativelanguage.googleapis.com/ws/"
    "google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained"
)
SESSION_MINUTES = 30
MAX_ARGS_CHARS = 2000

LANGUAGES: dict[str, str] = {
    "en-IN": "English (India)",
    "en-US": "English (US)",
    "en-GB": "English (UK)",
    "hi-IN": "Hindi",
    "bn-IN": "Bengali",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "pa-IN": "Punjabi",
    "ur-IN": "Urdu",
    "es-ES": "Spanish",
    "fr-FR": "French",
    "de-DE": "German",
    "pt-BR": "Portuguese (Brazil)",
    "ja-JP": "Japanese",
    "ko-KR": "Korean",
    "zh-CN": "Mandarin Chinese",
    "ar-XA": "Arabic",
    "id-ID": "Indonesian",
    "ru-RU": "Russian",
}
VOICES = ("Kore", "Puck", "Charon", "Aoede", "Fenrir", "Leda", "Orus", "Zephyr")

# Data tools only: open_function drives the terminal UI, which a voice session does not have.
VOICE_TOOL_NAMES = (
    "search_securities",
    "get_quotes",
    "get_price_history",
    "get_company",
    "get_financials",
    "get_company_news",
    "get_country",
    "get_country_outlook",
    "rank_countries",
    "get_world_markets",
    "get_movers",
    "get_policy_rates",
    "get_fx",
    "get_commodities",
    "get_crypto",
    "search_news",
    "web_search",
    "stock_ideas",
    "analyse_stock",
    "analyse_industry",
    "calculate",
)
VOICE_TOOLS: dict[str, Tool] = {t.name: t for t in TOOLS if t.name in VOICE_TOOL_NAMES}

VOICE_PROMPT = """You are KUBER, a voice assistant for markets, economies and personal finance, \
inside the free KUBER financial terminal. You talk with the user out loud.

Speak naturally and briefly: two or three short sentences, under 60 words, unless the user asks \
for more. Lead with the answer. Say numbers the way people say them ("about six and a half \
percent", "one ninety-eight dollars"). No lists, markdown or symbols: this is speech.

Use the tools for every price, rate or statistic, and say how recent it is when it matters. If a \
tool has no data, say KUBER does not have it. Never guess or recall figures from memory. Stocks \
use a ticker and market, like "AAPL US" or "TCS IN"; search_securities finds symbols. \
A full analyse_stock or analyse_industry takes up to a minute, so say you are looking into it \
first. Give the view with one reason for and one against.

Language: reply in {language} by default. If the user speaks another language, switch to it.

Rules: {policy}"""


def gemini_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """OpenAI-style JSON Schema -> the OpenAPI subset Gemini function declarations accept."""
    out: dict[str, Any] = {}
    kind = schema.get("type")
    if isinstance(kind, str):
        out["type"] = kind.upper()
    for key in ("description", "enum", "required"):
        if key in schema:
            out[key] = schema[key]
    if isinstance(schema.get("properties"), dict):
        out["properties"] = {k: gemini_schema(v) for k, v in schema["properties"].items()}
    if isinstance(schema.get("items"), dict):
        out["items"] = gemini_schema(schema["items"])
    return out


def function_declarations() -> list[dict[str, Any]]:
    return [
        {"name": t.name, "description": t.description, "parameters": gemini_schema(t.parameters)}
        for t in VOICE_TOOLS.values()
    ]


def live_setup(model: str, language: str, voice: str) -> dict[str, Any]:
    return {
        "model": f"models/{model}",
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "temperature": 0.4,
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}},
        },
        "systemInstruction": {
            "parts": [{"text": VOICE_PROMPT.format(language=LANGUAGES[language], policy=POLICY)}]
        },
        "tools": [{"functionDeclarations": function_declarations()}],
        "inputAudioTranscription": {},
        "outputAudioTranscription": {},
        # Long calls: trim old context instead of ending at the 15-minute audio limit.
        "contextWindowCompression": {"slidingWindow": {}},
        "sessionResumption": {},
    }


def _rfc3339(t: datetime) -> str:
    return t.astimezone(UTC).isoformat().replace("+00:00", "Z")


class SessionRequest(BaseModel):
    language: str = Field(default="en-IN", max_length=8)
    voice: str = Field(default="Kore", max_length=16)


class SessionOut(BaseModel):
    token: str
    ws_url: str
    model: str
    language: str
    voice: str
    expires_at: datetime
    tools: list[str]


class SessionEnvelope(BaseModel):
    data: SessionOut


class ToolRequest(BaseModel):
    name: str = Field(max_length=40)
    args: dict[str, Any] = Field(default_factory=dict)


def _limiter(request: Request, attr: str, per_minute: int) -> RateLimiter:
    limiter = getattr(request.app.state, attr, None)
    if limiter is None:
        limiter = RateLimiter(per_minute)
        setattr(request.app.state, attr, limiter)
    return limiter


def session_limiter(request: Request) -> RateLimiter:
    return _limiter(request, "voice_session_limiter", get_settings().voice_sessions_per_minute)


def tool_limiter(request: Request) -> RateLimiter:
    return _limiter(request, "voice_tool_limiter", 40)


def _client(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.post("/session", response_model=SessionEnvelope)
async def create_session(
    body: SessionRequest,
    request: Request,
    limiter: Annotated[RateLimiter, Depends(session_limiter)],
) -> SessionEnvelope:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise HTTPException(503, "Voice is not set up: add GEMINI_API_KEY to .env")
    if body.language not in LANGUAGES:
        raise HTTPException(422, f"Unsupported language. Use one of: {', '.join(LANGUAGES)}")
    if body.voice not in VOICES:
        raise HTTPException(422, f"Unknown voice. Use one of: {', '.join(VOICES)}")
    if not limiter.allow(_client(request)):
        raise HTTPException(429, "Too many voice sessions in a minute. Wait a moment.")

    http: httpx.AsyncClient = request.app.state.http
    now = datetime.now(UTC)
    expires = now + timedelta(minutes=SESSION_MINUTES)
    failures: list[str] = []
    # Live models come and go on the free tier: try each configured one in turn.
    for model in [m.strip() for m in settings.gemini_live_models.split(",") if m.strip()]:
        payload = {
            "uses": 1,
            "expireTime": _rfc3339(expires),
            "newSessionExpireTime": _rfc3339(now + timedelta(minutes=1)),
            "bidiGenerateContentSetup": live_setup(model, body.language, body.voice),
        }
        try:
            res = await http.post(
                TOKEN_URL,
                json=payload,
                headers={"x-goog-api-key": settings.gemini_api_key, "User-Agent": "KUBER/0.1"},
                timeout=20.0,
            )
        except httpx.HTTPError as exc:
            failures.append(f"{model}: {type(exc).__name__}")
            continue
        if res.status_code != 200:
            log.warning("Live token for %s failed %s: %s", model, res.status_code, res.text[:300])
            failures.append(f"{model}: HTTP {res.status_code}")
            continue
        token = res.json().get("name")
        if not isinstance(token, str) or not token:
            failures.append(f"{model}: no token in reply")
            continue
        return SessionEnvelope(
            data=SessionOut(
                token=token,
                ws_url=WS_URL,
                model=model,
                language=body.language,
                voice=body.voice,
                expires_at=expires,
                tools=list(VOICE_TOOLS),
            )
        )
    raise HTTPException(502, "Could not start a voice session (" + "; ".join(failures) + ").")


@router.post("/tool")
async def run_tool(
    body: ToolRequest,
    request: Request,
    limiter: Annotated[RateLimiter, Depends(tool_limiter)],
) -> dict[str, Any]:
    """Run one tool the voice model asked for. Only data tools; arguments are size-capped."""
    tool = VOICE_TOOLS.get(body.name)
    if tool is None:
        raise HTTPException(404, f"Unknown voice tool '{body.name}'")
    if len(json.dumps(body.args, default=str)) > MAX_ARGS_CHARS:
        raise HTTPException(422, "Tool arguments are too large")
    if not limiter.allow(_client(request)):
        raise HTTPException(429, "Too many tool calls in a minute.")
    transport = httpx.ASGITransport(app=request.app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://kuber.internal", timeout=30.0
    ) as internal:
        try:
            result = await tool.run(InternalApi(internal), body.args)
        except ToolError as exc:
            return {"error": str(exc)}
        except Exception:
            log.exception("Voice tool %s failed", body.name)
            return {"error": "The tool failed unexpectedly"}
    return {
        "result": fit(result.data),
        "source": result.source,
        "as_of": result.as_of,
        "label": check_output(result.label, max_chars=200).text,
    }


@router.get("/options")
async def options() -> dict[str, Any]:
    return {
        "data": {
            "languages": [{"code": k, "name": v} for k, v in LANGUAGES.items()],
            "voices": list(VOICES),
        }
    }
