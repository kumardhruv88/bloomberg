"""Job runner: executes a job and records it in ingest_runs."""

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

import httpx
from kuber_core.db import (
    bars_1d,
    countries,
    country_indicators,
    index_members,
    ingest_runs,
    init_db,
    make_engine,
    securities,
    upsert,
)
from sqlalchemy import bindparam, delete, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_ingest.providers import (
    binance,
    ecb,
    nse,
    nse_indices,
    nse_prices,
    reference,
    sec,
    treasury,
    worldbank,
)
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
            ("nse_indices", lambda: _save_index_members(engine, client)),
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


PRICE_SOURCES = ("crypto", "fx", "rates", "nse")


def valid_bar(row: dict[str, Any]) -> bool:
    """Drop rows that violate OHLC consistency (docs/06 §4)."""
    o, h, lo, c = (float(row[k]) for k in ("open", "high", "low", "close"))
    return 0 < lo <= min(o, c) and h >= max(o, c)


async def load_prices(
    days: int = 365,
    sources: tuple[str, ...] = PRICE_SOURCES,
    engine: AsyncEngine | None = None,
) -> dict[str, int]:
    """Load daily bars from keyless providers. Idempotent (upsert by security_id + date)."""
    settings = get_settings()
    engine = engine or make_engine(settings.database_url)
    await init_db(engine)
    results: dict[str, int] = {}

    async def save(rows: list[dict[str, Any]]) -> int:
        good = [r for r in rows if valid_bar(r)]
        if dropped := len(rows) - len(good):
            log.warning("dropped %d invalid bars", dropped)
        async with engine.begin() as conn:
            return await upsert(conn, bars_1d, good)

    async with httpx.AsyncClient(timeout=settings.http_timeout, follow_redirects=True) as client:
        fx_pairs = [p for p in reference.FX_PAIRS]
        jobs: dict[str, Callable[[], Awaitable[int]]] = {
            "crypto": lambda: _fetch_save(binance.fetch(client, days), save),
            "fx": lambda: _fetch_save(ecb.fetch(client, fx_pairs, days), save),
            "rates": lambda: _fetch_save(treasury.fetch(client, days), save),
            "nse": lambda: _stream_save(nse_prices.iter_days(client, days), save),
        }
        for name in sources:
            try:
                results[name] = await record_run(engine, "prices_1d", name, jobs[name])
            except Exception:
                log.exception("prices_1d/%s failed", name)
                results[name] = -1
    return results


async def _stream_save(
    chunks: AsyncIterator[list[dict[str, Any]]],
    save: Callable[[list[dict[str, Any]]], Awaitable[int]],
) -> int:
    """Persist each chunk as it arrives: bounded memory, progress kept on interruption."""
    total = 0
    async for rows in chunks:
        total += await save(rows)
    return total


async def load_countries(
    start_year: int = 2000,
    only: tuple[str, ...] = (),
    engine: AsyncEngine | None = None,
) -> dict[str, int]:
    """Country master + annual indicators from the World Bank (slow API: minutes, not seconds)."""
    from datetime import date

    settings = get_settings()
    engine = engine or make_engine(settings.database_url)
    await init_db(engine)
    results: dict[str, int] = {}

    async with httpx.AsyncClient(follow_redirects=True) as client:

        async def master() -> int:
            rows = await worldbank.fetch_countries(client)
            async with engine.begin() as conn:
                return await upsert(conn, countries, rows)

        async def indicators() -> int:
            async with engine.connect() as conn:
                iso3s = set((await conn.execute(select(countries.c.iso3))).scalars())

            async def save(rows: list[dict[str, Any]]) -> int:
                async with engine.begin() as conn:
                    return await upsert(conn, country_indicators, rows)

            return await _stream_save(
                worldbank.iter_indicators(client, iso3s, start_year, date.today().year, only=only),
                save,
            )

        for name, fn in (("countries", master), ("indicators", indicators)):
            try:
                results[name] = await record_run(engine, "countries", f"worldbank:{name}", fn)
            except Exception:
                log.exception("countries/%s failed", name)
                results[name] = -1
    return results


async def _save_index_members(engine: AsyncEngine, client: httpx.AsyncClient) -> int:
    """Replace index membership and set NSE industry as `sector` for known securities."""
    lists = await nse_indices.fetch(client)
    async with engine.begin() as conn:
        known = set((await conn.execute(select(securities.c.security_id))).scalars())
        total = 0
        sectors: dict[str, str] = {}
        for code, rows in lists.items():
            members = [r for r in rows if r["security_id"] in known]
            await conn.execute(delete(index_members).where(index_members.c.index_code == code))
            await upsert(
                conn,
                index_members,
                [{"index_code": code, "security_id": r["security_id"]} for r in members],
            )
            total += len(members)
            for r in members:
                if r["industry"]:
                    sectors.setdefault(r["security_id"], r["industry"])
        if sectors:
            await conn.execute(
                update(securities)
                .where(securities.c.security_id == bindparam("sid"))
                .values(sector=bindparam("sector")),
                [{"sid": k, "sector": v} for k, v in sectors.items()],
            )
    return total
