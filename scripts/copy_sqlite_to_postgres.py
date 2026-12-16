"""Copy the local KUBER database (var/kuber.db) into a hosted Postgres, once, before deploying.

Usage (from the repo root, with the API's virtualenv active):
    pip install "asyncpg>=0.30"
    python scripts/copy_sqlite_to_postgres.py "postgresql://user:pass@host/db?sslmode=require"

Creates the tables, then upserts every row table by table, so it is safe to run again. The API
cache tables (api_cache, edgar_cache) are skipped: they refill themselves on first use.
"""

from __future__ import annotations

import asyncio
import sys
import time

from kuber_core.db import init_db, make_engine, metadata, upsert
from sqlalchemy import Integer, func, select, text

SKIP = {"api_cache", "edgar_cache"}
PAGE = 20_000


async def copy(target_url: str) -> None:
    source = make_engine()
    target = make_engine(target_url)
    await init_db(target)
    for table in metadata.sorted_tables:
        if table.name in SKIP:
            continue
        async with source.connect() as src:
            total = await src.scalar(select(func.count()).select_from(table)) or 0
        started, done = time.perf_counter(), 0
        order = list(table.primary_key.columns)
        while done < total:
            async with source.connect() as src:
                rows = (
                    (await src.execute(select(table).order_by(*order).offset(done).limit(PAGE)))
                    .mappings()
                    .all()
                )
            if not rows:
                break
            async with target.begin() as dst:
                # Postgres allows 32767 bound parameters per statement.
                chunk = max(1, 30_000 // max(1, len(table.columns)))
                await upsert(dst, table, rows, chunk=chunk)
            done += len(rows)
            print(f"{table.name}: {done:,}/{total:,}", end="\r", flush=True)
        pk = list(table.primary_key.columns)
        if len(pk) == 1 and isinstance(pk[0].type, Integer) and pk[0].autoincrement is not False:
            # Copied ids skip the sequence: move it past them so new inserts do not collide.
            async with target.begin() as dst:
                await dst.execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence('{table.name}', '{pk[0].name}'), "
                        f"COALESCE((SELECT MAX({pk[0].name}) FROM {table.name}), 0) + 1, false)"
                    )
                )
        print(f"{table.name}: {total:,} rows in {time.perf_counter() - started:.0f}s".ljust(60))
    await source.dispose()
    await target.dispose()


if __name__ == "__main__":
    if len(sys.argv) != 2 or not sys.argv[1].startswith(("postgres://", "postgresql")):
        sys.exit(__doc__)
    asyncio.run(copy(sys.argv[1]))
