import asyncio
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from kuber_api.main import create_app
from kuber_core import AssetClass, Market
from kuber_core.db import init_db, make_engine, securities, upsert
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


@pytest.fixture()
def client(tmp_path: Path) -> Iterator[TestClient]:
    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 'api.db').as_posix()}")

    async def seed() -> None:
        await init_db(engine)
        async with engine.begin() as conn:
            await upsert(conn, securities, SEED)

    asyncio.run(seed())
    with TestClient(create_app(engine), raise_server_exceptions=False) as c:
        yield c
    asyncio.run(engine.dispose())
