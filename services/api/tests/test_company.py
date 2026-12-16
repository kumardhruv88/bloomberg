"""Company data endpoints (Finnhub mocked with respx) and their pure parsers."""

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from kuber_api.routers import company
from kuber_api.settings import get_settings
from kuber_core.db import api_cache
from sqlalchemy import update

from .conftest import AAPL_ID, TCS_ID

FH = "https://finnhub.io/api/v1"
TODAY = datetime.now(UTC).date()


@pytest.fixture()
def fh(client: TestClient) -> Iterator[TestClient]:
    cfg = get_settings().model_copy(update={"finnhub_api_key": "fh"})
    client.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]
    yield client
    client.app.dependency_overrides.clear()  # type: ignore[attr-defined]


def _age_cache(client: TestClient) -> None:
    async def run() -> None:
        engine = client.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await conn.execute(
                update(api_cache).values(fetched_at=datetime.now(UTC) - timedelta(days=30))
            )

    client.portal.call(run)  # type: ignore[union-attr]


METRIC = {
    "metric": {
        "marketCapitalization": 3000000,
        "peTTM": 30.5,
        "evEbitdaTTM": 22.0,
        "grossMarginTTM": 45.0,
        "netProfitMarginTTM": 25.0,
        "revenueGrowthTTMYoy": 8.0,
        "52WeekHigh": 260.0,
        "52WeekHighDate": "2026-11-02",
        "beta": 1.1,
        "currentDividendYieldTTM": 0.5,
    },
    "series": {
        "quarterly": {
            "eps": [
                {"period": "2026-09-27", "v": 1.6},
                {"period": "2026-06-28", "v": 1.4},
                {"period": "bad", "v": 1.0},
            ]
        }
    },
}


# ── Coverage and configuration ────────────────────────────────────────────────


def test_missing_key_is_503(client: TestClient) -> None:
    cfg = get_settings().model_copy(update={"finnhub_api_key": None})
    client.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]
    res = client.get(f"/v1/securities/{AAPL_ID}/news")
    assert res.status_code == 503
    assert "FINNHUB_API_KEY" in res.json()["detail"]
    client.app.dependency_overrides.clear()  # type: ignore[attr-defined]


def test_non_us_security_is_not_covered(fh: TestClient) -> None:
    res = fh.get(f"/v1/securities/{TCS_ID}/earnings")
    assert res.status_code == 404
    assert "not covered" in res.json()["detail"]
    assert fh.get("/v1/securities/NOPE/metrics").status_code == 404


# ── News ──────────────────────────────────────────────────────────────────────


@respx.mock
def test_company_news_cached_and_stale(fh: TestClient) -> None:
    rows = [
        {
            "id": 1,
            "headline": "Apple unveils new product",
            "datetime": 1797384604,
            "url": "https://n.test/1",
            "source": "Wire",
            "summary": "Body",
            "related": "AAPL",
            "category": "company",
        },
        {"id": 2, "headline": "", "datetime": 1797384604, "url": "https://n.test/2"},
    ]
    route = respx.get(f"{FH}/company-news").mock(return_value=httpx.Response(200, json=rows))
    res = fh.get(f"/v1/securities/{AAPL_ID}/news?days=7")
    assert res.status_code == 200
    body = res.json()
    assert [a["title"] for a in body["data"]] == ["Apple unveils new product"]
    assert body["meta"]["source"] == "Finnhub"
    params = route.calls.last.request.url.params
    assert params["symbol"] == "AAPL"
    assert params["from"] == (TODAY - timedelta(days=7)).isoformat()
    fh.get(f"/v1/securities/{AAPL_ID}/news?days=7")
    assert route.call_count == 1  # served from cache

    _age_cache(fh)
    route.mock(return_value=httpx.Response(429))
    stale = fh.get(f"/v1/securities/{AAPL_ID}/news?days=7").json()
    assert "last good copy" in stale["meta"]["note"]
    assert fh.get(f"/v1/securities/{AAPL_ID}/news?days=8").status_code == 502


# ── Earnings ──────────────────────────────────────────────────────────────────


