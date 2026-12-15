# ADR-001: Monorepo tooling

**Status:** Accepted · 2026-12-15

## Context
KUBER has a TypeScript frontend (plus shared TS packages) and several Python services. We want one repository, shared CI and atomic commits across layers. The dev machine has Node 24 and Python 3.12. pnpm, uv and Docker are not installed.

## Decision
- **TypeScript:** npm workspaces (`apps/*`, `packages/*`) orchestrated by **Turborepo**. npm ships with Node, so no extra global install is needed.
- **Python:** each service has its own `pyproject.toml` and is installed into a per-service `venv` with `pip install -e .[dev]`. Shared tooling config (ruff, mypy, pytest) lives in the root `pyproject.toml`. Shared models go in `py/kuber_core`.
- **Local infra:** `infra/docker-compose.yml` (Postgres + TimescaleDB, Valkey, Qdrant, Meilisearch).

## Alternatives considered
- pnpm (faster, stricter) and uv (much faster Python installs). Both are compatible later: switching only touches lockfiles and CI, not code layout.
- Nx: heavier than needed.

## Consequences
- Slightly slower installs. A migration path to pnpm/uv remains open.
