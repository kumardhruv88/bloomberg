"""Database schema + engine helpers (SQLAlchemy Core).

Local development uses SQLite (no Docker needed); production uses Postgres
(+TimescaleDB later). The schema stays portable; see docs/adr/002.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    Index,
    Integer,
    LargeBinary,
    MetaData,
    String,
    Table,
    Text,
    func,
)
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine

REPO_ROOT = Path(__file__).resolve().parents[4]
DEFAULT_SQLITE_PATH = REPO_ROOT / "var" / "kuber.db"
DEFAULT_DATABASE_URL = f"sqlite+aiosqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"

metadata = MetaData()

securities = Table(
    "securities",
    metadata,
    Column("security_id", String(12), primary_key=True),
    Column("ticker", String(20), nullable=False),
    Column("market", String(4)),
    Column("asset_class", String(10), nullable=False),
    Column("name", String(200), nullable=False),
    Column("exchange", String(20)),
    Column("currency", String(3), nullable=False),
    Column("country", String(2)),
    Column("isin", String(12)),
    Column("cik", Integer),
    Column("figi", String(12)),
    Column("sector", String(80)),
    Column("region", String(20)),
    Column("is_active", Boolean, nullable=False, default=True),
    Column("source", String(40), nullable=False),
    Column("updated_at", DateTime(timezone=True), server_default=func.now(), nullable=False),
    Index("ix_securities_ticker", "ticker"),
    Index("ix_securities_name", "name"),
    Index("ix_securities_isin", "isin"),
)

bars_1d = Table(
    "bars_1d",
    metadata,
    Column("security_id", String(12), primary_key=True),
    Column("date", Date, primary_key=True),
    Column("open", Float, nullable=False),
    Column("high", Float, nullable=False),
    Column("low", Float, nullable=False),
    Column("close", Float, nullable=False),
    Column("adj_close", Float),
    Column("volume", Float),
    Column("source", String(40), nullable=False),
    # Cross-sectional queries (movers, breadth) scan by session date.
    Index("ix_bars_1d_date", "date"),
)

# Index membership (e.g. NIFTY50 → constituents); refreshed wholesale per index.
index_members = Table(
    "index_members",
    metadata,
    Column("index_code", String(20), primary_key=True),
    Column("security_id", String(12), primary_key=True),
)

# Countries (World Bank) and their annual indicators (see kuber_core.indicators).
countries = Table(
    "countries",
    metadata,
    Column("iso3", String(3), primary_key=True),
    Column("iso2", String(2), nullable=False),
    Column("name", String(120), nullable=False),
    Column("region", String(60)),
    Column("income_level", String(40)),
    Column("lending_type", String(40)),
    Column("capital", String(80)),
    Column("latitude", Float),
    Column("longitude", Float),
    Column("source", String(40), nullable=False),
)

country_indicators = Table(
    "country_indicators",
    metadata,
    Column("iso3", String(3), primary_key=True),
    Column("indicator", String(40), primary_key=True),
    Column("year", Integer, primary_key=True),
    Column("value", Float, nullable=False),
    Index("ix_country_indicators_indicator_year", "indicator", "year"),
)

# BIS residential property price indices (2010 = 100), quarterly; see kuber_core.housing.
house_prices = Table(
    "house_prices",
    metadata,
    Column("iso3", String(3), primary_key=True),
    Column("date", Date, primary_key=True),
    Column("nominal", Float),
    Column("real", Float),
)

# Which release of a dataset is loaded (e.g. imf_weo → "October 2026").
dataset_vintages = Table(
    "dataset_vintages",
    metadata,
    Column("source", String(40), primary_key=True),
    Column("vintage", String(60), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

# Parsed SEC EDGAR payloads (profile + filings, financial statements), refreshed on a TTL.
edgar_cache = Table(
    "edgar_cache",
    metadata,
    Column("cik", Integer, primary_key=True),
    Column("kind", String(20), primary_key=True),
    Column("fetched_at", DateTime(timezone=True), nullable=False),
    Column("payload", Text, nullable=False),
)

# Third-party API responses (parsed) cached on a TTL; stale copies serve when a provider fails.
api_cache = Table(
    "api_cache",
    metadata,
    Column("key", String(160), primary_key=True),
    Column("fetched_at", DateTime(timezone=True), nullable=False),
    Column("payload", Text, nullable=False),
)

# Every view the trading desk publishes, written once and never changed, so it can be graded later
# against what the price then did. `source` is "rules" or "analysts".
trading_calls = Table(
    "trading_calls",
    metadata,
    Column("source", String(12), primary_key=True),
    Column("made_on", Date, primary_key=True),
    Column("security_id", String(12), primary_key=True),
    Column("group_code", String(20), nullable=False),
    Column("view", String(12), nullable=False),
    Column("score", Float, nullable=False),
)

# Retrieval (RAG): documents indexed for Ask KUBER and their chunks. A chunk's embedding is
# float32 bytes (Gemini, ~256 dims); it stays NULL until embedded, and keyword search still finds
# it meanwhile. Portable across SQLite and Postgres: vectors are scored in the API, not in SQL.
rag_documents = Table(
    "rag_documents",
    metadata,
    Column("doc_id", String(120), primary_key=True),
    Column("kind", String(12), nullable=False),
    Column("security_id", String(12)),
    Column("title", String(300), nullable=False),
    Column("url", Text),
    Column("published", String(25)),
    Column("chunks", Integer, nullable=False, default=0),
    Column("indexed_at", DateTime(timezone=True), nullable=False),
    Index("ix_rag_documents_security", "security_id", "kind"),
)

rag_chunks = Table(
    "rag_chunks",
    metadata,
    Column("chunk_id", String(40), primary_key=True),
    Column("doc_id", String(120), nullable=False),
    Column("kind", String(12), nullable=False),
    Column("security_id", String(12)),
    Column("country", String(2)),
    Column("title", String(300), nullable=False),
    Column("section", String(80)),
    Column("url", Text),
    Column("published", String(25)),
    Column("ordinal", Integer, nullable=False, default=0),
    Column("text", Text, nullable=False),
    Column("embedding", LargeBinary),
    Index("ix_rag_chunks_doc", "doc_id"),
    Index("ix_rag_chunks_security", "security_id"),
    Index("ix_rag_chunks_kind_published", "kind", "published"),
)

ingest_runs = Table(
    "ingest_runs",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("job", String(60), nullable=False),
    Column("provider", String(40), nullable=False),
    Column("started_at", DateTime(timezone=True), nullable=False),
    Column("finished_at", DateTime(timezone=True)),
    Column("status", String(10), nullable=False),
    Column("rows", Integer, default=0),
    Column("error", Text),
)


def async_url(url: str) -> tuple[str, dict[str, Any]]:
    """Turn a hosted-Postgres URL (Neon, Supabase, Render) into an asyncpg one.

    Providers hand out ``postgres://...?sslmode=require&channel_binding=require``; asyncpg wants
    the ``postgresql+asyncpg`` scheme and takes TLS as a connect argument, not a query option.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+asyncpg://" + url[len(prefix) :]
    if not url.startswith("postgresql+asyncpg://"):
        return url, {}
    base, _, query = url.partition("?")
    keep: list[str] = []
    ssl = False
    for part in filter(None, query.split("&")):
        key, _, value = part.partition("=")
        if key == "sslmode":
            ssl = value not in ("disable", "allow", "prefer")
        elif key not in ("channel_binding",):
            keep.append(part)
    url = base + ("?" + "&".join(keep) if keep else "")
    return url, ({"ssl": True} if ssl else {})


