import pytest
from fastapi.testclient import TestClient

from tests.conftest import AAPL_ID, SEED

NIFTY_ID = str(SEED[-1]["security_id"])


def test_bars_oldest_first_with_meta(client: TestClient) -> None:
    body = client.get(f"/v1/securities/{AAPL_ID}/bars").json()
    assert [b["date"] for b in body["data"]] == ["2026-12-11", "2026-12-14", "2026-12-15"]
    assert body["meta"]["source"] == "Test feed"
    assert body["meta"]["as_of"] == "2026-12-15"
    assert body["meta"]["note"] == "End-of-day data"


def test_bars_limit_and_range(client: TestClient) -> None:
    latest = client.get(f"/v1/securities/{AAPL_ID}/bars", params={"limit": 1}).json()["data"]
    assert [b["date"] for b in latest] == ["2026-12-15"]
    ranged = client.get(
        f"/v1/securities/{AAPL_ID}/bars", params={"start": "2026-12-12", "end": "2026-12-14"}
    ).json()["data"]
    assert [b["date"] for b in ranged] == ["2026-12-14"]


def test_bars_empty_and_unknown(client: TestClient) -> None:
    empty = client.get(f"/v1/securities/{NIFTY_ID}/bars").json()
    assert empty["data"] == []
    assert "No price history" in empty["meta"]["note"]
    assert client.get("/v1/securities/KUBXXXXXXXXX/bars").status_code == 404


def test_quotes_change_from_previous_close(client: TestClient) -> None:
    body = client.get("/v1/quotes", params={"ids": f"{AAPL_ID},{NIFTY_ID},KUBXXXXXXXXX"}).json()
    assert len(body["data"]) == 1  # NIFTY has no bars, unknown id ignored
    q = body["data"][0]
    assert q["display"] == "AAPL US"
    assert (q["last"], q["prev_close"], q["change"]) == (105.0, 100.0, 5.0)
    assert q["change_pct"] == pytest.approx(0.05)
    assert q["as_of"] == "2026-12-15"


def test_quotes_requires_ids(client: TestClient) -> None:
    assert client.get("/v1/quotes", params={"ids": " , "}).status_code == 422
