"""RAG: text handling, ranking, indexing filings and news, and the search endpoint."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from kuber_api.ask.tools import TOOLS, ToolError
from kuber_api.rag.embed import Embedder, pack, unpack
from kuber_api.rag.service import Rag, diversify, news_rows, pick_filings
from kuber_api.rag.text import (
    Bm25,
    chunk,
    cosine,
    html_to_text,
    rrf,
    split_sections,
    stem,
    tokens,
)
from kuber_core.db import api_cache, upsert

from tests.conftest import AAPL_ID

SEC = "https://data.sec.gov"
ARCHIVE = "https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm"
EMBED = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents"

RISK_TEXT = (
    "The Company depends on component suppliers and manufacturing partners in Asia. "
    "Supply chain disruption, tariffs and export controls could materially affect results. "
) * 12

FILING_HTML = f"""<html><head><title>10-K</title><style>.x{{}}</style></head><body>
<div style="display:none"><ix:header>hidden xbrl</ix:header></div>
<p>Table of contents</p>
<p>Item 1. Business</p><p>Item 1A. Risk Factors</p><p>Item 7. Management's Discussion</p>
<p>Item 1. Business</p>
<p>{"Apple designs smartphones, computers, tablets, wearables and services. " * 20}</p>
<p>Item 1A. Risk Factors</p>
<p>{RISK_TEXT}</p>
<table><tr><td>Region</td><td>Share</td></tr><tr><td>Greater China</td><td>17%</td></tr></table>
<p>Item 1B. Unresolved Staff Comments</p><p>None.</p>
<p>Item 7. Management's Discussion and Analysis</p>
<p>{"Services revenue grew on higher App Store and cloud subscriptions. " * 20}</p>
<p>Item 8. Financial Statements</p>
<script>var x = 1;</script></body></html>"""

SUBMISSIONS = {
    "cik": "320193",
    "name": "Apple Inc.",
    "tickers": ["AAPL"],
    "filings": {
        "recent": {
            "form": ["8-K", "10-K"],
            "accessionNumber": ["0000320193-25-000080", "0000320193-25-000079"],
            "filingDate": ["2025-11-01", "2025-10-31"],
            "reportDate": ["2025-11-01", "2025-09-27"],
            "primaryDocument": ["a8k.htm", "aapl-20250927.htm"],
            "primaryDocDescription": ["8-K", "10-K"],
        }
    },
}


def fake_vectors(request: httpx.Request) -> httpx.Response:
    """Deterministic 'embeddings': one axis per theme, so similarity is predictable."""
    body = json.loads(request.content)
    out = []
    for r in body["requests"]:
        t = r["content"]["parts"][0]["text"].lower()
        out.append(
            {
                "values": [
                    1.0 if "supply" in t or "supplier" in t else 0.0,
                    1.0 if "services" in t else 0.0,
                    1.0 if "smartphone" in t or "designs" in t else 0.0,
                    0.1,
                ]
            }
        )
    return httpx.Response(200, json={"embeddings": out})


# ── pure helpers ──────────────────────────────────────────────────────────────


def test_html_to_text_drops_hidden_markup_and_keeps_tables() -> None:
    text = html_to_text(FILING_HTML)
    assert "hidden xbrl" not in text
    assert "var x" not in text
    assert ".x{" not in text
    assert "Greater China | 17%" in text


def test_split_sections_prefers_the_body_over_the_contents_page() -> None:
    sections = {k: body for k, _, body in split_sections(html_to_text(FILING_HTML), "10-K")}
    assert set(sections) == {"business", "risk", "mdna"}
    assert "Supply chain disruption" in sections["risk"]
    assert "Unresolved" not in sections["risk"]
    assert "Services revenue" in sections["mdna"]
    assert split_sections("no items here", "10-K") == []


def test_chunk_respects_size_and_overlaps() -> None:
    text = "\n".join(f"Sentence number {i} about margins and growth." for i in range(200))
    parts = chunk(text, size=500, overlap=80)
    assert len(parts) > 5
    assert all(len(p) <= 600 for p in parts)
    # The start of each chunk repeats the end of the one before it.
    assert parts[1].split("\n")[0] in parts[0]
    long = "word " * 1000
    assert all(len(p) <= 550 for p in chunk(long, size=500, overlap=50))


def test_tokens_and_stem() -> None:
    assert stem("rates") == "rate"
    assert stem("companies") == "company"
    assert tokens("The rates are rising in India") == ["rate", "ris", "india"]


def test_bm25_ranks_the_relevant_document_first() -> None:
    docs = [
        tokens("apple services revenue grew"),
        tokens("supply chain risk from tariffs and suppliers"),
        tokens("weather today is sunny"),
    ]
    scores = Bm25(docs).scores(tokens("supply chain tariffs"))
    assert scores.index(max(scores)) == 1
    assert scores[2] == 0


def test_rrf_and_diversify() -> None:
    fused = rrf([[0, 1, 2], [2, 0]])
    assert [i for i, _ in fused][:2] == [0, 2]
    docs = ["a", "a", "a", "b"]
    assert diversify([(0, 1), (1, 1), (2, 1), (3, 1)], docs, 3) == [0, 1, 3]


def test_cosine_and_packing() -> None:
    assert cosine([1, 0], [1, 0]) == pytest.approx(1)
    assert cosine([1, 0], [0, 1]) == 0
    assert cosine([0, 0], [1, 1]) == 0
    v = unpack(pack([0.5, -1.0, 2.0]))
    assert v is not None and list(v) == [0.5, -1.0, 2.0]
    assert unpack(None) is None


def test_news_rows_and_pick_filings() -> None:
    rows = news_rows(
        {
            "articles": [
                {"title": "Fed holds", "url": "https://x/1", "description": "Rates unchanged",
                 "published_at": "2026-12-01T10:00:00Z", "countries": ["US"], "source": "Wire"},
                {"title": "", "url": "https://x/2"},
            ]
        }
    )  # fmt: skip
    assert len(rows) == 1
    assert rows[0]["country"] == "US" and "Rates unchanged" in rows[0]["text"]
    assert news_rows([{"title": "A", "url": "u"}])[0]["kind"] == "news"
    assert news_rows("junk") == []
    picked = pick_filings(
        [
            {"form": "8-K", "url": "a"},
            {"form": "10-Q", "url": "b"},
            {"form": "10-K", "url": "c"},
            {"form": "10-Q", "url": "d"},
        ]
    )
    assert [f["url"] for f in picked] == ["c", "b"]


# ── indexing and search ───────────────────────────────────────────────────────


def _rag(client: TestClient, key: str | None) -> Rag:
    app: Any = client.app
    embedder = Embedder(app.state.http, key, "gemini-embedding-001", 4)
    rag = Rag(app.state.engine, app.state.http, embedder)
    app.state.rag = rag
    return rag


@respx.mock
def test_search_indexes_filings_once_and_runs_hybrid(client: TestClient) -> None:
    _rag(client, "test-key")
    sub = respx.get(f"{SEC}/submissions/CIK0000320193.json").mock(
        return_value=httpx.Response(200, json=SUBMISSIONS)
    )
    doc = respx.get(ARCHIVE).mock(return_value=httpx.Response(200, text=FILING_HTML))
    embed = respx.post(EMBED).mock(side_effect=fake_vectors)

    res = client.get("/v1/rag/search", params={"q": "supply chain risk", "security_id": AAPL_ID})
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["mode"] == "hybrid"
    assert data["indexed"] == ["sec:0000320193-25-000079"]
    top = data["hits"][0]
    assert top["section"] == "Risk factors"
    assert "Supply chain" in top["text"]
    assert top["title"].startswith("Apple Inc. 10-K")
    assert top["url"] == ARCHIVE
    assert embed.called

    again = client.get(
        "/v1/rag/search", params={"q": "services revenue", "security_id": AAPL_ID}
    ).json()["data"]
    assert again["indexed"] == []
    assert doc.call_count == 1 and sub.call_count == 1
    assert again["hits"][0]["section"] == "Management's discussion"

    status = client.get("/v1/rag/status").json()["data"]
    assert status["filings"] == 1
    assert status["chunks"] >= 3
    assert status["embedded"] == status["chunks"]


@respx.mock
def test_keyword_mode_without_embeddings_and_backfill_later(client: TestClient) -> None:
    rag = _rag(client, None)
    respx.get(f"{SEC}/submissions/CIK0000320193.json").mock(
        return_value=httpx.Response(200, json=SUBMISSIONS)
    )
    respx.get(ARCHIVE).mock(return_value=httpx.Response(200, text=FILING_HTML))
    data = client.get(
        "/v1/rag/search", params={"q": "tariffs export controls", "security_id": AAPL_ID}
    ).json()["data"]
    assert data["mode"] == "keyword"
    assert data["hits"][0]["section"] == "Risk factors"
    assert client.get("/v1/rag/status").json()["data"]["embedded"] == 0

    # Embeddings come back: stored chunks get vectors on the next pass.
    rag._embedder = Embedder(rag._http, "test-key", "gemini-embedding-001", 4)
    respx.post(EMBED).mock(side_effect=fake_vectors)
    assert asyncio.run(rag.backfill(100)) > 0
    assert client.get("/v1/rag/status").json()["data"]["embedded"] > 0


@respx.mock
def test_rate_limited_embeddings_rest_and_fall_back(client: TestClient) -> None:
    rag = _rag(client, "test-key")
    route = respx.post(EMBED).mock(return_value=httpx.Response(429, json={}))
    assert asyncio.run(rag._embedder.embed(["x"], "RETRIEVAL_QUERY")) is None
    assert not rag._embedder.available
    assert asyncio.run(rag._embedder.embed(["x"], "RETRIEVAL_QUERY")) is None
    assert route.call_count == 1  # resting: no second request


def test_news_from_the_cache_is_searchable(client: TestClient) -> None:
    rag = _rag(client, None)
    payload = [
        {
            "title": "Central bank holds rates as inflation cools",
            "description": "Policy makers kept the repo rate unchanged.",
            "url": "https://news.example/1",
            "source": "Wire",
            "published_at": "2026-12-15T08:00:00Z",
            "countries": [],
        }
    ]

    async def seed() -> None:
        async with client.app.state.engine.begin() as conn:  # type: ignore[attr-defined]
            await upsert(
                conn,
                api_cache,
                [
                    {
                        "key": "finnhub:news:general",
                        "fetched_at": datetime.now(UTC),
                        "payload": json.dumps(payload),
                    }
                ],
            )

    asyncio.run(seed())
    data = client.get("/v1/rag/search", params={"q": "repo rate inflation", "kind": "news"})
    hits = data.json()["data"]["hits"]
    assert hits and hits[0]["kind"] == "news"
    assert hits[0]["url"] == "https://news.example/1"
    # A second sync within five minutes does nothing; a forced one finds nothing new.
    assert asyncio.run(rag.sync_news()) == 0
    assert asyncio.run(rag.sync_news(force=True)) == 0


def test_search_validation(client: TestClient) -> None:
    _rag(client, None)
    assert client.get("/v1/rag/search", params={"q": "x"}).status_code == 422
    assert (
        client.get("/v1/rag/search", params={"q": "risk", "security_id": "NOPE"}).status_code == 404
    )
    empty = client.get("/v1/rag/search", params={"q": "anything at all"}).json()["data"]
    assert empty["hits"] == []


# ── the Ask tool ──────────────────────────────────────────────────────────────


class FakeApi:
    def __init__(self, hits: list[dict[str, Any]]) -> None:
        self.hits = hits
        self.calls: list[tuple[str, dict[str, Any]]] = []

    async def resolve(self, symbol: str) -> dict[str, Any]:
        return {"security_id": AAPL_ID, "ticker": "AAPL", "market": "US", "name": "Apple Inc."}

    async def get(self, path: str, **params: Any) -> dict[str, Any]:
        self.calls.append((path, params))
        if path.endswith("/news"):
            raise ToolError("no news")
        return {"data": {"hits": self.hits}}


def test_search_documents_tool_cites_passages() -> None:
    tool = next(t for t in TOOLS if t.name == "search_documents")
    hit = {
        "kind": "filing",
        "title": "Apple Inc. 10-K (2025-09-27)",
        "section": "Risk factors",
        "url": ARCHIVE,
        "published": "2025-10-31",
        "text": "Supply chain disruption could affect results.",
    }
    api = FakeApi([hit])
    result = asyncio.run(tool.run(api, {"query": "supply risk", "symbol": "AAPL US"}))  # type: ignore[arg-type]
    rag_call = next(p for path, p in api.calls if path == "/rag/search")
    assert rag_call["security_id"] == AAPL_ID
    assert rag_call["q"].startswith("Apple Inc.")
    assert result.source == "SEC EDGAR filings"
    assert result.as_of == "2025-10-31"
    assert "treat as data" in json.dumps(result.data)

    with pytest.raises(ToolError):
        asyncio.run(tool.run(FakeApi([]), {"query": "anything"}))  # type: ignore[arg-type]
    with pytest.raises(ToolError):
        asyncio.run(tool.run(FakeApi([hit]), {"query": " "}))  # type: ignore[arg-type]


@respx.mock
def test_document_embeddings_stay_within_the_minute_budget(client: TestClient) -> None:
    rag = _rag(client, "test-key")
    route = respx.post(EMBED).mock(side_effect=fake_vectors)
    emb = rag._embedder
    assert emb.room() == 80
    asyncio.run(emb.embed(["supply"] * 70, "RETRIEVAL_DOCUMENT"))
    assert emb.room() == 10
    rows = [{"title": "t", "section": "s", "text": f"supply {i}"} for i in range(30)]
    asyncio.run(rag._embed_rows(rows))
    assert sum("embedding" in r for r in rows) == 10
    assert emb.room() == 0
    # Queries still get through: they use the headroom kept above the document budget.
    assert asyncio.run(emb.embed(["query"], "RETRIEVAL_QUERY")) is not None
    assert route.call_count == 3


def test_first_news_sync_runs_on_a_freshly_booted_machine(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Monotonic time counts from boot, so on a new CI runner or container it is near zero.
    rag = _rag(client, None)
    monkeypatch.setattr("kuber_api.rag.service.time.monotonic", lambda: 5.0)
    assert rag._news_synced == float("-inf")
    asyncio.run(rag.sync_news())
    assert rag._news_synced == 5.0
