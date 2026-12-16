"""Static reference instruments: major indices, FX pairs, crypto pairs, government yields.

These are identifiers + names only (no prices). Prices come from the price jobs.
"""

from typing import Any

from kuber_core import AssetClass
from kuber_core.symbology import make_security_id

SOURCE = "KUBER reference"

_INDICES: list[tuple[str, str, str, str, str]] = [
    # ticker, name, currency, country, region
    ("SPX", "S&P 500 Index", "USD", "US", "Americas"),
    ("NDX", "Nasdaq 100 Index", "USD", "US", "Americas"),
    ("INDU", "Dow Jones Industrial Average", "USD", "US", "Americas"),
    ("RTY", "Russell 2000 Index", "USD", "US", "Americas"),
    ("NIFTY", "NIFTY 50 Index", "INR", "IN", "Asia-Pacific"),
    ("BANKNIFTY", "NIFTY Bank Index", "INR", "IN", "Asia-Pacific"),
    ("SENSEX", "S&P BSE Sensex", "INR", "IN", "Asia-Pacific"),
    ("UKX", "FTSE 100 Index", "GBP", "GB", "EMEA"),
    ("DAX", "DAX Index", "EUR", "DE", "EMEA"),
    ("CAC", "CAC 40 Index", "EUR", "FR", "EMEA"),
    ("SX5E", "Euro Stoxx 50 Index", "EUR", "EU", "EMEA"),
    ("NKY", "Nikkei 225", "JPY", "JP", "Asia-Pacific"),
    ("HSI", "Hang Seng Index", "HKD", "HK", "Asia-Pacific"),
    ("SHCOMP", "Shanghai Composite Index", "CNY", "CN", "Asia-Pacific"),
]

FX_PAIRS = [
    "EURUSD",
    "GBPUSD",
    "USDJPY",
    "USDINR",
    "USDCHF",
    "AUDUSD",
    "USDCAD",
    "USDCNY",
    "EURINR",
    "GBPINR",
]
CCY_NAMES = {
    "USD": "US Dollar",
    "EUR": "Euro",
    "GBP": "British Pound",
    "JPY": "Japanese Yen",
    "INR": "Indian Rupee",
    "CHF": "Swiss Franc",
    "AUD": "Australian Dollar",
    "CAD": "Canadian Dollar",
    "CNY": "Chinese Yuan",
}

CRYPTO = [
    ("BTCUSD", "Bitcoin"),
    ("ETHUSD", "Ether"),
    ("SOLUSD", "Solana"),
    ("BNBUSD", "BNB"),
    ("XRPUSD", "XRP"),
]

GOVT = [
    ("US1M", "US Treasury 1M Yield"),
    ("US3M", "US Treasury 3M Yield"),
    ("US6M", "US Treasury 6M Yield"),
    ("US1Y", "US Treasury 1Y Yield"),
    ("US2Y", "US Treasury 2Y Yield"),
    ("US3Y", "US Treasury 3Y Yield"),
    ("US5Y", "US Treasury 5Y Yield"),
    ("US7Y", "US Treasury 7Y Yield"),
    ("US10Y", "US Treasury 10Y Yield"),
    ("US20Y", "US Treasury 20Y Yield"),
    ("US30Y", "US Treasury 30Y Yield"),
]


def _row(ticker: str, cls: AssetClass, name: str, currency: str, **extra: Any) -> dict[str, Any]:
    return {
        "security_id": make_security_id(ticker, cls),
        "ticker": ticker,
        "market": None,
        "asset_class": cls.value,
        "name": name,
        "exchange": cls.value.upper(),
        "currency": currency,
        "is_active": True,
        "source": SOURCE,
        **extra,
    }


def rows() -> list[dict[str, Any]]:
    out = [_row(t, AssetClass.INDEX, n, c, country=co, region=r) for t, n, c, co, r in _INDICES]
    out += [
        _row(p, AssetClass.FX, f"{CCY_NAMES[p[:3]]} / {CCY_NAMES[p[3:]]}", p[3:]) for p in FX_PAIRS
    ]
    out += [_row(t, AssetClass.CRYPTO, f"{n} / US Dollar", "USD") for t, n in CRYPTO]
    out += [_row(t, AssetClass.GOVT, n, "USD", country="US") for t, n in GOVT]
    return out
