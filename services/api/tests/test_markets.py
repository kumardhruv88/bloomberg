import pytest
from fastapi.testclient import TestClient
from kuber_api.routers.markets import parse_symbols

from tests.conftest import AAPL_ID, INFY_ID, TCS_ID


def test_parse_symbols() -> None:
    assert parse_symbols(" reliance in, NIFTY ,,AAPL US") == [
        ("RELIANCE", "IN"),
        ("NIFTY", None),
        ("AAPL", "US"),
    ]


def test_monitor_rows_in_request_order(client: TestClient) -> None:
    res = client.get("/v1/monitor", params={"symbols": "TCS IN,AAPL,NIFTY,NOPE"})
    assert res.status_code == 200
    rows = res.json()["data"]
    assert [r["display"] for r in rows] == ["TCS IN", "AAPL US", "NIFTY"]

    aapl = rows[1]
    assert aapl["security_id"] == AAPL_ID
    assert aapl["last"] == 105.0 and aapl["prev_close"] == 100.0
    assert aapl["change_pct"] == pytest.approx(0.05)
    assert aapl["high52"] == 103.0 and aapl["low52"] == 98.0
    assert aapl["spark"] == [101.0, 100.0, 105.0]

    nifty = rows[2]  # known security without prices: listed, values null
    assert nifty["last"] is None and nifty["spark"] == []


def test_monitor_requires_symbols(client: TestClient) -> None:
    assert client.get("/v1/monitor", params={"symbols": " , "}).status_code == 422


@pytest.mark.parametrize(
    ("sort", "expected"),
    [("gainers", [TCS_ID, INFY_ID]), ("losers", [INFY_ID, TCS_ID]), ("active", [INFY_ID, TCS_ID])],
)
def test_movers_sorting(client: TestClient, sort: str, expected: list[str]) -> None:
    res = client.get("/v1/movers", params={"market": "IN", "sort": sort})
    assert res.status_code == 200
    body = res.json()
    assert [r["security_id"] for r in body["data"]] == expected
    assert "2 IN equities" in body["meta"]["note"]


def test_movers_min_value_filters_illiquid(client: TestClient) -> None:
    res = client.get("/v1/movers", params={"market": "IN", "min_value": 1_000_000})
    assert [r["security_id"] for r in res.json()["data"]] == [INFY_ID]


def test_movers_market_without_prices(client: TestClient) -> None:
    body = client.get("/v1/movers", params={"market": "GB"}).json()
    assert body["data"] == []
    assert "No equity prices" in body["meta"]["note"]