def make_engine(url: str | None = None) -> AsyncEngine:
    url = url or DEFAULT_DATABASE_URL
    if url.startswith("sqlite"):
        DEFAULT_SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)
        return create_async_engine(url)
    url, connect_args = async_url(url)
    # Small pool: free Postgres tiers allow few connections; pre-ping survives idle drops.
    return create_async_engine(
        url, pool_pre_ping=True, pool_size=5, max_overflow=5, connect_args=connect_args
    )


async def init_db(engine: AsyncEngine) -> None:
    """Create tables if missing (Alembic migrations take over once on Postgres)."""
    async with engine.begin() as conn:
        await conn.run_sync(metadata.create_all)
        # create_all skips indexes on tables that already exist; add any new ones.
        await conn.run_sync(_create_missing_indexes)


def _create_missing_indexes(sync_conn: Connection) -> None:
    for table in metadata.sorted_tables:
        for index in table.indexes:
            index.create(sync_conn, checkfirst=True)


async def upsert(
    conn: AsyncConnection,
    table: Table,
    rows: Iterable[Mapping[str, Any]],
    *,
    chunk: int = 500,
) -> int:
    """Insert-or-update by primary key, portable across SQLite and Postgres."""
    # Multi-row VALUES needs identical columns per statement, so group rows by column set.
    # (Padding with NULLs instead would overwrite existing values on update.)
    groups: dict[tuple[str, ...], list[dict[str, Any]]] = {}
    for r in rows:
        row = dict(r)
        groups.setdefault(tuple(sorted(row)), []).append(row)
    if not groups:
        return 0
    dialect = conn.dialect.name
    insert_fn: Any = postgresql.insert if dialect == "postgresql" else sqlite.insert
    keys = [c.name for c in table.primary_key.columns]
    total = 0
    for cols, batch in groups.items():
        # SQLite caps bound parameters per statement; keep batches modest.
        for start in range(0, len(batch), chunk):
            part = batch[start : start + chunk]
            stmt = insert_fn(table).values(part)
            update_cols = {c: stmt.excluded[c] for c in cols if c not in keys}
            stmt = (
                stmt.on_conflict_do_update(index_elements=keys, set_=update_cols)
                if update_cols
                else stmt.on_conflict_do_nothing(index_elements=keys)
            )
            await conn.execute(stmt)
            total += len(part)
    return total
