from fastapi.testclient import TestClient
from kuber_core import AssetClass, Market
from kuber_core.symbology import make_security_id


def test_search_ranks_exact_ticker_first(client: TestClient) -> None:
    res = client.get("/v1/search", params={"q": "AAP"})
    assert res.status_code == 200
    body = res.json()
    assert [s["ticker"] for s in body["data"]][:2] == ["AAP", "AAPL"]
    assert body["meta"]["source"]


def test_search_by_name(client: TestClient) -> None:
    tickers = [s["ticker"] for s in client.get("/v1/search", params={"q": "apple"}).json()["data"]]
    assert set(tickers) == {"AAPL", "APLE"}


def test_search_with_market_notation(client: TestClient) -> None:
    data = client.get("/v1/search", params={"q": "TCS IN"}).json()["data"]
    assert data[0]["display"] == "TCS IN"
    assert data[0]["currency"] == "INR"


def test_search_filters_and_validation(client: TestClient) -> None:
    data = client.get("/v1/search", params={"q": "N", "asset_class": "index"}).json()["data"]
    assert [s["ticker"] for s in data] == ["NIFTY"]
    assert client.get("/v1/search", params={"q": "x", "asset_class": "bogus"}).status_code == 422
    assert client.get("/v1/search").status_code == 422


def test_resolve_and_get(client: TestClient) -> None:
    res = client.get("/v1/securities/resolve", params={"ticker": "tcs", "market": "IN"})
    assert res.status_code == 200
    sid = res.json()["data"]["security_id"]
    assert sid == make_security_id("TCS", AssetClass.EQUITY, Market.IN)

    detail = client.get(f"/v1/securities/{sid}").json()["data"]
    assert detail["isin"] == "INE467B01029"


def test_not_found_is_problem_json(client: TestClient) -> None:
    res = client.get("/v1/securities/resolve", params={"ticker": "NOPE"})
    assert res.status_code == 404
    assert res.headers["content-type"].startswith("application/problem+json")
    assert client.get("/v1/securities/KUBXXXXXXXXX").status_code == 404
