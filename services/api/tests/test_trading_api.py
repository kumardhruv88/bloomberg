import asyncio
import math
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from kuber_api.routers.trading import triggered
from kuber_api.settings import get_settings
from kuber_core import AssetClass, Market
from kuber_core.db import bars_1d, index_members, securities, upsert
from kuber_core.symbology import make_security_id

TODAY = datetime.now(UTC).date()


def _sec(ticker: str, cls: AssetClass, market: Market | None, ccy: str) -> dict[str, Any]:
    return {
        "security_id": make_security_id(ticker, cls, market),
        "ticker": ticker,
        "market": market.value if market else None,
        "asset_class": cls.value,
        "name": f"{ticker} Ltd",
        "exchange": "X",
        "currency": ccy,
        "is_active": True,
        "source": "Test",
    }


def _bars(sid: str, k: int, n: int = 420) -> list[dict[str, Any]]:
    out = []
    for i in range(n):
        c = 100 * math.exp((0.0002 * (k - 2)) * i + 0.01 * math.sin(i * (1 + k / 7)))
        out.append(
            {
                "security_id": sid,
                "date": TODAY - timedelta(days=n - 1 - i),
                "open": c,
                "high": c * 1.01,
                "low": c * 0.99,
                "close": c,
                "volume": 1e6,
                "source": "Test",
            }
        )
    return out


@pytest.fixture()
def desk(client: TestClient) -> Iterator[TestClient]:
    cfg = get_settings().model_copy(
        update={"twelvedata_api_key": None, "finnhub_api_key": None, "india_paper_trading": False}
    )
    app: Any = client.app
    app.dependency_overrides[get_settings] = lambda: cfg

    async def seed() -> None:
        us = [_sec(f"US{c}", AssetClass.EQUITY, Market.US, "USD") for c in "ABCDEFG"]
        ind = [_sec(f"IN{c}", AssetClass.EQUITY, Market.IN, "INR") for c in "ABCDEF"]
        async with app.state.engine.begin() as conn:
            await upsert(conn, securities, us + ind)
            for k, s in enumerate(us + ind):
                await upsert(conn, bars_1d, _bars(s["security_id"], k % 7))
            await upsert(
                conn,
                index_members,
                [{"index_code": "NIFTYTOTAL", "security_id": s["security_id"]} for s in ind],
            )

    asyncio.run(seed())
    yield client


def test_ideas_are_ranked_and_rated_for_us_only(desk: TestClient) -> None:
    us = desk.get("/v1/trading/ideas?group=us_stocks").json()["data"]
    assert us["count"] == 7 and us["rated"]
    scores = [i["score"] for i in us["items"]]
    assert scores == sorted(scores, reverse=True)
    assert us["items"][0]["view"] is not None
    india = desk.get("/v1/trading/ideas?group=india_stocks").json()
    assert india["data"]["count"] == 6 and not india["data"]["rated"]
    assert all(i["view"] is None for i in india["data"]["items"])
    assert date.fromisoformat(india["meta"]["as_of"]) <= TODAY - timedelta(days=30)


def test_indian_prices_are_never_newer_than_the_lag(desk: TestClient) -> None:
    limit = TODAY - timedelta(days=30)
    sig = desk.get("/v1/trading/signal?symbol=INA IN").json()["data"]
    assert sig["lagged"] and sig["view"] is None and sig["plan"] is None
    assert max(date.fromisoformat(d) for d in sig["dates"]) <= limit
    chain = desk.get("/v1/trading/options/chain?symbol=INA IN").json()
    assert date.fromisoformat(chain["meta"]["as_of"]) <= limit
    marked = desk.post("/v1/trading/mark", json={"positions": [{"symbol": "INA IN"}]}).json()
    assert marked["data"][0]["price"] == pytest.approx(sig["last_close"])


def test_indian_orders_are_off_by_default(desk: TestClient) -> None:
    order = {"symbol": "INA IN", "side": "buy", "quantity": 1, "cash": 1e6}
    assert desk.post("/v1/trading/order", json=order).status_code == 403
    markets = desk.get("/v1/trading/markets").json()["data"]
    paper = {m["code"]: m["paper"] for m in markets}
    assert paper["US"] and not paper["IN"]


