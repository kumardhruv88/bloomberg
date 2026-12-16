"""Twelve Data daily bars: country ETFs, US index ETFs, large US stocks and spot gold.

Endpoint: https://api.twelvedata.com/time_series?symbol=&interval=1day&outputsize=&order=ASC
Free ("basic") plan: 8 credits per minute, 800 per day; one time_series call is 1 credit
for up to 5000 bars. US stocks, ETFs, forex and XAU/USD are free; XAG/USD and the cash
indices (SPX, NDX) need a paid plan, so ETFs stand in for indices (see kuber_core.geo).

The API key goes in the `Authorization: apikey ...` header (supported by Twelve Data)
rather than the query string, so it never appears in logged URLs or exception messages.
"""

from __future__ import annotations

import asyncio
import time
from collections import deque
from collections.abc import Awaitable, Callable, Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any, Final

import httpx
from kuber_core import AssetClass, Market
from kuber_core.geo import COUNTRY_ETFS, US_INDEX_ETFS
from kuber_core.symbology import make_security_id

URL: Final = "https://api.twelvedata.com/time_series"
SOURCE: Final = "twelvedata"
MAX_OUTPUTSIZE: Final = 5000
OVERLAP_DAYS: Final = 5  # re-fetch a few sessions so a forming/revised last bar is corrected
CALLS_PER_MINUTE: Final = 8
RATE_PERIOD: Final = 61.0  # one second of slack over the provider's 60s window

SET_NAMES: Final = ("country", "us_index", "us_stocks", "metals")


# --- errors -----------------------------------------------------------------------------


class TwelveDataError(RuntimeError):
    """Twelve Data answered with `status: error` (bad symbol, plan restriction, ...)."""

    def __init__(self, symbol: str, code: int | None, message: str) -> None:
        self.symbol, self.code = symbol, code
        super().__init__(f"Twelve Data {code or 'error'} for {symbol}: {message}")


class TwelveDataRateLimited(TwelveDataError):
    """Code 429: per-minute or daily credits exhausted."""


class TwelveDataAuthError(TwelveDataError):
    """Code 401: missing or invalid API key. Aborts the whole run."""


# --- instruments ------------------------------------------------------------------------


@dataclass(frozen=True)
class Instrument:
    symbol: str  # Twelve Data symbol, e.g. "BRK.B", "XAU/USD"
    ticker: str  # KUBER ticker, e.g. "BRK.B", "XAUUSD"
    asset_class: AssetClass
    market: Market | None
    name: str
    currency: str = "USD"
    country: str | None = None
    region: str | None = None


# ISO3 -> (ISO2, region), for the countries in kuber_core.geo.COUNTRY_ETFS.
_ISO: Final[dict[str, tuple[str, str]]] = {
    "USA": ("US", "Americas"),
    "CAN": ("CA", "Americas"),
    "MEX": ("MX", "Americas"),
    "BRA": ("BR", "Americas"),
    "ARG": ("AR", "Americas"),
    "CHL": ("CL", "Americas"),
    "PER": ("PE", "Americas"),
    "IND": ("IN", "Asia-Pacific"),
    "CHN": ("CN", "Asia-Pacific"),
    "JPN": ("JP", "Asia-Pacific"),
    "AUS": ("AU", "Asia-Pacific"),
    "NZL": ("NZ", "Asia-Pacific"),
    "KOR": ("KR", "Asia-Pacific"),
    "TWN": ("TW", "Asia-Pacific"),
    "HKG": ("HK", "Asia-Pacific"),
    "SGP": ("SG", "Asia-Pacific"),
    "MYS": ("MY", "Asia-Pacific"),
    "IDN": ("ID", "Asia-Pacific"),
    "PHL": ("PH", "Asia-Pacific"),
    "THA": ("TH", "Asia-Pacific"),
    "VNM": ("VN", "Asia-Pacific"),
    "DEU": ("DE", "EMEA"),
    "GBR": ("GB", "EMEA"),
    "FRA": ("FR", "EMEA"),
    "ITA": ("IT", "EMEA"),
    "ESP": ("ES", "EMEA"),
    "NLD": ("NL", "EMEA"),
    "CHE": ("CH", "EMEA"),
    "SWE": ("SE", "EMEA"),
    "BEL": ("BE", "EMEA"),
    "AUT": ("AT", "EMEA"),
    "DNK": ("DK", "EMEA"),
    "FIN": ("FI", "EMEA"),
    "NOR": ("NO", "EMEA"),
    "IRL": ("IE", "EMEA"),
    "POL": ("PL", "EMEA"),
    "GRC": ("GR", "EMEA"),
    "TUR": ("TR", "EMEA"),
    "ISR": ("IL", "EMEA"),
    "ZAF": ("ZA", "EMEA"),
    "SAU": ("SA", "EMEA"),
    "ARE": ("AE", "EMEA"),
    "QAT": ("QA", "EMEA"),
}

