"""Stable internal identifiers (docs/09 §1).

security_id = "KUB" + 9 chars of base32(sha256("<asset_class>:<market>:<ticker>")).
Deterministic, so every service derives the same id without a lookup.
"""

import base64
import hashlib

from kuber_core.models import AssetClass, Market


def make_security_id(ticker: str, asset_class: AssetClass, market: Market | None = None) -> str:
    key = f"{asset_class.value}:{market.value if market else ''}:{ticker.strip().upper()}"
    digest = hashlib.sha256(key.encode()).digest()
    return "KUB" + base64.b32encode(digest).decode()[:9]


def display_ticker(ticker: str, market: Market | None) -> str:
    return f"{ticker} {market.value}" if market else ticker