@respx.mock
def test_earnings_history_events_and_trend(fh: TestClient) -> None:
    soon = (TODAY + timedelta(days=20)).isoformat()
    later = (TODAY + timedelta(days=110)).isoformat()
    past = (TODAY - timedelta(days=40)).isoformat()
    respx.get(f"{FH}/stock/earnings").mock(
        return_value=httpx.Response(
            200,
            json=[
                {
                    "period": "2026-06-30",
                    "estimate": 2.0,
                    "actual": 1.9,
                    "surprisePercent": -5.0,
                    "surprise": -0.1,
                    "year": 2026,
                    "quarter": 3,
                },
                {"period": "2026-09-30", "estimate": 2.0, "actual": 2.2, "year": 2026},
            ],
        )
    )
    respx.get(f"{FH}/calendar/earnings").mock(
        return_value=httpx.Response(
            200,
            json={
                "earningsCalendar": [
                    {"symbol": "AAPL", "date": later, "hour": "", "epsEstimate": 2.5},
                    {"symbol": "AAPL", "date": soon, "hour": "amc", "epsEstimate": 3.0},
                    {
                        "symbol": "AAPL",
                        "date": past,
                        "hour": "amc",
                        "epsEstimate": 2.0,
                        "epsActual": 2.2,
                        "revenueEstimate": 100.0,
                        "revenueActual": 95.0,
                    },
                ]
            },
        )
    )
    respx.get(f"{FH}/stock/metric").mock(return_value=httpx.Response(200, json=METRIC))
    res = fh.get(f"/v1/securities/{AAPL_ID}/earnings")
    assert res.status_code == 200
    d = res.json()["data"]
    assert [q["period"] for q in d["history"]] == ["2026-09-30", "2026-06-30"]
    assert d["history"][0]["surprise_pct"] == pytest.approx(0.1)  # computed
    assert d["history"][1]["surprise_pct"] == pytest.approx(-0.05)  # Finnhub % → fraction
    assert d["beat_rate"] == 0.5
    assert d["next"]["date"] == soon and d["next"]["hour"] == "amc"
    assert [e["date"] for e in d["events"]] == [later, soon, past]
    assert d["events"][0]["hour"] is None
    assert d["events"][2]["revenue_surprise_pct"] == pytest.approx(-0.05)
    assert [p["period"] for p in d["eps_trend"]] == ["2026-06-28", "2026-09-27"]


@respx.mock
def test_earnings_partial_upstream_failure(fh: TestClient) -> None:
    respx.get(f"{FH}/stock/earnings").mock(return_value=httpx.Response(200, json=[]))
    respx.get(f"{FH}/calendar/earnings").mock(return_value=httpx.Response(403))
    respx.get(f"{FH}/stock/metric").mock(return_value=httpx.Response(500))
    d = fh.get(f"/v1/securities/{AAPL_ID}/earnings").json()["data"]
    assert d["events"] == [] and d["eps_trend"] == [] and d["next"] is None


@respx.mock
def test_earnings_all_upstream_failure_is_502(fh: TestClient) -> None:
    respx.get(f"{FH}/stock/earnings").mock(return_value=httpx.Response(500))
    respx.get(f"{FH}/calendar/earnings").mock(return_value=httpx.Response(500))
    respx.get(f"{FH}/stock/metric").mock(return_value=httpx.Response(500))
    assert fh.get(f"/v1/securities/{AAPL_ID}/earnings").status_code == 502


@respx.mock
def test_earnings_calendar_universe_filters(fh: TestClient) -> None:
    rows = [
        {"symbol": "ZZZ", "date": "2026-12-17", "hour": "amc", "revenueEstimate": 5e9},
        {"symbol": "AAPL", "date": "2026-12-17", "hour": "bmo", "revenueEstimate": 9e10},
        {"symbol": "AAP", "date": "2026-12-16", "hour": "amc", "revenueEstimate": 2e8},
    ]
    route = respx.get(f"{FH}/calendar/earnings").mock(
        return_value=httpx.Response(200, json={"earningsCalendar": rows})
    )
    url = "/v1/calendar/earnings?from=2026-12-14&to=2026-12-20"
    d = fh.get(url).json()["data"]
    assert d["total"] == 3
    assert [r["symbol"] for r in d["rows"]] == ["AAP", "AAPL", "ZZZ"]  # date, then bmo first
    aapl = d["rows"][1]
    assert aapl["covered"] is True and aapl["name"] == "Apple Inc."
    assert d["rows"][0]["covered"] is False and d["rows"][0]["security_id"]
    assert d["rows"][2]["name"] is None
    covered = fh.get(url + "&universe=covered").json()["data"]["rows"]
    assert [r["symbol"] for r in covered] == ["AAPL"]
    large = fh.get(url + "&universe=large").json()["data"]["rows"]
    assert [r["symbol"] for r in large] == ["AAPL", "ZZZ"]
    assert route.call_count == 1
    assert fh.get("/v1/calendar/earnings?from=2026-12-20&to=2026-12-14").status_code == 422
    assert fh.get("/v1/calendar/earnings?from=2026-01-01&to=2026-12-14").status_code == 422