# Fund names that are not "iShares <index> ETF".
_ETF_NAMES: Final[dict[str, str]] = {
    "SPY": "SPDR S&P 500 ETF Trust",
    "QQQ": "Invesco QQQ Trust (Nasdaq-100)",
    "DIA": "SPDR Dow Jones Industrial Average ETF Trust",
    "IWM": "iShares Russell 2000 ETF",
    "VNM": "VanEck Vietnam ETF",
    "ARGT": "Global X MSCI Argentina ETF",
    "GREK": "Global X MSCI Greece ETF",
    "NORW": "Global X MSCI Norway ETF",
    "EPU": "iShares MSCI Peru and Global Exposure ETF",
}

US_STOCKS: Final[dict[str, str]] = {
    "AAPL": "Apple Inc.",
    "MSFT": "Microsoft Corp",
    "NVDA": "NVIDIA Corp",
    "AMZN": "Amazon.com Inc.",
    "GOOGL": "Alphabet Inc. Class A",
    "META": "Meta Platforms Inc.",
    "TSLA": "Tesla Inc.",
    "BRK.B": "Berkshire Hathaway Inc. Class B",
    "JPM": "JPMorgan Chase & Co.",
    "V": "Visa Inc.",
    "MA": "Mastercard Inc.",
    "UNH": "UnitedHealth Group Inc.",
    "XOM": "Exxon Mobil Corp",
    "JNJ": "Johnson & Johnson",
    "PG": "Procter & Gamble Co.",
    "HD": "Home Depot Inc.",
    "COST": "Costco Wholesale Corp",
    "AVGO": "Broadcom Inc.",
    "LLY": "Eli Lilly and Co.",
    "WMT": "Walmart Inc.",
    "BAC": "Bank of America Corp",
    "KO": "Coca-Cola Co.",
    "PEP": "PepsiCo Inc.",
    "ORCL": "Oracle Corp",
    "CRM": "Salesforce Inc.",
    "ADBE": "Adobe Inc.",
    "NFLX": "Netflix Inc.",
    "AMD": "Advanced Micro Devices Inc.",
    "INTC": "Intel Corp",
    "CSCO": "Cisco Systems Inc.",
    "DIS": "Walt Disney Co.",
    "MCD": "McDonald's Corp",
    "NKE": "Nike Inc.",
    "BA": "Boeing Co.",
    "CAT": "Caterpillar Inc.",
    "GS": "Goldman Sachs Group Inc.",
    "IBM": "International Business Machines Corp",
    "QCOM": "Qualcomm Inc.",
    "TXN": "Texas Instruments Inc.",
    "PFE": "Pfizer Inc.",
}

# XAG/USD is "available starting with the Grow plan" (checked 2026-12-16), so gold only.
METALS: Final[tuple[Instrument, ...]] = (
    Instrument("XAU/USD", "XAUUSD", AssetClass.CMDTY, None, "Gold Spot / US Dollar"),
)


def _etf(ticker: str, tracks: str, iso3: str | None) -> Instrument:
    country, region = _ISO.get(iso3 or "", (None, None))
    return Instrument(
        symbol=ticker,
        ticker=ticker,
        asset_class=AssetClass.ETF,
        market=Market.US,
        name=_ETF_NAMES.get(ticker, f"iShares {tracks} ETF"),
        country=country,
        region=region,
    )


def instruments(sets: Iterable[str]) -> list[Instrument]:
    """Instruments for the named sets, in order, de-duplicated by symbol (SPY is in two)."""
    out: dict[str, Instrument] = {}
    for name in sets:
        if name == "country":
            items = [_etf(t, tracks, iso3) for iso3, (t, tracks) in COUNTRY_ETFS.items()]
        elif name == "us_index":
            items = [_etf(t, tracks, "USA") for t, tracks in US_INDEX_ETFS.items()]
        elif name == "us_stocks":
            items = [
                Instrument(t, t, AssetClass.EQUITY, Market.US, n, country="US", region="Americas")
                for t, n in US_STOCKS.items()
            ]
        elif name == "metals":
            items = list(METALS)
        else:
            raise ValueError(f"unknown Twelve Data set {name!r}; choose from {SET_NAMES}")
        for inst in items:
            out.setdefault(inst.symbol, inst)
    return list(out.values())