def test_signal_explains_itself(desk: TestClient) -> None:
    d = desk.get("/v1/trading/signal?symbol=USG US&account=50000").json()["data"]
    assert d["ranked_against"] == 6
    assert set(d["contributions"]) == set(d["weights"])
    assert d["plan"]["value"] <= 5000 + 1e-6
    assert desk.get("/v1/trading/signal?symbol=AAPL US").status_code == 404  # three bars only
    assert desk.get("/v1/trading/signal?symbol=NOPE US").status_code == 404


def order(desk: TestClient, **kw: Any) -> dict[str, Any]:
    body = {"symbol": "USG US", "side": "buy", "quantity": 10, "cash": 100_000, **kw}
    res = desk.post("/v1/trading/order", json=body)
    assert res.status_code == 200, res.text
    return res.json()["data"]  # type: ignore[no-any-return]


def test_orders_fill_wait_or_are_rejected(desk: TestClient) -> None:
    buy = order(desk)
    assert buy["status"] == "filled" and buy["fill_price"] > buy["price"]
    assert buy["cash_change"] == pytest.approx(-(buy["gross"] + buy["fee_total"]))
    sell = order(desk, side="sell", held=10)
    assert sell["status"] == "filled" and sell["fill_price"] < sell["price"]
    assert order(desk, side="sell", held=5)["status"] == "rejected"
    assert order(desk, cash=10)["status"] == "rejected"
    assert "5%" in order(desk, quantity=60_000, cash=1e9)["reason"]
    low = order(desk, order_type="limit", trigger=buy["price"] * 0.9)
    assert low["status"] == "waiting"
    high = order(desk, order_type="limit", trigger=buy["price"] * 1.1)
    assert high["status"] == "filled" and high["fill_price"] <= buy["price"] * 1.1


def test_triggers() -> None:
    assert triggered("sell", "stop", 95, 94) and not triggered("sell", "stop", 95, 96)
    assert triggered("buy", "stop", 105, 106) and not triggered("buy", "stop", 105, 104)
    assert triggered("sell", "limit", 105, 106)


def test_bad_orders_are_refused(desk: TestClient) -> None:
    base = {"symbol": "USG US", "side": "buy", "quantity": 1, "cash": 100}
    for bad in ({"quantity": 1.5}, {"quantity": -1}, {"order_type": "limit"}, {"symbol": "NIFTY"}):
        assert desk.post("/v1/trading/order", json={**base, **bad}).status_code in (403, 422)


def test_option_chain_strategy_and_order_agree(desk: TestClient) -> None:
    chain = desk.get("/v1/trading/options/chain?symbol=USG US").json()["data"]
    assert chain["multiplier"] == 100 and len(chain["expiries"]) == 6
    deltas = [r["call"]["delta"] for r in chain["rows"]]
    assert deltas == sorted(deltas, reverse=True)
    atm = min(chain["rows"], key=lambda r: abs(r["strike"] - chain["spot"]))
    body = {
        "symbol": "USG US",
        "expiry": chain["expiry"],
        "legs": [{"kind": "call", "side": "buy", "strike": atm["strike"]}],
    }
    strat = desk.post("/v1/trading/options/strategy", json=body).json()["data"]
    assert strat["max_profit"] is None
    assert strat["max_loss"] == pytest.approx(-100 * atm["call"]["ask"], rel=1e-3)
    contract = {"kind": "call", "strike": atm["strike"], "expiry": chain["expiry"]}
    fill = order(desk, quantity=2, option=contract)
    assert fill["status"] == "filled" and fill["units"] == 200
    assert fill["fill_price"] == pytest.approx(atm["call"]["ask"], rel=1e-3)
    past = {**contract, "expiry": (TODAY - timedelta(days=3)).isoformat()}
    marks = desk.post(
        "/v1/trading/mark",
        json={"positions": [{"symbol": "USG US", "option": past}, {"symbol": "NOPE US"}]},
    ).json()["data"]
    assert marks[0]["expired"] and marks[1]["price"] is None
