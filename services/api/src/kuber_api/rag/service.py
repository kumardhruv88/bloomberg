"""Indexing and hybrid search over SEC filings and news (docs/07 §6).

Indexing is lazy: a company's latest annual and quarterly filings are fetched, split into
sections and chunks, and stored the first time someone asks about it. News already fetched by
the news endpoints (cached in api_cache) is folded in every few minutes. Search fuses BM25 and
embedding similarity with reciprocal rank fusion, then keeps at most two chunks per document.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import math
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from kuber_core.db import api_cache, rag_chunks, rag_documents, upsert
from sqlalchemy import Select, and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.edgar.client import EdgarError, NotFiled, submissions
from kuber_api.rag.embed import Embedder, pack, unpack
from kuber_api.rag.text import Bm25, chunk, cosine, html_to_text, rrf, split_sections, tokens

log = logging.getLogger(__name__)

ANNUAL_FORMS = ("10-K", "20-F", "40-F")
QUARTERLY_FORMS = ("10-Q",)
MAX_FILING_BYTES = 20_000_000
MAX_CHUNKS_PER_SECTION = 45
MAX_CANDIDATES = 3000
NEWS_SYNC_EVERY_S = 300.0
NEWS_WINDOW = timedelta(days=4)
PER_DOC = 2
SNIPPET_CHARS = 900


@dataclass
class Hit:
    chunk_id: str
    doc_id: str
    kind: str
    title: str
    section: str | None
    url: str | None
    published: str | None
    text: str
    score: float


@dataclass
class SearchResult:
    hits: list[Hit]
    mode: str  # "hybrid" or "keyword"
    indexed: list[str] = field(default_factory=list)


def chunk_id(doc_id: str, ordinal: int) -> str:
    return hashlib.sha1(f"{doc_id}#{ordinal}".encode()).hexdigest()


def news_rows(payload: Any) -> list[dict[str, Any]]:
    """Articles from a cached news payload: a list (Finnhub) or {"articles": [...]} (NewsData)."""
    items = payload.get("articles") if isinstance(payload, dict) else payload
    rows: list[dict[str, Any]] = []
    for a in items if isinstance(items, list) else []:
        if not isinstance(a, dict) or not a.get("title") or not a.get("url"):
            continue
        doc_id = f"news:{hashlib.sha1(str(a['url']).encode()).hexdigest()[:20]}"
        text = str(a["title"]).strip()
        if a.get("description"):
            text += "\n" + str(a["description"]).strip()[:1500]
        countries = a.get("countries") or []
        rows.append(
            {
                "chunk_id": chunk_id(doc_id, 0),
                "doc_id": doc_id,
                "kind": "news",
                "security_id": None,
                "country": countries[0] if countries and isinstance(countries[0], str) else None,
                "title": str(a["title"])[:300],
                "section": str(a.get("source") or "News")[:80],
                "url": str(a["url"]),
                "published": str(a.get("published_at") or "")[:25] or None,
                "ordinal": 0,
                "text": text,
            }
        )
    return rows


def pick_filings(filings: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """The latest annual report and the latest quarterly report, if any."""
    out: list[dict[str, Any]] = []
    for forms in (ANNUAL_FORMS, QUARTERLY_FORMS):
        found = next((f for f in filings if f.get("form") in forms and f.get("url")), None)
        if found:
            out.append(found)
    return out


def filing_chunks(text: str, form: str, doc_id: str, meta: dict[str, Any]) -> list[dict[str, Any]]:
    sections = split_sections(text, form)
    if not sections:  # unknown layout: index the opening of the document as one section
        sections = [("document", form, text[:120_000])]
    rows: list[dict[str, Any]] = []
    for _key, title, body in sections:
        for piece in chunk(body)[:MAX_CHUNKS_PER_SECTION]:
            n = len(rows)
            rows.append(
                {**meta, "chunk_id": chunk_id(doc_id, n), "ordinal": n, "section": title,
                 "text": piece}
            )  # fmt: skip
    return rows


def diversify(ranked: Sequence[tuple[int, float]], docs: Sequence[str], k: int) -> list[int]:
    """Top k indices, at most PER_DOC from any one document, so one long filing cannot crowd
    out everything else."""
    seen: dict[str, int] = {}
    out: list[int] = []
    for i, _ in ranked:
        d = docs[i]
        if seen.get(d, 0) >= PER_DOC:
            continue
        seen[d] = seen.get(d, 0) + 1
        out.append(i)
        if len(out) == k:
            break
    return out


class Rag:
    def __init__(
        self,
        engine: AsyncEngine,
        http: httpx.AsyncClient,
        embedder: Embedder,
        *,
        backfill: int = 40,
    ) -> None:
        self._engine = engine
        self._http = http
        self._embedder = embedder
        self._backfill = backfill
        self._locks: dict[str, asyncio.Lock] = {}
        # -inf, not 0: monotonic time starts near zero on a freshly booted machine, and the first
        # sync must never be mistaken for one that just ran.
        self._news_synced = -math.inf

    # ── indexing ─────────────────────────────────────────────────────────────

    async def ensure_filings(self, security_id: str, cik: int, name: str) -> list[str]:
        """Index the company's latest annual and quarterly filing; returns new document ids."""
        try:
            payload, _ = await submissions(self._engine, self._http, cik)
        except (EdgarError, NotFiled) as exc:
            log.info("RAG: no submissions for CIK %s: %s", cik, exc)
            return []
        added: list[str] = []
        for f in pick_filings(payload.get("filings") or []):
            doc_id = f"sec:{f['accession']}"
            lock = self._locks.setdefault(doc_id, asyncio.Lock())
            async with lock:
                if await self._has(doc_id):
                    continue
                if await self._index_filing(doc_id, f, security_id, name):
                    added.append(doc_id)
        return added

    async def _has(self, doc_id: str) -> bool:
        async with self._engine.connect() as conn:
            found = await conn.scalar(
                select(rag_documents.c.doc_id).where(rag_documents.c.doc_id == doc_id)
            )
        return found is not None

    async def _index_filing(
        self, doc_id: str, filing: dict[str, Any], security_id: str, name: str
    ) -> bool:
        try:
            res = await self._http.get(filing["url"], timeout=40.0)
        except httpx.HTTPError as exc:
            log.info("RAG: filing fetch failed: %s", type(exc).__name__)
            return False
        if res.status_code != 200 or len(res.content) > MAX_FILING_BYTES:
            log.info("RAG: filing HTTP %s, %s bytes", res.status_code, len(res.content))
            return False
        form = str(filing["form"])
        published = filing.get("filing_date")
        title = f"{name} {form}" + (
            f" ({filing.get('report_date')})" if filing.get("report_date") else ""
        )
        meta = {
            "doc_id": doc_id,
            "kind": "filing",
            "security_id": security_id,
            "country": None,
            "title": title[:300],
            "url": filing["url"],
            "published": published,
        }
        # Parsing a large filing takes a second or two: keep it off the event loop.
        text = await asyncio.to_thread(html_to_text, res.text)
        rows = await asyncio.to_thread(filing_chunks, text, form, doc_id, meta)
        if not rows:
            return False
        await self._embed_rows(rows)
        async with self._engine.begin() as conn:
            await upsert(conn, rag_chunks, rows, chunk=100)
            await upsert(
                conn,
                rag_documents,
                [
                    {
                        "doc_id": doc_id,
                        "kind": "filing",
                        "security_id": security_id,
                        "title": title[:300],
                        "url": filing["url"],
                        "published": published,
                        "chunks": len(rows),
                        "indexed_at": datetime.now(UTC),
                    }
                ],
            )
        log.info("RAG: indexed %s (%d chunks)", doc_id, len(rows))
        return True

    async def _embed_rows(self, rows: list[dict[str, Any]]) -> None:
        """Embed as many rows as the quota allows now; the rest wait for backfill."""
        part = rows[: self._embedder.room()]
        vectors = await self._embedder.embed(
            [f"{r['title']}\n{r.get('section') or ''}\n{r['text']}" for r in part],
            "RETRIEVAL_DOCUMENT",
        )
        if vectors:
            for r, v in zip(part, vectors, strict=True):
                r["embedding"] = pack(v)

    async def sync_news(self, *, force: bool = False) -> int:
        """Fold recently fetched headlines (api_cache) into the index, at most every 5 minutes."""
        now = time.monotonic()
        if not force and now - self._news_synced < NEWS_SYNC_EVERY_S:
            return 0
        self._news_synced = now
        since = datetime.now(UTC) - NEWS_WINDOW
        async with self._engine.connect() as conn:
            rows = (
                await conn.execute(
                    select(api_cache.c.payload).where(
                        and_(
                            or_(
                                api_cache.c.key.like("newsdata:%"),
                                api_cache.c.key.like("finnhub:news:%"),
                                api_cache.c.key.like("finnhub:cnews:%"),
                            ),
                            api_cache.c.fetched_at >= since,
                        )
                    )
                )
            ).all()
        found: dict[str, dict[str, Any]] = {}
        for (payload,) in rows:
            try:
                for r in news_rows(json.loads(payload)):
                    found[r["chunk_id"]] = r
            except ValueError:
                continue
        if not found:
            return 0
        async with self._engine.connect() as conn:
            known = set(
                (
                    await conn.execute(
                        select(rag_chunks.c.chunk_id).where(rag_chunks.c.chunk_id.in_(found))
                    )
                ).scalars()
            )
        fresh = [r for k, r in found.items() if k not in known]
        if fresh:
            async with self._engine.begin() as conn:
                await upsert(conn, rag_chunks, fresh, chunk=200)
        return len(fresh)

    async def backfill(self, limit: int | None = None) -> int:
        """Embed chunks stored without a vector (a quota ran out, or news arrived)."""
        limit = min(self._backfill if limit is None else limit, self._embedder.room())
        if limit <= 0:
            return 0
        async with self._engine.connect() as conn:
            rows = (
                await conn.execute(
                    select(
                        rag_chunks.c.chunk_id,
                        rag_chunks.c.title,
                        rag_chunks.c.section,
                        rag_chunks.c.text,
                    )
                    .where(rag_chunks.c.embedding.is_(None))
                    .order_by(rag_chunks.c.published.desc())
                    .limit(limit)
                )
            ).all()
        if not rows:
            return 0
        vectors = await self._embedder.embed(
            [f"{r.title}\n{r.section or ''}\n{r.text}" for r in rows], "RETRIEVAL_DOCUMENT"
        )
        if not vectors:
            return 0
        async with self._engine.begin() as conn:
            for r, v in zip(rows, vectors, strict=True):
                await conn.execute(
                    update(rag_chunks)
                    .where(rag_chunks.c.chunk_id == r.chunk_id)
                    .values(embedding=pack(v))
                )
        return len(rows)

    # ── search ───────────────────────────────────────────────────────────────

    async def search(
        self,
        query: str,
        *,
        security_id: str | None = None,
        country: str | None = None,
        kind: str | None = None,
        k: int = 6,
    ) -> SearchResult:
        stmt: Select[Any] = select(
            rag_chunks.c.chunk_id,
            rag_chunks.c.doc_id,
            rag_chunks.c.kind,
            rag_chunks.c.title,
            rag_chunks.c.section,
            rag_chunks.c.url,
            rag_chunks.c.published,
            rag_chunks.c.text,
            rag_chunks.c.embedding,
        )
        if kind:
            stmt = stmt.where(rag_chunks.c.kind == kind)
        if security_id:
            # A company's own filings, plus news (which mentions companies by name).
            stmt = stmt.where(
                or_(rag_chunks.c.security_id == security_id, rag_chunks.c.kind == "news")
            )
        if country:
            stmt = stmt.where(or_(rag_chunks.c.country == country, rag_chunks.c.kind != "news"))
        stmt = stmt.order_by(rag_chunks.c.published.desc()).limit(MAX_CANDIDATES)
        async with self._engine.connect() as conn:
            rows = (await conn.execute(stmt)).all()
        if not rows:
            return SearchResult([], "keyword")

        q_tokens = tokens(query)
        bm = Bm25([tokens(f"{r.title} {r.section or ''} {r.text}") for r in rows])
        lexical = bm.scores(q_tokens)
        rankings = [
            [i for i in sorted(range(len(rows)), key=lambda i: -lexical[i]) if lexical[i] > 0]
        ]

        mode = "keyword"
        qv = await self._embedder.embed([query], "RETRIEVAL_QUERY")
        if qv:
            dense: list[tuple[int, float]] = []
            for i, r in enumerate(rows):
                vec = unpack(r.embedding)
                if vec is not None:
                    dense.append((i, cosine(qv[0], vec)))
            if dense:
                mode = "hybrid"
                dense.sort(key=lambda x: -x[1])
                # Only reasonably similar chunks vote; the floor drops unrelated filler.
                rankings.append([i for i, s in dense[:50] if s > 0.35])

        fused = rrf(rankings)
        picked = diversify(fused, [r.doc_id for r in rows], k)
        score = dict(fused)
        hits = [
            Hit(
                chunk_id=rows[i].chunk_id,
                doc_id=rows[i].doc_id,
                kind=rows[i].kind,
                title=rows[i].title,
                section=rows[i].section,
                url=rows[i].url,
                published=rows[i].published,
                text=rows[i].text[:SNIPPET_CHARS],
                score=round(score[i], 5),
            )
            for i in picked
        ]
        return SearchResult(hits, mode)

    async def status(self) -> dict[str, Any]:
        async with self._engine.connect() as conn:
            docs: dict[str, int] = dict(
                (
                    await conn.execute(
                        select(rag_documents.c.kind, func.count()).group_by(rag_documents.c.kind)
                    )
                ).all()
            )
            chunks = await conn.scalar(select(func.count()).select_from(rag_chunks)) or 0
            embedded = (
                await conn.scalar(
                    select(func.count())
                    .select_from(rag_chunks)
                    .where(rag_chunks.c.embedding.is_not(None))
                )
                or 0
            )
            news = (
                await conn.scalar(
                    select(func.count()).select_from(rag_chunks).where(rag_chunks.c.kind == "news")
                )
                or 0
            )
        return {
            "filings": int(docs.get("filing", 0)),
            "news": int(news),
            "chunks": int(chunks),
            "embedded": int(embedded),
            "embeddings": self._embedder.available,
        }
