"""TTL cache for third-party API responses, stored in the database.

On a provider error the last good copy is served (marked stale) so a rate limit or outage
degrades to slightly older data instead of an empty panel.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from kuber_core.db import api_cache, upsert
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

log = logging.getLogger(__name__)


class UpstreamError(Exception):
    """A provider failed and no cached copy exists."""


@dataclass
class Cached:
    payload: Any
    fetched_at: datetime
    stale: bool = False


async def cached_json(
    engine: AsyncEngine,
    key: str,
    ttl: timedelta,
    fetch: Callable[[], Awaitable[Any]],
) -> Cached:
    async with engine.connect() as conn:
        row = (
            await conn.execute(
                select(api_cache.c.payload, api_cache.c.fetched_at).where(api_cache.c.key == key)
            )
        ).first()
    now = datetime.now(UTC)
    old: Cached | None = None
    if row is not None:
        fetched = row.fetched_at if row.fetched_at.tzinfo else row.fetched_at.replace(tzinfo=UTC)
        old = Cached(json.loads(row.payload), fetched)
        if now - fetched < ttl:
            return old
    try:
        payload = await fetch()
    except Exception as exc:
        if old is not None:
            log.warning("%s refresh failed (%s); serving cached copy", key, exc)
            old.stale = True
            return old
        raise UpstreamError(f"{key}: {exc}") from exc
    async with engine.begin() as conn:
        await upsert(
            conn,
            api_cache,
            [{"key": key, "fetched_at": now, "payload": json.dumps(payload)}],
        )
    return Cached(payload, now)
