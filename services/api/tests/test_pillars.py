"""Country pillars: housing, outlook, rates and trade (providers mocked, no network)."""

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from kuber_api.routers import trade
from kuber_api.routers.world import Pacer
from kuber_api.settings import get_settings
from kuber_core.db import (
    api_cache,
    countries,
    country_indicators,
    dataset_vintages,
    house_prices,
    upsert,
)
from sqlalchemy import update

FRED = "https://api.stlouisfed.org/fred/series/observations"
COMTRADE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"
THIS_YEAR = date.today().year


def _quarters(n: int, end: date) -> list[date]:
    """n quarter-start dates ending at `end` (a quarter start)."""
    out: list[date] = []
    y, m = end.year, end.month
    for _ in range(n):
        out.append(date(y, m, 1))
        m -= 3
        if m < 1:
            m, y = m + 12, y - 1
    return out[::-1]


END = date(2026, 4, 1)
QUARTERS = _quarters(45, END)  # > 10 years, so the 10-year CAGR resolves


def _house_rows() -> list[dict[str, Any]]:
    # India: nominal grows 2% a quarter; real 1% a quarter. Norway: flat, latest real missing.
    rows: list[dict[str, Any]] = []
    for i, d in enumerate(QUARTERS):
        rows.append({"iso3": "IND", "date": d, "nominal": 100 * 1.02**i, "real": 100 * 1.01**i})
        rows.append(
            {"iso3": "NOR", "date": d, "nominal": 150.0, "real": None if d == END else 120.0}
        )
    return rows


IMF_ROWS = [
    {"iso3": "IND", "indicator": "imf_gdp_growth", "year": y, "value": v}
    for y, v in [
        (THIS_YEAR - 2, 9.2),
        (THIS_YEAR - 1, 6.5),
        (THIS_YEAR, 6.4),
        (THIS_YEAR + 1, 6.3),
        (THIS_YEAR + 4, 6.0),
    ]
] + [{"iso3": "IND", "indicator": "imf_govt_debt", "year": THIS_YEAR, "value": 81.0}]


@pytest.fixture()
def pillars(client: TestClient) -> Iterator[TestClient]:
    cfg = get_settings().model_copy(update={"fred_api_key": "fr"})
    client.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]

    async def seed() -> None:
        engine = client.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await upsert(
                conn,
                countries,
                [{"iso3": "USA", "iso2": "US", "name": "United States", "source": "World Bank"}],
            )
            await upsert(conn, house_prices, _house_rows())
            await upsert(conn, country_indicators, IMF_ROWS)
            await upsert(
                conn,
                country_indicators,
                [
                    {"iso3": "IND", "indicator": "lending_rate", "year": 2024, "value": 9.4},
                    {"iso3": "NOR", "indicator": "interest_spread", "year": 2023, "value": 1.5},
                ],
            )
            await upsert(
                conn,
                dataset_vintages,
                [
                    {
                        "source": "imf_weo",
                        "vintage": f"October {THIS_YEAR}",
                        "updated_at": datetime.now(UTC),
                    }
                ],
            )

    client.portal.call(seed)  # type: ignore[union-attr]
    old = trade.pacer
    trade.pacer = Pacer(0)
    yield client
    trade.pacer = old
    client.app.dependency_overrides.clear()  # type: ignore[attr-defined]


def _age_cache(client: TestClient, days: int) -> None:
    async def run() -> None:
        engine = client.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await conn.execute(
                update(api_cache).values(fetched_at=datetime.now(UTC) - timedelta(days=days))
            )

    client.portal.call(run)  # type: ignore[union-attr]


# ── Housing ───────────────────────────────────────────────────────────────────


def test_housing_board(pillars: TestClient) -> None:
    body = pillars.get("/v1/housing").json()
    assert [h["iso3"] for h in body["data"]] == ["IND", "NOR"]
    ind = body["data"][0]
    assert ind["date"] == "2026-04-01" and ind["coverage"] is None
    # 4 quarters at +2% → (1.02^4 - 1) = 8.243%; real 1.01^4 → 4.06%.
    assert ind["nominal_yoy"] == pytest.approx(8.243, abs=1e-3)
    assert ind["real_yoy"] == pytest.approx(4.060, abs=1e-3)
    # CAGR over 5 years (20 quarters): 1.02^4 - 1 per year, the same as YoY.
    assert ind["nominal_cagr_5y"] == pytest.approx(8.243, abs=1e-3)
    assert ind["real_cagr_10y"] == pytest.approx(4.060, abs=1e-3)
    assert len(ind["spark_dates"]) == 40 and len(ind["spark_real"]) == 40
    nor = body["data"][1]
    assert nor["nominal_yoy"] == 0 and nor["real"] == 120.0  # latest non-null real
    assert nor["real_yoy"] == 0  # from the latest non-null real quarter (2026-01)
    assert body["meta"]["as_of"] == "2026-04-01"


