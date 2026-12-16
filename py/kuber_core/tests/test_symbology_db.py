from datetime import date

import pytest
from kuber_core import AssetClass, Market, Security
from kuber_core.db import bars_1d, init_db, make_engine, securities, upsert
from kuber_core.symbology import display_ticker, make_security_id
from sqlalchemy import func, select


def test_security_id_is_stable_and_valid() -> None:
    a = make_security_id("aapl", AssetClass.EQUITY, Market.US)
    assert a == make_security_id("AAPL ", AssetClass.EQUITY, Market.US)
    assert a != make_security_id("AAPL", AssetClass.EQUITY, Market.IN)
    assert a != make_security_id("AAPL", AssetClass.ETF, Market.US)
    # Must satisfy the canonical model's pattern.
    Security(security_id=a, ticker="AAPL", asset_class=AssetClass.EQUITY, name="x", currency="USD")


def test_display_ticker() -> None:
    assert display_ticker("TCS", Market.IN) == "TCS IN"
    assert display_ticker("BTCUSD", None) == "BTCUSD"


@pytest.mark.asyncio
async def test_upsert_inserts_then_updates() -> None:
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    await init_db(engine)
    sid = make_security_id("AAPL", AssetClass.EQUITY, Market.US)
    row = {
        "security_id": sid,
        "ticker": "AAPL",
        "market": "US",
        "asset_class": "equity",
        "name": "Apple",
        "currency": "USD",
        "is_active": True,
        "source": "test",
    }
    async with engine.begin() as conn:
        await upsert(conn, securities, [row])
        await upsert(conn, securities, [{**row, "name": "Apple Inc."}])
        names = (await conn.execute(select(securities.c.name))).scalars().all()
        assert names == ["Apple Inc."]

        bars = [
            {
                "security_id": sid,
                "date": date(2026, 12, d),
                "open": 1,
                "high": 2,
                "low": 1,
                "close": 2,
                "volume": 10,
                "source": "t",
            }
            for d in range(1, 11)
        ]
        assert await upsert(conn, bars_1d, bars, chunk=3) == 10
        count = (await conn.execute(select(func.count()).select_from(bars_1d))).scalar_one()
        assert count == 10
    await engine.dispose()


@pytest.mark.asyncio
async def test_upsert_handles_rows_with_different_columns() -> None:
    engine = make_engine("sqlite+aiosqlite:///:memory:")
    await init_db(engine)
    base = {"asset_class": "index", "currency": "USD", "is_active": True, "source": "t"}
    rows = [
        {
            **base,
            "security_id": "KUBAAAAAAAAA",
            "ticker": "SPX",
            "name": "S&P",
            "region": "Americas",
        },
        {**base, "security_id": "KUBBBBBBBBBB", "ticker": "EURUSD", "name": "EUR/USD"},
    ]
    async with engine.begin() as conn:
        assert await upsert(conn, securities, rows) == 2
        # Updating without "region" must not wipe the stored value.
        await upsert(conn, securities, [{k: v for k, v in rows[0].items() if k != "region"}])
        region = (
            await conn.execute(select(securities.c.region).where(securities.c.ticker == "SPX"))
        ).scalar_one()
    assert region == "Americas"
    await engine.dispose()
