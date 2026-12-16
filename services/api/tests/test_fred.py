"""FRED series, search and economic calendar against a mocked FRED."""

from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from kuber_api.routers.fred import classify
from kuber_api.settings import Settings, get_settings


def _fred(request: httpx.Request) -> httpx.Response:
    path, q = request.url.path, request.url.params
    if path.endswith("/fred/series"):
        if q["series_id"] == "NOPE":
            return httpx.Response(
                400, json={"error_message": "Bad Request. The series does not exist."}
            )
        return httpx.Response(
            200,
            json={
                "seriess": [
                    {
                        "id": q["series_id"],
                        "title": "Unemployment Rate",
                        "units": "Percent",
                        "frequency": "Monthly",
                        "seasonal_adjustment_short": "SA",
                        "last_updated": "2026-12-05",
                        "notes": "From the CPS.",
                    }
                ]
            },
        )
    if path.endswith("/series/observations"):
        if q["series_id"] == "NOPE":
            return httpx.Response(400, json={"error_message": "Bad Request."})
        return httpx.Response(
            200,
            json={
                "observations": [
                    {"date": "2026-09-01", "value": "4.3"},
                    {"date": "2026-10-01", "value": "."},
                    {"date": "2026-11-01", "value": "4.4"},
                ]
            },
        )
    if path.endswith("/series/search"):
        return httpx.Response(
            200,
            json={
                "seriess": [
                    {
                        "id": "UNRATE",
                        "title": "Unemployment Rate",
                        "units": "Percent",
                        "frequency": "Monthly",
                        "observation_end": "2026-11-01",
                        "popularity": 95,
                    }
                ]
            },
        )
    if path.endswith("/releases/dates"):
        return httpx.Response(
            200,
            json={
                "release_dates": [
                    {
                        "release_id": 50,
                        "release_name": "Employment Situation",
                        "date": "2026-12-05",
                    },
                    {
                        "release_id": 50,
                        "release_name": "Employment Situation",
                        "date": "2026-12-05",
                    },
                    {
                        "release_id": 10,
                        "release_name": "Consumer Price Index",
                        "date": "2026-12-10",
                    },
                    {"release_id": 999, "release_name": "Obscure Survey", "date": "2026-12-11"},
                    {"release_id": 101, "release_name": "FOMC Press Release", "date": "2026-12-11"},
                ]
            },
        )
    return httpx.Response(404)


@pytest.fixture()
def fred_client(client: TestClient) -> TestClient:
    app: Any = client.app
    app.dependency_overrides[get_settings] = lambda: Settings(fred_api_key="test-key")
    app.state.http = httpx.AsyncClient(transport=httpx.MockTransport(_fred))
    return client


def test_series_with_metadata_and_gaps_dropped(fred_client: TestClient) -> None:
    res = fred_client.get("/v1/fred/series/unrate")
    assert res.status_code == 200
    d = res.json()["data"]
    assert d["id"] == "UNRATE" and d["title"] == "Unemployment Rate"
    assert d["dates"] == ["2026-09-01", "2026-11-01"]
    assert d["values"] == [4.3, 4.4]
    assert res.json()["meta"]["as_of"] == "2026-11-01"


def test_series_errors(fred_client: TestClient) -> None:
    assert fred_client.get("/v1/fred/series/NOPE").status_code == 404
    assert fred_client.get("/v1/fred/series/bad id!").status_code in (404, 422)
    assert fred_client.get("/v1/fred/series/UNRATE?units=zzz").status_code == 422


def test_needs_a_key(client: TestClient) -> None:
    app: Any = client.app
    app.dependency_overrides[get_settings] = lambda: Settings(fred_api_key=None)
    assert client.get("/v1/fred/series/UNRATE").status_code == 503


def test_search(fred_client: TestClient) -> None:
    d = fred_client.get("/v1/fred/search?q=unemployment").json()["data"]
    assert d[0]["id"] == "UNRATE"


def test_calendar_dedupes_rates_and_adds_headlines(fred_client: TestClient) -> None:
    res = fred_client.get("/v1/calendar/economic?from=2026-12-01&to=2026-12-20")
    assert res.status_code == 200
    rows = res.json()["data"]
    assert [r["name"] for r in rows] == [
        "Employment Situation",
        "Consumer Price Index",
        "Obscure Survey",
    ]
    assert rows[0]["importance"] == 3 and rows[2]["importance"] == 1
    assert rows[0]["headline"]["series_id"] == "PAYEMS"
    assert rows[0]["headline"]["value"] == 4.4  # mocked observations
    high = fred_client.get("/v1/calendar/economic?from=2026-12-01&to=2026-12-20&min_importance=3")
    assert len(high.json()["data"]) == 2


def test_calendar_window_limit(fred_client: TestClient) -> None:
    assert fred_client.get("/v1/calendar/economic?from=2026-01-01&to=2026-12-01").status_code == 422


def test_classify() -> None:
    assert classify(10)[0] == 3
    assert classify(291) == (2, None)
    assert classify(345) == (1, None)  # Research CPI is not the headline CPI