# ── Insiders ──────────────────────────────────────────────────────────────────


def _txn(name: str, change: float, code: str, day: date, price: float = 10.0) -> dict[str, Any]:
    return {
        "name": name,
        "share": 1000,
        "change": change,
        "transactionCode": code,
        "transactionPrice": price,
        "transactionDate": day.isoformat(),
        "filingDate": day.isoformat(),
        "isDerivative": False,
    }


def test_aggregate_insiders_nets_open_market_only() -> None:
    today = date(2026, 12, 16)
    txns = company.parse_insiders(
        [
            _txn("Alice", -100, "S", date(2026, 12, 1)),
            _txn("Alice", 50, "P", date(2026, 11, 10)),
            _txn("Bob", 500, "A", date(2026, 12, 2), price=0),  # award: not net activity
            _txn("Bob", -20, "S", date(2026, 3, 1)),  # outside the 6-month summary
            _txn("Zed", 0, "S", date(2026, 12, 1)),  # no change: dropped
        ]
    )
    assert [t["kind"] for t in txns] == ["other", "sell", "buy", "sell"]
    assert txns[0]["value"] is None and txns[1]["value"] == 1000.0
    agg = company.aggregate_insiders(txns, today)
    s = agg["summary"]
    assert (s["buys"], s["sells"], s["net_value"], s["net_shares"]) == (1, 1, -500.0, -50.0)
    assert s["insiders"] == 1
    months = {m["month"]: m for m in agg["monthly"]}
    assert len(agg["monthly"]) == 12 and agg["monthly"][-1]["month"] == "2026-12"
    assert months["2026-12"]["net_value"] == -1000.0
    assert months["2026-11"]["buy_shares"] == 50.0
    assert months["2026-03"]["sell_shares"] == 20.0
    alice = next(h for h in agg["holders"] if h["name"] == "Alice")
    assert (alice["net_shares"], alice["buys"], alice["sells"]) == (-50.0, 1, 1)
    assert agg["holders"][0]["name"] == "Alice"  # largest |net value|


@respx.mock
def test_insiders_endpoint(fh: TestClient) -> None:
    day = TODAY - timedelta(days=3)
    respx.get(f"{FH}/stock/insider-transactions").mock(
        return_value=httpx.Response(
            200, json={"data": [_txn("Alice", -100, "S", day)], "symbol": "AAPL"}
        )
    )
    d = fh.get(f"/v1/securities/{AAPL_ID}/insiders").json()["data"]
    assert d["summary"]["sells"] == 1 and d["summary"]["net_value"] == -1000.0
    assert d["transactions"][0]["label"] == "Open-market sale"


# ── Analysts and metrics ──────────────────────────────────────────────────────


def test_consensus_labels() -> None:
    assert company.consensus_label(None) is None
    assert company.consensus_label(1.2) == "Strong buy"
    assert company.consensus_label(2.0) == "Buy"
    assert company.consensus_label(3.0) == "Hold"
    assert company.consensus_label(4.9) == "Strong sell"


@respx.mock
def test_analysts(fh: TestClient) -> None:
    rows = [
        {"period": "2026-11-01", "strongBuy": 1, "buy": 0, "hold": 0, "sell": 0, "strongSell": 0},
        {
            "period": "2026-12-01",
            "strongBuy": 10,
            "buy": 20,
            "hold": 10,
            "sell": 0,
            "strongSell": 0,
        },
    ]
    respx.get(f"{FH}/stock/recommendation").mock(return_value=httpx.Response(200, json=rows))
    d = fh.get(f"/v1/securities/{AAPL_ID}/analysts").json()["data"]
    assert d["latest"]["period"] == "2026-12-01" and d["latest"]["total"] == 40
    assert d["latest"]["score"] == pytest.approx(2.0)
    assert d["consensus"] == "Buy"


