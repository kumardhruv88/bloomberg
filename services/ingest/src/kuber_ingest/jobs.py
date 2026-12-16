"""Job runner: executes a job and records it in ingest_runs."""

import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import httpx
from kuber_core.db import ingest_runs, init_db, make_engine, securities, upsert
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_ingest.providers import nse, reference, sec
from kuber_ingest.settings import get_settings

log = logging.getLogger(__name__)


async def record_run(
    engine: AsyncEngine, job: str, provider: str, fn: Callable[[], Awaitable[int]]
) -> int:
    async with engine.begin() as conn:
        res = await conn.execute(
            ingest_runs.insert().values(
                job=job, provider=provider, started_at=datetime.now(UTC), status="running"
            )
        )
        run_id = res.inserted_primary_key[0]  # type: ignore[index]
    status, rows, error = "success", 0, None
    try:
        rows = await fn()
    except Exception as exc:  # recorded, then re-raised for the caller
        status, error = "failed", f"{type(exc).__name__}: {exc}"
        raise
    finally:
        async with engine.begin() as conn:
            await conn.execute(
                update(ingest_runs)
                .where(ingest_runs.c.id == run_id)
                .values(finished_at=datetime.now(UTC), status=status, rows=rows, error=error)
            )
        log.info(
            "%s/%s -> %s (%d rows)%s", job, provider, status, rows, f" {error}" if error else ""
        )
    return rows


async def load_security_master(engine: AsyncEngine | None = None) -> dict[str, int]:
    """Refresh the security master from all keyless sources. Failures are isolated per source."""
    settings = get_settings()
    engine = engine or make_engine(settings.database_url)
    await init_db(engine)
    results: dict[str, int] = {}

    async def save(rows: list[dict[str, object]]) -> int:
        async with engine.begin() as conn:
            return await upsert(conn, securities, rows)

    async with httpx.AsyncClient(timeout=settings.http_timeout, follow_redirects=True) as client:
        sources: list[tuple[str, Callable[[], Awaitable[int]]]] = [
            ("reference", lambda: save(reference.rows())),
            ("sec", lambda: _fetch_save(sec.fetch(client, settings.sec_user_agent), save)),
            ("nse", lambda: _fetch_save(nse.fetch(client), save)),
        ]
        for name, fn in sources:
            try:
                results[name] = await record_run(engine, "security_master", name, fn)
            except Exception:
                log.exception("security_master/%s failed", name)
                results[name] = -1
    return results


async def _fetch_save(
    fetch: Awaitable[list[dict[str, object]]],
    save: Callable[[list[dict[str, object]]], Awaitable[int]],
) -> int:
    return await save(await fetch)
