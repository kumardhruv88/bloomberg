"""Voice agent: ephemeral Gemini Live tokens with a locked setup, and the guarded tool endpoint."""

import json

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from kuber_api.ai.guardrails import POLICY
from kuber_api.routers.voice import TOKEN_URL, VOICE_TOOLS, gemini_schema
from kuber_api.settings import get_settings


@pytest.fixture()
def keyed(monkeypatch: pytest.MonkeyPatch) -> None:
    s = get_settings()
    monkeypatch.setattr(s, "gemini_api_key", "test-key")
    monkeypatch.setattr(s, "gemini_live_models", "model-a,model-b")


@respx.mock
def test_session_mints_a_locked_single_use_token(client: TestClient, keyed: None) -> None:
    route = respx.post(TOKEN_URL).mock(
        return_value=httpx.Response(200, json={"name": "auth_tokens/abc"})
    )
    res = client.post("/v1/voice/session", json={"language": "hi-IN", "voice": "Puck"})
    assert res.status_code == 200
    d = res.json()["data"]
    assert d["token"] == "auth_tokens/abc" and d["model"] == "model-a"
    assert d["ws_url"].endswith("BidiGenerateContentConstrained")
    assert "open_function" not in d["tools"]

    sent = json.loads(route.calls[0].request.content)
    assert route.calls[0].request.headers["x-goog-api-key"] == "test-key"
    assert sent["uses"] == 1
    setup = sent["bidiGenerateContentSetup"]
    assert setup["model"] == "models/model-a"
    prompt = setup["systemInstruction"]["parts"][0]["text"]
    assert POLICY in prompt and "Hindi" in prompt
    voice = setup["generationConfig"]["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]
    assert voice["voiceName"] == "Puck"
    names = [f["name"] for f in setup["tools"][0]["functionDeclarations"]]
    assert "get_quotes" in names and "open_function" not in names
    assert setup["inputAudioTranscription"] == {} and setup["outputAudioTranscription"] == {}


@respx.mock
def test_session_falls_back_to_the_next_live_model(client: TestClient, keyed: None) -> None:
    respx.post(TOKEN_URL).mock(
        side_effect=[
            httpx.Response(404, json={"error": "model not found"}),
            httpx.Response(200, json={"name": "auth_tokens/b"}),
        ]
    )
    res = client.post("/v1/voice/session", json={})
    assert res.status_code == 200
    assert res.json()["data"]["model"] == "model-b"


@respx.mock
def test_session_reports_when_every_model_fails(client: TestClient, keyed: None) -> None:
    respx.post(TOKEN_URL).mock(return_value=httpx.Response(429, json={}))
    res = client.post("/v1/voice/session", json={})
    assert res.status_code == 502


def test_session_validates_language_and_voice(client: TestClient, keyed: None) -> None:
    assert client.post("/v1/voice/session", json={"language": "xx-XX"}).status_code == 422
    assert client.post("/v1/voice/session", json={"voice": "Robot"}).status_code == 422


def test_session_needs_a_key(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "gemini_api_key", None)
    assert client.post("/v1/voice/session", json={}).status_code == 503


@respx.mock
def test_session_rate_limited(client: TestClient, keyed: None) -> None:
    respx.post(TOKEN_URL).mock(return_value=httpx.Response(200, json={"name": "t"}))
    codes = [client.post("/v1/voice/session", json={}).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_tool_runs_only_whitelisted_data_tools(client: TestClient) -> None:
    ok = client.post("/v1/voice/tool", json={"name": "calculate", "args": {"expression": "2*21"}})
    assert ok.status_code == 200 and ok.json()["result"]["result"] == 42
    assert client.post("/v1/voice/tool", json={"name": "open_function"}).status_code == 404
    big = {"name": "calculate", "args": {"expression": "1+" * 2000 + "1"}}
    assert client.post("/v1/voice/tool", json=big).status_code == 422


def test_tool_reads_kuber_data(client: TestClient) -> None:
    res = client.post(
        "/v1/voice/tool", json={"name": "get_quotes", "args": {"symbols": ["AAPL US"]}}
    )
    assert res.status_code == 200
    body = res.json()
    assert "result" in body, body


def test_tool_errors_are_returned_to_the_model(client: TestClient) -> None:
    res = client.post("/v1/voice/tool", json={"name": "get_company", "args": {"symbol": "ZZZZ US"}})
    assert res.status_code == 200 and "error" in res.json()


def test_gemini_schema_conversion() -> None:
    schema = {
        "type": "object",
        "properties": {"symbols": {"type": "array", "items": {"type": "string"}, "maxItems": 10}},
        "required": ["symbols"],
        "additionalProperties": False,
    }
    assert gemini_schema(schema) == {
        "type": "OBJECT",
        "required": ["symbols"],
        "properties": {"symbols": {"type": "ARRAY", "items": {"type": "STRING"}}},
    }
    assert "calculate" in VOICE_TOOLS


def test_options_lists_languages_and_voices(client: TestClient) -> None:
    d = client.get("/v1/voice/options").json()["data"]
    assert {"code": "hi-IN", "name": "Hindi"} in d["languages"]
    assert "Kore" in d["voices"]
