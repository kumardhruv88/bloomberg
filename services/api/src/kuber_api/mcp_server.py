"""KUBER as an MCP server: the Ask agent's data tools, for any Model Context Protocol client.

Claude Desktop, IDEs and other agents can then read KUBER's data the way Ask KUBER does: quotes,
price history, company profiles and financials, filings search (RAG), news, 217 economies, FX,
rates, crypto and a safe calculator. Every result carries its source and date. All tools are
read-only GETs against a KUBER API (the public deployment by default), so the server holds no
keys and needs no database.

    pip install -e "services/api[mcp]"
    python -m kuber_api.mcp_server                       # stdio, for Claude Desktop and IDEs
    python -m kuber_api.mcp_server --http --port 8765    # Streamable HTTP on 127.0.0.1:8765/mcp
    python -m kuber_api.mcp_server --api http://localhost:8000   # against a local API

Claude Desktop (claude_desktop_config.json):

    {"mcpServers": {"kuber": {"command": "python", "args": ["-m", "kuber_api.mcp_server"]}}}

The tool list is the one Ask KUBER uses (``kuber_api.ask.tools.TOOLS``) minus ``open_function``,
which only makes a button inside KUBER's own interface.
"""

from __future__ import annotations

import argparse
import json
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
from mcp import types
from mcp.server.lowlevel import Server

from kuber_api.ask.tools import TOOLS, InternalApi, Tool, ToolError

DEFAULT_API = "https://kuber-api-eyk6.onrender.com"
USER_AGENT = "KUBER-MCP/0.1"
HIDDEN = {"open_function"}
MAX_ARG_CHARS = 2000

INSTRUCTIONS = (
    "KUBER is a free, open-source financial terminal. These tools read its data: markets, "
    "companies, SEC filings, news and 217 economies. Results include a source and an as-of "
    "date; cite them. Symbols look like 'AAPL US', 'TCS IN', 'NIFTY', 'BTCUSD', 'EURUSD'; "
    "countries use ISO alpha-3 codes. Use search_securities when unsure of a symbol. The data is "
    "for research and education, not investment advice."
)


def exposed_tools() -> list[Tool]:
    return [t for t in TOOLS if t.name not in HIDDEN]


def mcp_tool(tool: Tool) -> types.Tool:
    return types.Tool(
        name=tool.name,
        title=tool.name.replace("_", " ").capitalize(),
        description=tool.description,
        input_schema=tool.parameters,
        annotations=types.ToolAnnotations(
            read_only_hint=True,
            destructive_hint=False,
            idempotent_hint=True,
            open_world_hint=True,
        ),
    )


def _error(message: str) -> types.CallToolResult:
    return types.CallToolResult(
        content=[types.TextContent(type="text", text=message)], is_error=True
    )


async def call(
    api: InternalApi, name: str, arguments: dict[str, Any] | None
) -> types.CallToolResult:
    """Run one KUBER tool. Bad input and missing data come back as tool errors, never raised."""
    tool = {t.name: t for t in exposed_tools()}.get(name)
    if tool is None:
        return _error(f"Unknown tool '{name}'.")
    args = arguments or {}
    if not isinstance(args, dict) or len(json.dumps(args, default=str)) > MAX_ARG_CHARS:
        return _error("Arguments must be a small JSON object.")
    try:
        result = await tool.run(api, args)
    except ToolError as exc:
        return _error(str(exc))
    except Exception:  # a tool bug must not take the server down
        return _error("The tool failed unexpectedly.")
    payload: dict[str, Any] = {
        "label": result.label,
        "source": result.source,
        "as_of": result.as_of,
        "data": result.data,
    }
    if result.url:
        payload["url"] = result.url
    if result.command:
        payload["terminal_command"] = result.command
    text = json.dumps(payload, default=str, ensure_ascii=False)
    return types.CallToolResult(
        content=[types.TextContent(type="text", text=text)],
        structured_content=json.loads(text),
        is_error=False,
    )


def build_server(api_url: str, http: httpx.AsyncClient | None = None) -> Server[Any]:
    """The MCP server. ``http`` is for tests (an in-process client); otherwise one is opened
    against ``api_url`` for the server's lifetime."""

    @asynccontextmanager
    async def lifespan(_: Server[Any]) -> AsyncIterator[InternalApi]:
        if http is not None:
            yield InternalApi(http)
            return
        async with httpx.AsyncClient(
            base_url=api_url.rstrip("/").removesuffix("/v1"),
            timeout=45.0,
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        ) as client:
            yield InternalApi(client)

    async def list_tools(
        _ctx: Any, _params: types.PaginatedRequestParams | None
    ) -> types.ListToolsResult:
        return types.ListToolsResult(tools=[mcp_tool(t) for t in exposed_tools()])

    async def call_tool(ctx: Any, params: types.CallToolRequestParams) -> types.CallToolResult:
        api: InternalApi = ctx.lifespan_context
        return await call(api, params.name, params.arguments)

    return Server(
        "kuber",
        version="0.1.0",
        title="KUBER financial data",
        description="Markets, companies, filings, news and 217 economies, with sources.",
        instructions=INSTRUCTIONS,
        website_url="https://kuber-gilt.vercel.app",
        lifespan=lifespan,
        on_list_tools=list_tools,
        on_call_tool=call_tool,
    )


async def run_stdio(server: Server[Any]) -> None:
    from mcp.server.stdio import stdio_server

    async with stdio_server() as (read, write):
        await server.run(read, write, server.create_initialization_options())


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m kuber_api.mcp_server", description=INSTRUCTIONS)
    p.add_argument(
        "--api",
        default=os.environ.get("KUBER_API_URL", DEFAULT_API),
        help=f"KUBER API root (default {DEFAULT_API}, or KUBER_API_URL)",
    )
    p.add_argument("--http", action="store_true", help="serve Streamable HTTP instead of stdio")
    p.add_argument("--port", type=int, default=8765, help="HTTP port (127.0.0.1 only)")
    args = p.parse_args(argv)
    server = build_server(args.api)
    if args.http:
        import uvicorn

        uvicorn.run(server.streamable_http_app(host="127.0.0.1"), host="127.0.0.1", port=args.port)
    else:
        import anyio

        anyio.run(run_stdio, server)


if __name__ == "__main__":
    main()
