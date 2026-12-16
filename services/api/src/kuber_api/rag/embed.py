"""Gemini embeddings (free tier) for retrieval, with a cool-down after rate limits.

Embeddings are optional: on any failure the caller gets None and search falls back to BM25,
so a quota error degrades relevance instead of breaking answers.
"""

from __future__ import annotations

import logging
import time
from array import array
from collections import deque
from typing import Literal

import httpx

log = logging.getLogger(__name__)

API = "https://generativelanguage.googleapis.com/v1beta/models"
BATCH = 100  # the API's limit per batchEmbedContents call
COOL_DOWN_S = 60.0
# The free tier counts every text in a batch as one request (100 a minute). Documents may use
# up to this many a minute; the rest is headroom so a search can always embed its query.
DOCS_PER_MINUTE = 80

Task = Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]


def pack(vector: list[float]) -> bytes:
    return array("f", vector).tobytes()


def unpack(blob: bytes | None) -> array[float] | None:
    if not blob:
        return None
    out = array("f")
    out.frombytes(blob)
    return out


class Embedder:
    def __init__(self, http: httpx.AsyncClient, api_key: str | None, model: str, dims: int) -> None:
        self._http = http
        self._key = api_key
        self._model = model
        self._dims = dims
        self._resting_until = 0.0
        self._sent: deque[tuple[float, int]] = deque()

    @property
    def available(self) -> bool:
        return bool(self._key) and time.monotonic() >= self._resting_until

    def room(self, per_minute: int = DOCS_PER_MINUTE) -> int:
        """How many document texts may be embedded now without breaking the per-minute quota."""
        if not self.available:
            return 0
        cutoff = time.monotonic() - 60.0
        while self._sent and self._sent[0][0] < cutoff:
            self._sent.popleft()
        return max(0, per_minute - sum(n for _, n in self._sent))

    async def embed(self, texts: list[str], task: Task) -> list[list[float]] | None:
        """One vector per text, or None if embeddings are unavailable right now."""
        if not texts or not self.available:
            return None
        out: list[list[float]] = []
        for i in range(0, len(texts), BATCH):
            part = texts[i : i + BATCH]
            self._sent.append((time.monotonic(), len(part)))
            body = {
                "requests": [
                    {
                        "model": f"models/{self._model}",
                        "content": {"parts": [{"text": t[:6000]}]},
                        "taskType": task,
                        "outputDimensionality": self._dims,
                    }
                    for t in part
                ]
            }
            try:
                res = await self._http.post(
                    f"{API}/{self._model}:batchEmbedContents",
                    json=body,
                    headers={"x-goog-api-key": self._key or "", "User-Agent": "KUBER/0.1"},
                    timeout=30.0,
                )
            except httpx.HTTPError as exc:
                log.info("Embedding request failed: %s", type(exc).__name__)
                return None
            if res.status_code != 200:
                if res.status_code in (429, 403, 401, 404):
                    self._resting_until = time.monotonic() + COOL_DOWN_S
                log.info("Embedding HTTP %s", res.status_code)
                return None
            rows = res.json().get("embeddings") or []
            if len(rows) != len(part):
                return None
            out.extend([float(x) for x in r.get("values") or []] for r in rows)
        return out