def test_country_housing_history_and_404(pillars: TestClient) -> None:
    d = pillars.get("/v1/countries/IN/housing").json()["data"]
    assert len(d["history"]["dates"]) == 45 and d["history"]["dates"][-1] == "2026-04-01"
    assert d["history"]["nominal"][0] == 100.0
    assert pillars.get("/v1/countries/XYZ/housing").status_code == 404

    # The conftest DB has no house prices for a country without rows.
    async def drop() -> None:
        engine = pillars.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await conn.execute(house_prices.delete().where(house_prices.c.iso3 == "NOR"))

    pillars.portal.call(drop)  # type: ignore[union-attr]
    assert pillars.get("/v1/countries/NOR/housing").status_code == 404


# ── Outlook and screener ──────────────────────────────────────────────────────


def test_outlook_flags_projections(pillars: TestClient) -> None:
    body = pillars.get("/v1/countries/IND/outlook").json()
    d = body["data"]
    assert d["vintage"] == f"October {THIS_YEAR}" and d["forecast_from"] == THIS_YEAR
    growth = next(s for s in d["series"] if s["key"] == "imf_gdp_growth")
    assert growth["years"][0] == THIS_YEAR - 2
    assert growth["is_forecast"] == [False, False, True, True, True]
    assert growth["source"] == "IMF World Economic Outlook" and growth["code"] == "NGDP_RPCH"
    assert f"October {THIS_YEAR}" in body["meta"]["source"]
    # A country without IMF rows still answers, with no series.
    assert pillars.get("/v1/countries/NOR/outlook").json()["data"]["series"] == []


def test_screener_includes_imf_and_housing(pillars: TestClient) -> None:
    body = pillars.get("/v1/countries", params={"keys": "all"}).json()
    ind = next(c for c in body["data"] if c["iso3"] == "IND")["latest"]
    # IMF: the current year's estimate, not the latest projection.
    assert ind["imf_gdp_growth"] == {"value": 6.4, "year": THIS_YEAR}
    assert ind["housing_real_yoy"]["year"] == 2026
    assert ind["housing_real_cagr_5y"]["value"] == pytest.approx(4.060, abs=1e-3)
    meta = {i["key"]: i for i in body["indicators"]}
    assert meta["housing_real_yoy"]["category"] == "Housing"
    assert meta["imf_inflation"]["category"] == "Outlook (IMF)"
    assert meta["private_credit"]["category"] == "Money & loans"
    assert meta["rule_of_law"]["source"] == "World Bank WGI"
    assert meta["gdp"]["source"] == "World Bank WDI"
    assert all(i["source"] for i in body["indicators"])
    subset = pillars.get("/v1/countries", params={"keys": "imf_gdp_growth,housing_real_yoy"})
    assert subset.status_code == 200


def test_country_detail_hides_projections_and_housing(pillars: TestClient) -> None:
    d = pillars.get("/v1/countries/IND").json()["data"]
    keys = {s["key"] for s in d["series"]}
    assert "housing_real_yoy" not in keys
    growth = next(s for s in d["series"] if s["key"] == "imf_gdp_growth")
    assert max(growth["years"]) == THIS_YEAR


# ── Rates ─────────────────────────────────────────────────────────────────────


def _obs(values: list[tuple[str, str]]) -> httpx.Response:
    return httpx.Response(200, json={"observations": [{"date": d, "value": v} for d, v in values]})


