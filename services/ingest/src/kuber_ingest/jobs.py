"""Job runner: executes a job and records it in ingest_runs."""

import logging
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

import httpx
from kuber_core.db import (
    bars_1d,
    countries,
    country_indicators,
    dataset_vintages,
    house_prices,
    index_members,
    ingest_runs,
    init_db,
    make_engine,
    securities,
    upsert,
)
from kuber_core.imf import VINTAGE_SOURCE
from kuber_core.indicators import IMF
from sqlalchemy import bindparam, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_ingest.providers import (
    binance,
    bis_housing,
    ecb,
    imf,
    nse,
    nse_indices,
    nse_prices,
    reference,
    sec,
    treasury,
    twelvedata,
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
            # After SEC, so ETF names/asset class survive a master refresh (no API calls).
            ("twelvedata", lambda: _twelvedata_master(engine)),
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


PRICE_SOURCES = ("crypto", "fx", "rates", "nse", "twelvedata")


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
            # Incremental (ignores `days`): ~90 credits/day of the free plan's 800.
            "twelvedata": lambda: _twelvedata_bars(
                engine, client, settings.twelvedata_api_key, TWELVEDATA_SETS, False
            ),
        }
        for name in sources:
            if name == "twelvedata" and not settings.twelvedata_api_key:
                log.warning("prices_1d/twelvedata skipped: TWELVEDATA_API_KEY is not set")
                continue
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
    if not only:
        # The full country refresh also brings the IMF outlook and house prices up to date.
        results |= await load_imf(engine)
        results |= await load_housing(engine)
    return results


async def _iso3s(engine: AsyncEngine) -> set[str]:
    async with engine.connect() as conn:
        return set((await conn.execute(select(countries.c.iso3))).scalars())


async def load_imf(engine: AsyncEngine | None = None) -> dict[str, int]:
    """IMF WEO history + projections (DataMapper, keyless) into country_indicators."""
    settings = get_settings()
    engine = engine or make_engine(settings.database_url)
    await init_db(engine)

    async def run() -> int:
        iso3s = await _iso3s(engine)
        if not iso3s:
            raise RuntimeError("no countries loaded; run `kuber-ingest countries` first")
        total = 0
        async with httpx.AsyncClient(follow_redirects=True) as client:
            vintage = await imf.fetch_vintage(client)
            for ind in IMF:
                try:
                    rows = await imf.fetch_indicator(client, ind, iso3s)
                except Exception as exc:  # one indicator must not sink the job
                    log.warning("imf %s failed: %s", ind.code, exc)
                    continue
                if not rows:
                    continue
                # Replace the key wholesale: a new vintage may revise or drop years.
                async with engine.begin() as conn:
                    await conn.execute(
                        delete(country_indicators).where(country_indicators.c.indicator == ind.key)
                    )
                    total += await upsert(conn, country_indicators, rows)
        if vintage:
            async with engine.begin() as conn:
                await upsert(
                    conn,
                    dataset_vintages,
                    [
                        {
                            "source": VINTAGE_SOURCE,
                            "vintage": vintage,
                            "updated_at": datetime.now(UTC),
                        }
                    ],
                )
        if total == 0:
            raise RuntimeError("IMF DataMapper returned no rows")
        return total

    try:
        return {"imf": await record_run(engine, "countries", "imf:weo", run)}
    except Exception:
        log.exception("countries/imf failed")
        return {"imf": -1}


async def load_housing(engine: AsyncEngine | None = None) -> dict[str, int]:
    """BIS residential property prices (nominal + real, quarterly) from FRED."""
    settings = get_settings()
    engine = engine or make_engine(settings.database_url)
    await init_db(engine)
    if not settings.fred_api_key:
        log.warning("housing skipped: FRED_API_KEY is not set")
        return {}

    async def run() -> int:
        async with engine.connect() as conn:
            iso2_to_iso3 = {
                r.iso2: r.iso3
                for r in (await conn.execute(select(countries.c.iso2, countries.c.iso3))).all()
            }
        async with httpx.AsyncClient(timeout=settings.http_timeout) as client:
            rows, loaded = await bis_housing.fetch(client, settings.fred_api_key, iso2_to_iso3)
        if not rows:
            raise RuntimeError("FRED returned no BIS house price data")
        async with engine.begin() as conn:
            await conn.execute(delete(house_prices).where(house_prices.c.iso3.in_(loaded)))
            return await upsert(conn, house_prices, rows)

    try:
        return {"housing": await record_run(engine, "countries", "bis:housing", run)}
    except Exception:
        log.exception("countries/housing failed")
        return {"housing": -1}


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


# --- Twelve Data ------------------------------------------------------------------------

TWELVEDATA_SETS = twelvedata.SET_NAMES


@dataclass(frozen=True)
class SymbolResult:
    symbol: str
    security_id: str
    bars: int = 0
    first: date | None = None
    last: date | None = None
    error: str | None = None


