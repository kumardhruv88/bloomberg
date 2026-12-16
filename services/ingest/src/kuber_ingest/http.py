"""Shared HTTP client with retries and exponential backoff for 429/5xx."""

import asyncio
import logging

import httpx

log = logging.getLogger(__name__)

RETRY_STATUS = {429, 500, 502, 503, 504}


async def get_with_retry(
    client: httpx.AsyncClient,
    url: str,
    *,
    retries: int = 3,
    backoff: float = 1.0,
    **kwargs: object,
) -> httpx.Response:
    for attempt in range(retries + 1):
        try:
            res = await client.get(url, **kwargs)  # type: ignore[arg-type]
        except httpx.TransportError as exc:
            if attempt == retries:
                raise
            log.warning("transport error %s on %s (attempt %d)", exc, url, attempt + 1)
        else:
            if res.status_code not in RETRY_STATUS or attempt == retries:
                res.raise_for_status()
                return res
            log.warning("HTTP %d on %s (attempt %d)", res.status_code, url, attempt + 1)
        await asyncio.sleep(backoff * 2**attempt)
    raise RuntimeError("unreachable")