@respx.mock
def test_rates_board(pillars: TestClient) -> None:
    month = (date.today().replace(day=1) - timedelta(days=1)).replace(day=1)
    prev = (month - timedelta(days=1)).replace(day=1)
    seen: list[str] = []

    def fred(request: httpx.Request) -> httpx.Response:
        sid = request.url.params["series_id"]
        seen.append(sid)
        values = {
            "IRSTCI01INM156N": "6.5",
            "CPALTT01INM659N": "4.0",
            "IRLTLT01NOM156N": "3.9",
            "IRSTCI01NOM156N": "4.5",
            "CP0000NOM086NEST": "3.0",
            "LRHUTTTTNOM156S": "4.0",
            "MORTGAGE30US": "6.2",
        }
        if sid not in values:
            return httpx.Response(400)
        return _obs([(prev.isoformat(), "1.0"), (month.isoformat(), values[sid])])

    route = respx.get(FRED).mock(side_effect=fred)
    body = pillars.get("/v1/rates").json()
    d = body["data"]
    ind = next(c for c in d["countries"] if c["iso3"] == "IND")
    assert ind["policy_rate"]["value"] == 6.5 and ind["policy_rate"]["previous"] == 1.0
    assert ind["cpi_yoy"]["series_id"] == "CPALTT01INM659N"
    assert ind["real_policy_rate"] == 2.5
    assert ind["yield_10y"] is None
    assert ind["lending_rate"] == {"value": 9.4, "year": 2024}
    nor = next(c for c in d["countries"] if c["iso3"] == "NOR")
    assert nor["yield_10y"]["value"] == 3.9 and nor["interest_spread"]["value"] == 1.5
    assert d["us_mortgage_30y"]["value"] == 6.2
    assert d["us_mortgage_30y"]["series_id"] == "MORTGAGE30US"
    assert "unemployment" not in ind
    calls = route.call_count
    pillars.get("/v1/rates")
    assert route.call_count == calls  # served from the 12 h cache
    # The per-country cache is shared with /countries/{code}/live.
    assert "IRSTCI01INM156N" in seen


def test_rates_without_fred_key_uses_world_bank(client: TestClient) -> None:
    async def seed() -> None:
        engine = client.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await upsert(
                conn,
                country_indicators,
                [{"iso3": "IND", "indicator": "lending_rate", "year": 2024, "value": 9.4}],
            )

    client.portal.call(seed)  # type: ignore[union-attr]
    cfg = get_settings().model_copy(update={"fred_api_key": None})
    client.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]
    body = client.get("/v1/rates").json()
    client.app.dependency_overrides.clear()  # type: ignore[attr-defined]
    assert [c["iso3"] for c in body["data"]["countries"]] == ["IND"]
    assert body["data"]["us_mortgage_30y"] is None
    assert "FRED_API_KEY" in body["meta"]["note"]


# ── Trade ─────────────────────────────────────────────────────────────────────


def _ct(flow: str, partner: int, value: float, cmd: str = "TOTAL", **kw: Any) -> dict[str, Any]:
    return {
        "flowCode": flow,
        "partnerCode": partner,
        "partner2Code": kw.get("partner2", 0),
        "motCode": kw.get("mot", 0),
        "customsCode": "C00",
        "cmdCode": cmd,
        "primaryValue": value,
    }


PARTNERS = [
    _ct("X", 0, 1000.0),
    _ct("X", 842, 300.0),  # USA
    _ct("X", 840, 100.0),  # USA again (Comtrade variant): merged
    _ct("X", 156, 200.0),  # China
    _ct("X", 276, 150.0),  # Germany (EU)
    _ct("X", 251, 50.0),  # France (EU)
    _ct("X", 899, 200.0),  # Areas, nes
    _ct("X", 276, 999.0, mot=2100),  # a breakdown row: ignored
    _ct("M", 0, 800.0),
    _ct("M", 156, 800.0),
]
PRODUCTS = [
    _ct("X", 0, 600.0, "27"),
    _ct("X", 0, 400.0, "71"),
    _ct("M", 0, 800.0, "85"),
]


def _comtrade(request: httpx.Request) -> httpx.Response:
    p = request.url.params
    if p["period"] != str(THIS_YEAR - 2):  # last year has no data yet
        return httpx.Response(200, json={"count": 0, "data": [], "error": ""})
    data = PARTNERS if p["cmdCode"] == "TOTAL" else PRODUCTS
    return httpx.Response(200, json={"count": len(data), "data": data, "error": ""})


