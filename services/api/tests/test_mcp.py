"""The MCP server, driven by a real MCP client in-process. The KUBER API is mocked."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
import pytest
import respx
from kuber_api.ask.tools import TOOLS
from kuber_api.mcp_server import build_server, exposed_tools
from mcp import Client

API = "http://kuber.test"


@asynccontextmanager
async def connect() -> AsyncIterator[Any]:
    # Opened inside each test: anyio task groups must be entered and exited in the same task,
    # which an async pytest fixture does not guarantee.
    async with httpx.AsyncClient(base_url=API) as http:
        server = build_server(API, http=http)
        async with Client(server, raise_exceptions=True) as c:
            yield c


async def test_lists_the_data_tools_as_read_only() -> None:
    async with connect() as client:
        result = await client.list_tools()
        names = {t.name for t in result.tools}
        assert names == {t.name for t in TOOLS} - {"open_function"}
        assert len(names) == len(exposed_tools())
        calc = next(t for t in result.tools if t.name == "calculate")
        assert calc.annotations.read_only_hint is True
        assert calc.annotations.destructive_hint is False
        assert calc.input_schema["required"] == ["expression"]
        assert client.server_info.name == "kuber"
        assert "not investment advice" in (client.instructions or "")


async def test_calculates_without_the_api() -> None:
    async with connect() as client:
        result = await client.call_tool("calculate", {"expression": "(105.2/98.4-1)*100"})
        assert result.is_error is False
        payload = json.loads(result.content[0].text)
        assert payload["data"]["result"] == pytest.approx(6.910569, rel=1e-5)
        assert payload["source"] == "KUBER calculation"
        assert result.structured_content == payload


@respx.mock
async def test_reads_kuber_data_with_its_source() -> None:
    async with connect() as client:
        route = respx.get(f"{API}/v1/search").mock(
            return_value=httpx.Response(
                200,
                json={
                    "data": [{"display": "TCS IN", "name": "Tata Consultancy", "currency": "INR"}],
                    "meta": {"source": "KUBER security master", "as_of": "2026-12-16"},
                },
            )
        )
        result = await client.call_tool("search_securities", {"query": "tata consultancy"})
        assert result.is_error is False
        assert route.calls[0].request.url.params["q"] == "tata consultancy"
        payload = json.loads(result.content[0].text)
        assert payload["data"][0]["symbol"] == "TCS IN"
        assert payload["source"] == "KUBER security master"


@respx.mock
async def test_missing_data_is_a_tool_error_not_a_crash() -> None:
    async with connect() as client:
        respx.get(f"{API}/v1/search").mock(
            return_value=httpx.Response(503, json={"detail": "provider down"})
        )
        result = await client.call_tool("search_securities", {"query": "x"})
        assert result.is_error is True
        assert "provider down" in result.content[0].text


async def test_rejects_hidden_unknown_and_oversized_calls() -> None:
    async with connect() as client:
        hidden = await client.call_tool("open_function", {"command": "TCS IN GP"})
        assert hidden.is_error and "Unknown tool" in hidden.content[0].text
        unknown = await client.call_tool("rm_rf", {})
        assert unknown.is_error
        big = await client.call_tool("calculate", {"expression": "1+" * 2000 + "1"})
        assert big.is_error and "small JSON object" in big.content[0].text
        bad_math = await client.call_tool("calculate", {"expression": "__import__('os')"})
        assert bad_math.is_error
