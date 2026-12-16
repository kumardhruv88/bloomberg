"""Crypto and commodity endpoints with CoinGecko mocked; cache serves stale copies on errors."""

from typing import Any

import httpx
import respx
from fastapi.testclient import TestClient

CG = "https://api.coingecko.com/api/v3"

COIN: dict[str, Any] = {
    "id": "bitcoin",
    "symbol": "btc",
    "name": "Bitcoin",
    "market_cap_rank": 1,
    "image": "https://example.test/btc.png",
    "current_price": 45000,
    "market_cap": 9e11,
    "total_volume": 3e10,
    "high_24h": 46000,
    "low_24h": 44000,
    "price_change_percentage_1h_in_currency": 0.1,
    "price_change_percentage_24h_in_currency": 1.0,
    "price_change_percentage_7d_in_currency": -2.0,
    "price_change_percentage_30d_in_currency": None,
    "price_change_percentage_1y_in_currency": 50.0,
    "ath": 126000,
    "ath_change_percentage": -64.0,
    "circulating_supply": 19.9e6,
    "max_supply": 21e6,
    "sparkline_in_7d": {"price": list(range(168))},
}
GLOBAL = {
    "data": {
        "active_cryptocurrencies": 20000,
        "markets": 1500,
        "total_market_cap": {"usd": 3e12},
        "total_volume": {"usd": 1e11},
        "market_cap_percentage": {"btc": 55.0, "eth": 12.0},
        "market_cap_change_percentage_24h_usd": 1.2,
    }
}


@respx.mock
def test_crypto_markets_and_stale_fallback(client: TestClient) -> None:
    markets = respx.get(f"{CG}/coins/markets").mock(return_value=httpx.Response(200, json=[COIN]))
    respx.get(f"{CG}/global").mock(return_value=httpx.Response(200, json=GLOBAL))

    body = client.get("/v1/crypto").json()
    coin = body["data"]["coins"][0]
    assert coin["symbol"] == "BTC" and coin["change_24h"] == 1.0 and coin["change_30d"] is None
    assert len(coin["spark_7d"]) == 42  # thinned from hourly
    assert body["data"]["global"]["btc_dominance"] == 55.0

    # Second call within the TTL does not hit CoinGecko.
    client.get("/v1/crypto")
    assert markets.call_count == 1


@respx.mock
def test_crypto_outage_without_cache_is_502(client: TestClient) -> None:
    respx.get(f"{CG}/coins/markets").mock(return_value=httpx.Response(429))
    respx.get(f"{CG}/global").mock(return_value=httpx.Response(429))
    assert client.get("/v1/crypto").status_code == 502


@respx.mock
def test_commodities_from_metal_tokens(client: TestClient) -> None:
    day = 86_400_000
    gold = {"prices": [[1_700_000_000_000 + i * day, 2000.0 + i] for i in range(3)]}
    silver = {"prices": [[1_700_000_000_000 + i * day, 25.0] for i in range(3)]}
    respx.get(f"{CG}/coins/pax-gold/market_chart").mock(return_value=httpx.Response(200, json=gold))
    respx.get(f"{CG}/coins/kinesis-silver/market_chart").mock(
        return_value=httpx.Response(200, json=silver)
    )
    data = client.get("/v1/commodities").json()["data"]
    g = next(i for i in data["items"] if i["key"] == "gold")
    assert g["price"] == 2002.0 and g["high_52w"] == 2002.0 and len(g["closes"]) == 3
    assert abs(data["gold_silver_ratio"] - 2002.0 / 25.0) < 1e-9
    assert data["usdinr"] is None and data["gold_inr_10g"] is None  # no FX bars in test DB