@respx.mock
def test_trade_partners_products_and_dependence(pillars: TestClient) -> None:
    route = respx.get(COMTRADE).mock(side_effect=_comtrade)
    body = pillars.get("/v1/countries/IND/trade").json()
    d = body["data"]
    assert d["year"] == THIS_YEAR - 2 and d["reporter_code"] == 699
    assert route.calls[0].request.url.params["reporterCode"] == "699"
    x = d["exports"]
    assert x["total"] == 1000.0
    assert [(p["iso3"], p["value"]) for p in x["partners"][:2]] == [("USA", 400.0), ("CHN", 200.0)]
    assert x["partners"][0]["name"] == "United States" and x["partners"][0]["share"] == 0.4
    areas = next(p for p in x["partners"] if p["code"] == 899)
    assert areas["iso3"] is None and areas["name"] == "Areas, nes"
    assert x["share_china"] == 0.2 and x["share_us"] == 0.4 and x["share_eu27"] == 0.2
    # HHI = 0.4² + 0.2² + 0.15² + 0.05² + 0.2² = 0.265
    assert x["partner_hhi"] == pytest.approx(0.265)
    assert [(c["code"], c["name"], c["share"]) for c in x["products"]] == [
        ("27", "Mineral fuels and oils", 0.6),
        ("71", "Gems, precious metals, jewellery", 0.4),
    ]
    assert x["product_hhi"] == pytest.approx(0.52)
    assert d["imports"]["share_china"] == 1.0 and d["imports"]["partner_hhi"] == 1.0
    assert d["balance"] == 200.0
    calls = route.call_count
    assert pillars.get("/v1/countries/IND/trade").status_code == 200
    assert route.call_count == calls  # cached 30 days


@respx.mock
def test_trade_year_param_stale_and_errors(pillars: TestClient) -> None:
    route = respx.get(COMTRADE).mock(side_effect=_comtrade)
    res = pillars.get("/v1/countries/IND/trade", params={"year": THIS_YEAR - 2})
    assert res.status_code == 200 and route.call_count == 2
    # Expired cache + Comtrade down → stale copy.
    _age_cache(pillars, 31)
    route.mock(side_effect=None, return_value=httpx.Response(500))
    stale = pillars.get("/v1/countries/IND/trade", params={"year": THIS_YEAR - 2}).json()
    assert "last good copy" in stale["meta"]["note"]
    # No cache + Comtrade down → 502.
    assert pillars.get("/v1/countries/NOR/trade").status_code == 502


@respx.mock
def test_trade_no_data_is_404_and_cached(pillars: TestClient) -> None:
    route = respx.get(COMTRADE).mock(
        return_value=httpx.Response(200, json={"count": 0, "data": [], "error": ""})
    )
    assert pillars.get("/v1/countries/NOR/trade").status_code == 404
    calls = route.call_count
    assert calls == 6  # last year and 5 earlier
    assert pillars.get("/v1/countries/NOR/trade").status_code == 404
    assert route.call_count == calls


@respx.mock
def test_trade_retries_rate_limit(pillars: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    async def no_sleep(_: float) -> None:
        return None

    monkeypatch.setattr(trade.asyncio, "sleep", no_sleep)
    replies = iter([httpx.Response(429)])

    def flaky(request: httpx.Request) -> httpx.Response:
        return next(replies, None) or _comtrade(request)

    respx.get(COMTRADE).mock(side_effect=flaky)
    assert pillars.get("/v1/countries/IND/trade").status_code == 200


def test_trade_self_share_is_null() -> None:
    rows = [_ct("X", 0, 100.0), _ct("X", 842, 10.0), _ct("X", 156, 90.0)]
    flow = trade.build_flow(rows, [], "USA")
    assert flow is not None
    assert flow["share_us"] is None and flow["share_china"] == 0.9
    assert trade.build_flow([], [], "USA") is None


def test_real_rate_needs_readings_from_the_same_time() -> None:
    from kuber_api.routers.rates import real_rate

    policy = {"value": 5.75, "date": "2026-11-01"}
    assert real_rate(policy, {"value": 3.25, "date": "2026-09-01"}) == 2.5
    # A CPI reading from more than six months earlier would mix different periods.
    assert real_rate(policy, {"value": 2.95, "date": "2025-03-01"}) is None
    assert real_rate(policy, None) is None
    assert real_rate(None, {"value": 2.0, "date": "2026-11-01"}) is None
