# ADR-002: Portable database layer (SQLite locally, Postgres in production)

**Status:** Accepted · 2026-12-16

## Context
The architecture (doc 04) targets Postgres + TimescaleDB. The development machine has no Docker, and we want every contributor to be able to run ingest + API with zero setup.

## Decision
- Define the schema once with **SQLAlchemy Core** in `kuber_core.db` (portable types only).
- `DATABASE_URL` selects the backend: default `sqlite+aiosqlite:///<repo>/var/kuber.db`; production `postgresql+asyncpg://…`.
- A portable `upsert()` helper uses the dialect's `ON CONFLICT` support (both SQLite and Postgres).
- `init_db()` creates tables for now; **Alembic** migrations are introduced when the Postgres deployment lands.
- Prices are stored as double precision (`Float`). Display precision is adequate; exact decimal arithmetic happens in Python where required.
- Local Python dev uses one root `.venv` with all packages installed editable (supersedes the per-service venv note in ADR-001).

## Consequences
- TimescaleDB features (hypertables, continuous aggregates) are added as Postgres-only migrations later, without changing query code.
- SQLite is single-writer: run one ingest job at a time locally.
