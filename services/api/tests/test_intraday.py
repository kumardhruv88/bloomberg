"""Intraday bars (GIP): provider routing, parsing, and the endpoint against mocked upstreams."""

from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from kuber_api.routers.intraday import parse_twelvedata, route_for
from kuber_api.settings import Settings, get_settings

from tests.conftest import AAPL_ID, SEED

TCS_ID = str(SEED[3]["security_id"])
CALLS: list[str] = []


def _upstream(request: httpx.Request) -> httpx.Response:
    CALLS.append(request.url.host)
    if request.url.host == "api.twelvedata.com":
        assert request.headers["Authorization"] == "apikey td-key"
        assert "apikey" not in str(request.url)
        assert request.url.params["symbol"] == "AAPL"
        return httpx.Response(
            200,
            json={
                "status": "ok",
                "values": [
                    {
                        "datetime": "2026-12-16 15:05:00",
                        "open": "101",
                        "high": "102",
                        "low": "100.5",
                        "close": "101.5",
                        "volume": "900",
                    },
                    {
                        "datetime": "2026-12-16 15:00:00",
                        "open": "100",
                        "high": "101",
                        "low": "99.5",
                        "close": "101",
                        "volume": "1200",
                    },
                ],
            },
        )
    return httpx.Response(404)


@pytest.fixture()
def td_client(client: TestClient) -> TestClient:
    app: Any = client.app
    app.dependency_overrides[get_settings] = lambda: Settings(twelvedata_api_key="td-key")
    app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(_upstream))
    CALLS.clear()
    return client


def test_routes_by_asset_class_and_market() -> None:
    crypto = route_for("BTCUSD", None, "crypto")
    assert crypto is not None and (crypto.provider, crypto.symbol) == ("binance", "BTCUSDT")
    us = route_for("AAPL", "US", "equity")
    assert us is not None and us.provider == "twelvedata" and us.timezone == "America/New_York"
    fx = route_for("EURUSD", None, "fx")
    assert fx is not None and fx.symbol == "EUR/USD"
    assert route_for("TCS", "IN", "equity") is None
    assert route_for("NIFTY", None, "index") is None


def test_twelvedata_values_become_oldest_first_utc_bars() -> None:
    bars = parse_twelvedata(
        [
            {
                "datetime": "2026-12-16 15:05:00",
                "open": "1",
                "high": "2",
                "low": "0.5",
                "close": "1.5",
            },
            {"datetime": "2026-12-16 15:00:00", "open": "1", "high": "1", "low": "1", "close": "1"},
        ]
    )
    assert [b["t"] for b in bars] == [1797433200, 1797433500]
    assert bars[0]["v"] is None


def test_endpoint_returns_bars_and_caches(td_client: TestClient) -> None:
    res = td_client.get(f"/v1/securities/{AAPL_ID}/intraday?interval=5min")
    assert res.status_code == 200
    d = res.json()["data"]
    assert d["display"] == "AAPL US" and d["timezone"] == "America/New_York"
    assert [b["c"] for b in d["bars"]] == [101.0, 101.5]
    assert res.json()["meta"]["source"] == "Twelve Data"
    td_client.get(f"/v1/securities/{AAPL_ID}/intraday?interval=5min")
    assert CALLS == ["api.twelvedata.com"]  # second call served from cache


def test_endpoint_errors(td_client: TestClient) -> None:
    res = td_client.get(f"/v1/securities/{TCS_ID}/intraday")
    assert res.status_code == 404 and "crypto, US-listed" in res.json()["detail"]
    assert td_client.get(f"/v1/securities/{AAPL_ID}/intraday?interval=2min").status_code == 422
    app: Any = td_client.app
    app.dependency_overrides[get_settings] = lambda: Settings(twelvedata_api_key=None)
    assert td_client.get(f"/v1/securities/{AAPL_ID}/intraday").status_code == 503