async def _twelvedata_securities(
    engine: AsyncEngine, items: list[twelvedata.Instrument]
) -> tuple[int, dict[str, str]]:
    """Upsert the instruments' security rows, reusing existing US ids. Returns (rows, ids)."""
    tickers = [i.ticker for i in items if i.market is not None]
    async with engine.begin() as conn:
        existing = {
            t: sid
            for t, sid in await conn.execute(
                select(securities.c.ticker, securities.c.security_id).where(
                    securities.c.market == "US", securities.c.ticker.in_(tickers)
                )
            )
        }
        rows, ids = twelvedata.security_rows(items, existing)
        # New rows carry `source`; rows for existing securities only enrich them (plain
        # UPDATE: SQLite checks NOT NULL columns before an upsert's conflict clause).
        count = await upsert(conn, securities, [r for r in rows if "source" in r])
        for r in rows:
            if "source" not in r:
                values = {k: v for k, v in r.items() if k != "security_id"}
                await conn.execute(
                    update(securities)
                    .where(securities.c.security_id == r["security_id"])
                    .values(**values)
                )
                count += 1
        return count, ids


async def _twelvedata_master(engine: AsyncEngine) -> int:
    rows, _ = await _twelvedata_securities(engine, twelvedata.instruments(TWELVEDATA_SETS))
    return rows


async def _twelvedata_bars(
    engine: AsyncEngine,
    client: httpx.AsyncClient,
    api_key: str,
    sets: Iterable[str],
    full: bool,
    *,
    limiter: twelvedata.RateLimiter | None = None,
    today: date | None = None,
    results: list[SymbolResult] | None = None,
) -> int:
    """Fetch and upsert daily bars per symbol. Per-symbol failures are recorded, not fatal;
    an invalid key or a second consecutive rate-limit hit (daily credits gone) aborts."""
    if not api_key:
        raise RuntimeError("TWELVEDATA_API_KEY is not set (see .env.example)")
    limiter = limiter or twelvedata.RateLimiter()
    today = today or date.today()
    results = results if results is not None else []
    items = twelvedata.instruments(sets)
    _, ids = await _twelvedata_securities(engine, items)
    async with engine.connect() as conn:
        last_dates: dict[str, date] = {
            sid: d
            for sid, d in await conn.execute(
                select(bars_1d.c.security_id, func.max(bars_1d.c.date))
                .where(bars_1d.c.security_id.in_(list(ids.values())))
                .group_by(bars_1d.c.security_id)
            )
        }
    total = 0
    for n, inst in enumerate(items, 1):
        sid = ids[inst.symbol]
        size = twelvedata.outputsize_for(last_dates.get(sid), today, full=full)
        try:
            try:
                payload = await twelvedata.fetch(client, inst.symbol, api_key, size, limiter)
            except twelvedata.TwelveDataRateLimited as exc:
                log.warning("%s; waiting a minute and retrying once", exc)
                await limiter.sleep(twelvedata.RATE_PERIOD)
                payload = await twelvedata.fetch(client, inst.symbol, api_key, size, limiter)
        except (twelvedata.TwelveDataAuthError, twelvedata.TwelveDataRateLimited):
            raise
        except twelvedata.TwelveDataError as exc:
            log.warning("twelvedata %s failed: %s", inst.symbol, exc)
            results.append(SymbolResult(inst.symbol, sid, error=str(exc)))
            continue
        rows = twelvedata.parse(sid, payload)
        good = [r for r in rows if valid_bar(r)]
        if dropped := len(rows) - len(good):
            log.warning("twelvedata %s: dropped %d invalid bars", inst.symbol, dropped)
        async with engine.begin() as conn:
            saved = await upsert(conn, bars_1d, good)
        total += saved
        first, last = (good[0]["date"], good[-1]["date"]) if good else (None, None)
        results.append(SymbolResult(inst.symbol, sid, saved, first, last))
        log.info(
            "twelvedata [%d/%d] %s: %d bars %s..%s", n, len(items), inst.symbol, saved, first, last
        )
    if results and all(r.error for r in results):
        raise RuntimeError(f"all {len(results)} Twelve Data symbols failed")
    return total


async def load_twelvedata(
    sets: Iterable[str] = TWELVEDATA_SETS,
    full: bool = False,
    engine: AsyncEngine | None = None,
    *,
    limiter: twelvedata.RateLimiter | None = None,
    today: date | None = None,
) -> tuple[list[SymbolResult], bool]:
    """Daily bars from Twelve Data (free plan: ~8 symbols/minute). Returns the per-symbol
    results so far and whether the run succeeded (False: bad key, credits exhausted, ...)."""
    settings = get_settings()
    engine = engine or make_engine(settings.database_url)
    await init_db(engine)
    results: list[SymbolResult] = []
    sets = tuple(sets)
    async with httpx.AsyncClient(timeout=settings.http_timeout) as client:
        try:
            await record_run(
                engine,
                "prices_1d",
                "twelvedata",
                lambda: _twelvedata_bars(
                    engine,
                    client,
                    settings.twelvedata_api_key,
                    sets,
                    full,
                    limiter=limiter,
                    today=today,
                    results=results,
                ),
            )
        except Exception:
            log.exception("prices_1d/twelvedata failed")
            return results, False
    return results, True
