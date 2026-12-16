from datetime import date
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from kuber_api.routers.screener import compute_row

from tests.conftest import INFY_ID, TCS_ID


def _bar(d: date, close: float, volume: float = 100.0) -> SimpleNamespace:
    return SimpleNamespace(date=d, high=close + 1, low=close - 1, close=close, volume=volume)


def test_compute_row_returns_and_ranges() -> None:
    bars = [_bar(date(2026, 1, 1 + i), 100.0 + i) for i in range(28)]  # Jan 1..28
    row = compute_row(bars)
    assert row is not None
    assert row["last"] == 127.0
    assert row["chg_1d"] == pytest.approx(127 / 126 - 1)
    assert row["ret_1w"] == pytest.approx(127 / 120 - 1)  # from Jan 21
    assert row["ret_1m"] is not None and row["ret_1y"] is not None  # window start = first bar
    assert row["high_52w"] == 128.0 and row["low_52w"] == 99.0
    assert row["sma50_gap"] is None  # fewer than 50 bars
    assert row["rsi14"] == 100.0  # only gains
    assert compute_row(bars[:1]) is None


def test_snapshot_endpoint(client: TestClient) -> None:
    body = client.get("/v1/snapshot", params={"market": "IN"}).json()
    rows = {r["security_id"]: r for r in body["data"]["rows"]}
    assert set(rows) == {TCS_ID, INFY_ID}
    assert rows[TCS_ID]["chg_1d"] == pytest.approx(0.02)
    assert rows[INFY_ID]["traded_value"] == pytest.approx(1425.0 * 9000)
    assert body["data"]["as_of"] == "2026-12-15"
    # Cached: second call identical.
    assert client.get("/v1/snapshot").json()["data"] == body["data"]


def test_snapshot_empty_market(client: TestClient) -> None:
    body = client.get("/v1/snapshot", params={"market": "GB"}).json()
    assert body["data"]["rows"] == [] and "No equity prices" in body["meta"]["note"]