def security_rows(
    items: Iterable[Instrument], existing: Mapping[str, str]
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Security master rows to upsert, plus symbol -> security_id for every instrument.

    `existing` maps ticker -> security_id for securities already listed on market US (e.g.
    from the SEC master): those ids are reused, never duplicated. Stocks that already exist
    are left untouched; ETFs get their asset class, descriptive name and country/region set.
    """
    rows: list[dict[str, Any]] = []
    ids: dict[str, str] = {}
    for inst in items:
        sid = existing.get(inst.ticker) if inst.market is Market.US else None
        if sid is not None and inst.asset_class is AssetClass.EQUITY:
            ids[inst.symbol] = sid
            continue
        row: dict[str, Any] = {
            "security_id": sid or make_security_id(inst.ticker, _id_class(inst), inst.market),
            "ticker": inst.ticker,
            "market": inst.market.value if inst.market else None,
            "asset_class": inst.asset_class.value,
            "name": inst.name,
            "currency": inst.currency,
            "country": inst.country,
            "region": inst.region,
            "is_active": True,
        }
        if sid is None:  # keep the original provenance of rows we only enrich
            row["source"] = SOURCE
        rows.append(row)
        ids[inst.symbol] = row["security_id"]
    return rows, ids


def _id_class(inst: Instrument) -> AssetClass:
    # US ETFs share the equity id namespace: the SEC master lists some ETFs (SPY, DIA) as
    # equities, and a shared id means a later SEC refresh can never create a duplicate.
    return AssetClass.EQUITY if inst.asset_class is AssetClass.ETF else inst.asset_class


# --- requests ---------------------------------------------------------------------------


class RateLimiter:
    """At most `max_calls` acquisitions in any rolling `period` seconds; sleeps as needed."""

    def __init__(
        self,
        max_calls: int = CALLS_PER_MINUTE,
        period: float = RATE_PERIOD,
        *,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self.max_calls, self.period = max_calls, period
        self.clock, self.sleep = clock, sleep
        self._calls: deque[float] = deque()

    async def acquire(self) -> None:
        while True:
            now = self.clock()
            while self._calls and now - self._calls[0] >= self.period:
                self._calls.popleft()
            if len(self._calls) < self.max_calls:
                self._calls.append(now)
                return
            await self.sleep(self.period - (now - self._calls[0]))


def outputsize_for(last: date | None, today: date, *, full: bool = False) -> int:
    """Bars to request: a full backfill, or just the gap since `last` plus an overlap."""
    if full or last is None:
        return MAX_OUTPUTSIZE
    gap = max((today - last).days, 0)  # calendar days >= trading days, so never too few
    return min(MAX_OUTPUTSIZE, gap + OVERLAP_DAYS)


def check(symbol: str, payload: Any, http_status: int = 200) -> dict[str, Any]:
    """Return the payload, or raise the matching TwelveDataError."""
    if not isinstance(payload, dict):
        raise TwelveDataError(symbol, http_status, "unexpected response body")
    code = payload.get("code")
    code = code if isinstance(code, int) else (http_status if http_status >= 400 else None)
    if payload.get("status") != "error" and code is None:
        return payload
    message = str(payload.get("message") or "no message")
    if code == 429:
        raise TwelveDataRateLimited(symbol, code, message)
    if code == 401:
        raise TwelveDataAuthError(symbol, code, message)
    raise TwelveDataError(symbol, code, message)


def parse(security_id: str, payload: Mapping[str, Any]) -> list[dict[str, Any]]:
    """time_series `values` -> bars_1d rows (unparseable rows skipped, one row per date)."""
    rows: dict[date, dict[str, Any]] = {}
    for v in payload.get("values") or []:
        try:
            day = date.fromisoformat(str(v["datetime"])[:10])
            o, h, lo, c = (float(v[k]) for k in ("open", "high", "low", "close"))
        except (KeyError, TypeError, ValueError):
            continue
        vol = v.get("volume")
        rows[day] = {
            "security_id": security_id,
            "date": day,
            "open": o,
            "high": h,
            "low": lo,
            "close": c,
            "volume": float(vol) if vol not in (None, "") else None,
            "source": SOURCE,
        }
    return [rows[d] for d in sorted(rows)]


async def fetch(
    client: httpx.AsyncClient,
    symbol: str,
    api_key: str,
    outputsize: int,
    limiter: RateLimiter,
    *,
    retries: int = 2,
) -> dict[str, Any]:
    """One time_series call (1 credit). Raises TwelveDataError subclasses on API errors."""
    params: dict[str, str | int] = {
        "symbol": symbol,
        "interval": "1day",
        "outputsize": outputsize,
        "order": "ASC",
    }
    headers = {"Authorization": f"apikey {api_key}"}
    for attempt in range(retries + 1):
        await limiter.acquire()
        try:
            res = await client.get(URL, params=params, headers=headers)
        except httpx.TransportError as exc:
            if attempt == retries:
                raise TwelveDataError(symbol, None, f"network error: {exc!r}") from None
            await asyncio.sleep(2**attempt)
            continue
        try:
            payload = res.json()
        except ValueError:
            raise TwelveDataError(symbol, res.status_code, "non-JSON response") from None
        return check(symbol, payload, res.status_code)
    raise RuntimeError("unreachable")
