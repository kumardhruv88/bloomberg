from fastapi.testclient import TestClient

from tests.conftest import AAPL_ID


def test_closes_returns_series_per_symbol(client: TestClient) -> None:
    res = client.get("/v1/closes", params={"symbols": "AAPL,TCS IN,NIFTY", "days": 30})
    assert res.status_code == 200
    data = res.json()["data"]
    assert [s["display"] for s in data] == ["AAPL US", "TCS IN", "NIFTY"]
    aapl = data[0]
    assert aapl["security_id"] == AAPL_ID
    assert aapl["closes"] == [101.0, 100.0, 105.0]
    assert aapl["dates"] == ["2026-12-11", "2026-12-14", "2026-12-15"]
    assert data[2]["closes"] == []  # known security, no prices


def test_closes_window(client: TestClient) -> None:
    data = client.get("/v1/closes", params={"symbols": "AAPL", "days": 5}).json()["data"]
    assert data[0]["dates"] == ["2026-12-11", "2026-12-14", "2026-12-15"]
    assert client.get("/v1/closes", params={"symbols": "AAPL", "days": 2}).status_code == 422


def test_status_reports_coverage(client: TestClient) -> None:
    res = client.get("/v1/status")
    assert res.status_code == 200
    body = res.json()["data"]
    sources = {c["source"]: c for c in body["coverage"]}
    assert sources["Test feed"]["bars"] == 3 and sources["Test feed"]["last"] == "2026-12-15"
    assert body["securities_by_class"]["equity"] >= 3
    assert body["runs"] == []
