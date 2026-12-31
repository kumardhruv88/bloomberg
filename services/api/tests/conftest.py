import asyncio
from collections.abc import Iterator
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from kuber_api.main import create_app
from kuber_core import AssetClass, Market
from kuber_core.db import (
    bars_1d,
    countries,
    country_indicators,
    init_db,
    make_engine,
    securities,
    upsert,
)
from kuber_core.symbology import make_security_id


def _sec(
    ticker: str, name: str, cls: AssetClass, market: Market | None, **kw: object
) -> dict[str, object]:
    return {
        "security_id": make_security_id(ticker, cls, market),
        "ticker": ticker,
        "market": market.value if market else None,
        "asset_class": cls.value,
        "name": name,
        "exchange": kw.pop("exchange", "NASDAQ"),
        "currency": kw.pop("currency", "USD"),
        "is_active": True,
        "source": kw.pop("source", "SEC EDGAR"),
        **kw,
    }


SEED = [
    _sec("AAPL", "Apple Inc.", AssetClass.EQUITY, Market.US, cik=320193),
    _sec("APLE", "Apple Hospitality REIT, Inc.", AssetClass.EQUITY, Market.US, exchange="NYSE"),
    _sec("AAP", "Advance Auto Parts Inc", AssetClass.EQUITY, Market.US, exchange="NYSE"),
    _sec(
        "TCS",
        "Tata Consultancy Services Limited",
        AssetClass.EQUITY,
        Market.IN,
        exchange="NSE",
        currency="INR",
        source="NSE",
        isin="INE467B01029",
    ),
    _sec(
        "INFY",
        "Infosys Limited",
        AssetClass.EQUITY,
        Market.IN,
        exchange="NSE",
        currency="INR",
        source="NSE",
    ),
    _sec(
        "NIFTY",
        "NIFTY 50 Index",
        AssetClass.INDEX,
        None,
        exchange="INDEX",
        currency="INR",
        source="KUBER reference",
        region="Asia-Pacific",
    ),
]


AAPL_ID = str(SEED[0]["security_id"])
BARS = [
    {
        "security_id": AAPL_ID,
        "date": date(2026, 12, d),
        "open": o,
        "high": o + 2,
        "low": o - 2,
        "close": c,
        "volume": 1000.0,
        "source": "Test feed",
    }
    for d, o, c in [(11, 100.0, 101.0), (14, 101.0, 100.0), (15, 100.0, 105.0)]
]
TCS_ID = str(SEED[3]["security_id"])
INFY_ID = str(SEED[4]["security_id"])


def _in_bar(sid: str, d: int, close: float, volume: float) -> dict[str, object]:
    return {
        "security_id": sid,
        "date": date(2026, 12, d),
        "open": close,
        "high": close + 5,
        "low": close - 5,
        "close": close,
        "volume": volume,
        "source": "NSE",
    }


# TCS +2% on light volume, INFY -5% on heavy volume.
IN_BARS = [
    _in_bar(TCS_ID, 14, 3000.0, 10.0),
    _in_bar(TCS_ID, 15, 3060.0, 10.0),
    _in_bar(INFY_ID, 14, 1500.0, 9000.0),
    _in_bar(INFY_ID, 15, 1425.0, 9000.0),
]


COUNTRIES = [
    {
        "iso3": "IND",
        "iso2": "IN",
        "name": "India",
        "region": "South Asia",
        "income_level": "Lower middle income",
        "capital": "New Delhi",
        "source": "World Bank",
    },
    {
        "iso3": "NOR",
        "iso2": "NO",
        "name": "Norway",
        "region": "Europe & Central Asia",
        "income_level": "High income",
        "capital": "Oslo",
        "source": "World Bank",
    },
]
COUNTRY_VALUES = [
    {"iso3": "IND", "indicator": "gdp_growth", "year": 2023, "value": 8.2},
    {"iso3": "IND", "indicator": "gdp_growth", "year": 2024, "value": 6.5},
    {"iso3": "IND", "indicator": "inflation", "year": 2024, "value": 4.9},
    {"iso3": "NOR", "indicator": "gdp_growth", "year": 2024, "value": 2.1},
]


@pytest.fixture(autouse=True)
def _no_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    """Agents wait for real quotas to refill; scripted models never do."""
    monkeypatch.setattr("kuber_api.advisor.orchestrator.PATIENCE", 0.0)


@pytest.fixture()
def client(tmp_path: Path) -> Iterator[TestClient]:
    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 'api.db').as_posix()}")

    async def seed() -> None:
        await init_db(engine)
        async with engine.begin() as conn:
            await upsert(conn, securities, SEED)
            await upsert(conn, bars_1d, BARS + IN_BARS)
            await upsert(conn, countries, COUNTRIES)
            await upsert(conn, country_indicators, COUNTRY_VALUES)

    asyncio.run(seed())
    with TestClient(create_app(engine), raise_server_exceptions=False) as c:
        yield c
    asyncio.run(engine.dispose())