@respx.mock
def test_metrics_curated_and_scaled(fh: TestClient) -> None:
    route = respx.get(f"{FH}/stock/metric").mock(return_value=httpx.Response(200, json=METRIC))
    d = fh.get(f"/v1/securities/{AAPL_ID}/metrics").json()["data"]
    items = {i["key"]: i for g in d["groups"] for i in g["items"]}
    assert items["marketCapitalization"]["value"] == 3e12
    assert items["grossMarginTTM"]["value"] == pytest.approx(0.45)
    assert items["52WeekHighDate"] == {
        "key": "52WeekHighDate",
        "label": "52W high date",
        "value": "2026-11-02",
        "unit": "date",
    }
    assert "forwardPE" not in items  # missing values are omitted
    assert d["groups"][0]["key"] == "valuation"
    assert route.calls.last.request.url.params["metric"] == "all"


# ── Peers ─────────────────────────────────────────────────────────────────────


@respx.mock
def test_peers_enriched_with_quotes_and_db_fallback(fh: TestClient) -> None:
    respx.get(f"{FH}/stock/peers").mock(
        return_value=httpx.Response(200, json=["AAPL", "APLE", "aap", "BAD TICKER", "XYZ"])
    )
    respx.get(f"{FH}/stock/metric").mock(return_value=httpx.Response(200, json=METRIC))

    def quote(request: httpx.Request) -> httpx.Response:
        sym = request.url.params["symbol"]
        if sym == "APLE":
            return httpx.Response(200, json={"c": 12.5, "d": 0.5, "dp": 4.1667, "pc": 12.0})
        if sym == "XYZ":
            return httpx.Response(500)
        return httpx.Response(200, json={"c": 0, "d": None, "dp": None, "pc": 0, "t": 0})

    respx.get(f"{FH}/quote").mock(side_effect=quote)
    res = fh.get(f"/v1/securities/{AAPL_ID}/peers?limit=3")
    assert res.status_code == 200
    rows = res.json()["data"]["rows"]
    assert [r["symbol"] for r in rows] == ["AAPL", "APLE", "AAP", "XYZ"]
    aapl, aple, aap, xyz = rows
    assert aapl["is_subject"] and aapl["name"] == "Apple Inc."
    # No live quote for AAPL: falls back to the KUBER close (105 vs 100).
    assert aapl["price"] == 105.0 and aapl["price_source"] == "KUBER EOD"
    assert aapl["change_pct"] == pytest.approx(0.05)
    assert aple["price"] == 12.5 and aple["change_pct"] == pytest.approx(0.041667)
    assert aple["price_source"] == "Finnhub"
    assert aap["price"] is None and xyz["security_id"] is None
    assert aapl["market_cap"] == 3e12 and aapl["net_margin"] == pytest.approx(0.25)


def test_parse_ipo_rows() -> None:
    row = company.parse_ipo(
        {
            "date": "2026-12-16",
            "exchange": "NYSE",
            "name": "Kartoon Studios Acquisition Corp",
            "numberOfShares": 11500000,
            "price": "9.50-10.50",
            "status": "expected",
            "symbol": "KACQU",
            "totalSharesValue": 132250000,
        }
    )
    assert row is not None
    assert (row["price_low"], row["price_high"]) == (9.5, 10.5)
    assert row["spac"] is True and row["shares"] == 11500000.0
    filed = company.parse_ipo({"date": "2026-12-14", "name": "Acme Robotics", "status": "filed"})
    assert filed is not None and filed["price_low"] is None and filed["spac"] is False
    assert company.parse_ipo({"date": "soon", "name": "X", "status": "filed"}) is None
    assert company.parse_ipo({"date": "2026-12-14", "name": "X", "status": "rumoured"}) is None


@respx.mock
def test_ipo_calendar(fh: TestClient) -> None:
    rows = [
        {"date": "2026-12-01", "name": "Old Co", "status": "priced", "price": "20.00"},
        {"date": "2026-12-16", "name": "New Co", "status": "expected", "price": None},
    ]
    respx.get(f"{FH}/calendar/ipo").mock(
        return_value=httpx.Response(200, json={"ipoCalendar": rows})
    )
    d = fh.get("/v1/calendar/ipo?from=2026-11-20&to=2026-12-31").json()["data"]
    assert [r["name"] for r in d["rows"]] == ["New Co", "Old Co"]
    assert fh.get("/v1/calendar/ipo?from=2026-01-01&to=2026-12-31").status_code == 422
