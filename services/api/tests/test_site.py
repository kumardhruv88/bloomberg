"""Website endpoints: news, wiki, live country data, world markets and FX (providers mocked)."""

from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from kuber_api.settings import DEFAULT_SEC_USER_AGENT, Settings, get_settings
from kuber_core import AssetClass, Market
from kuber_core.db import api_cache, bars_1d, countries, securities, upsert
from kuber_core.symbology import make_security_id
from sqlalchemy import update

NEWSDATA = "https://newsdata.io/api/1/latest"
FINNHUB = "https://finnhub.io/api/v1/news"
WIKI = "https://en.wikipedia.org/api/rest_v1/page/summary/"
ERAPI = "https://open.er-api.com/v6/latest/USD"
FRED = "https://api.stlouisfed.org/fred/series/observations"

INDA_ID = make_security_id("INDA", AssetClass.ETF, Market.US)
EWY_ID = make_security_id("EWY", AssetClass.EQUITY, Market.US)
LAST = date(2026, 12, 15)


def _bars(sid: str, n: int, start: float, step: float) -> list[dict[str, object]]:
    """n daily bars ending on LAST, one per calendar day, rising by `step`."""
    return [
        {
            "security_id": sid,
            "date": LAST - timedelta(days=n - 1 - i),
            "open": start + i * step,
            "high": start + i * step,
            "low": start + i * step,
            "close": start + i * step,
            "volume": 1.0,
            "source": "Test feed",
        }
        for i in range(n)
    ]


def _etf(sid: str, ticker: str, cls: AssetClass) -> dict[str, object]:
    return {
        "security_id": sid,
        "ticker": ticker,
        "market": "US",
        "asset_class": cls.value,
        "name": ticker,
        "exchange": "NYSE",
        "currency": "USD",
        "is_active": True,
        "source": "Test",
    }


@pytest.fixture()
def site(client: TestClient) -> Iterator[TestClient]:
    """Client with fake provider keys, Korea and the US, and two country ETFs with bars."""
    cfg = get_settings().model_copy(
        update={"newsdata_api_key": "nd", "finnhub_api_key": "fh", "fred_api_key": "fr"}
    )
    client.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]

    async def seed() -> None:
        engine = client.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await upsert(
                conn,
                countries,
                [
                    {"iso3": "KOR", "iso2": "KR", "name": "Korea, Rep.", "source": "World Bank"},
                    {"iso3": "USA", "iso2": "US", "name": "United States", "source": "World Bank"},
                ],
            )
            await upsert(
                conn,
                securities,
                [_etf(INDA_ID, "INDA", AssetClass.ETF), _etf(EWY_ID, "EWY", AssetClass.EQUITY)],
            )
            # INDA: 420 days rising 1/day from 100; EWY: only 3 days.
            await upsert(conn, bars_1d, _bars(INDA_ID, 420, 100.0, 1.0) + _bars(EWY_ID, 3, 50, 5))

    client.portal.call(seed)  # type: ignore[union-attr]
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


# ── Settings ──────────────────────────────────────────────────────────────────


def test_blank_sec_user_agent_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEC_USER_AGENT", "   ")
    assert Settings().sec_user_agent == DEFAULT_SEC_USER_AGENT
    monkeypatch.setenv("SEC_USER_AGENT", "Acme research bot")
    assert Settings().sec_user_agent == "Acme research bot"


# ── News ──────────────────────────────────────────────────────────────────────


def _nd(article_id: str, title: str, **kw: Any) -> dict[str, Any]:
    return {
        "article_id": article_id,
        "title": title,
        "link": f"https://news.test/{article_id}",
        "description": kw.get("description", "Body"),
        "pubDate": kw.get("pubDate", "2026-12-15 10:23:00"),
        "pubDateTZ": "UTC",
        "image_url": None,
        "source_name": "Test Times",
        "source_icon": "https://news.test/icon.png",
        "country": kw.get("country", ["india"]),
        "category": ["business"],
        "keywords": None,
    }


NEWS_BODY = {
    "status": "success",
    "totalResults": 42,
    "nextPage": "abc123",
    "results": [
        _nd("a1", "RBI holds rates steady as inflation cools", country=["india", "korea, rep."]),
        _nd("a2", "RBI holds rates steady as inflation cools!", description=None),
        _nd("a3", "Sensex hits record", description="ONLY AVAILABLE IN PAID PLANS"),
        _nd("a4", "Rupee firms", pubDate="2026-12-15T05:00:00+05:30", country=["south korea"]),
    ],
}


@respx.mock
def test_news_maps_dedupes_and_caches(site: TestClient) -> None:
    route = respx.get(NEWSDATA).mock(return_value=httpx.Response(200, json=NEWS_BODY))
    body = site.get("/v1/news", params={"country": "IND", "category": "business"}).json()
    page = body["data"]
    assert page["total"] == 42 and page["next_page"] == "abc123"
    assert [a["id"] for a in page["articles"]] == ["a1", "a3", "a4"]  # a2 is a near-duplicate
    a1, a3, a4 = page["articles"]
    assert a1["countries"] == ["in", "kr"] and a1["provider"] == "newsdata"
    assert a1["published_at"] == "2026-12-15T10:23:00Z"
    assert a3["description"] is None  # paywall placeholder stripped
    assert a4["published_at"] == "2026-12-14T23:30:00Z" and a4["countries"] == ["kr"]
    sent = route.calls[0].request.url.params
    assert sent["country"] == "in" and sent["category"] == "business" and sent["language"] == "en"

    site.get("/v1/news", params={"country": "in", "category": "business"})
    assert route.call_count == 1  # same query (ISO2 or ISO3) served from cache
    site.get("/v1/news", params={"country": "in", "category": "business", "page": "abc123"})
    assert route.call_count == 2  # a different page is a different cache entry


@respx.mock
def test_news_serves_stale_on_error_and_502_without_cache(site: TestClient) -> None:
    respx.get(NEWSDATA).mock(
        side_effect=[
            httpx.Response(200, json=NEWS_BODY),
            httpx.Response(429, json={"status": "error", "results": {"message": "limit"}}),
            httpx.Response(429, json={"status": "error", "results": {"message": "limit"}}),
        ]
    )
    assert site.get("/v1/news").status_code == 200
    _age_cache(site)
    body = site.get("/v1/news").json()
    assert len(body["data"]["articles"]) == 3 and "last good copy" in body["meta"]["note"]
    assert site.get("/v1/news", params={"q": "gold"}).status_code == 502


def test_news_without_key_is_503(site: TestClient) -> None:
    cfg = get_settings().model_copy(update={"newsdata_api_key": None, "finnhub_api_key": None})
    site.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]
    res = site.get("/v1/news")
    assert res.status_code == 503 and "NEWSDATA_API_KEY" in res.json()["detail"]
    assert site.get("/v1/news/markets").status_code == 503


def test_news_validates_params(site: TestClient) -> None:
    assert site.get("/v1/news", params={"category": "sports"}).status_code == 422
    assert site.get("/v1/news", params={"country": "XYZ"}).status_code == 404


@respx.mock
def test_market_news_from_finnhub(site: TestClient) -> None:
    rows = [
        {
            "id": 1,
            "category": "forex",
            "datetime": 1_765_000_000,
            "headline": "Dollar slips",
            "summary": "",
            "url": "https://fh.test/1",
            "image": "",
            "source": "Reuters",
            "related": "EURUSD, USDJPY",
        },
        {
            "id": 2,
            "category": "forex",
            "datetime": 1_765_100_000,
            "headline": "Yen rallies",
            "summary": "BoJ",
            "url": "https://fh.test/2",
            "image": "https://fh.test/2.png",
            "source": "CNBC",
            "related": "",
        },
    ]
    route = respx.get(FINNHUB).mock(return_value=httpx.Response(200, json=rows))
    data = site.get("/v1/news/markets", params={"category": "forex"}).json()["data"]
    assert [a["id"] for a in data] == ["2", "1"]  # newest first
    assert data[1]["description"] is None and data[1]["keywords"] == ["EURUSD", "USDJPY"]
    assert data[0]["provider"] == "finnhub" and data[0]["countries"] == []
    assert route.calls[0].request.url.params["category"] == "forex"
    assert site.get("/v1/news/markets", params={"category": "stocks"}).status_code == 422


# ── Countries: names, keys, wiki ──────────────────────────────────────────────


def test_country_names_and_keys(site: TestClient) -> None:
    body = site.get("/v1/countries").json()
    assert [c["name"] for c in body["data"]] == ["India", "Norway", "South Korea", "United States"]
    assert site.get("/v1/countries/KR").json()["data"]["name"] == "South Korea"
    for q in ("korea", "south korea", "KR"):
        hits = site.get("/v1/countries", params={"q": q}).json()["data"]
        assert [c["iso3"] for c in hits] == ["KOR"]

    every = site.get("/v1/countries", params={"keys": "all"}).json()
    assert len(every["indicators"]) > 30
    two = site.get("/v1/countries", params={"keys": "inflation,gdp_growth"}).json()
    assert [i["key"] for i in two["indicators"]] == ["inflation", "gdp_growth"]
    india = next(c for c in two["data"] if c["iso3"] == "IND")
    assert set(india["latest"]) == {"inflation", "gdp_growth"}
    assert site.get("/v1/countries", params={"keys": "nope"}).status_code == 422


def test_wiki_titles() -> None:
    from kuber_core.geo import common_name, wiki_title

    assert wiki_title("GEO", "Georgia") == "Georgia_(country)"
    assert wiki_title("IRL", "Ireland") == "Republic_of_Ireland"
    assert wiki_title("KOR", "Korea, Rep.") == "South_Korea"
    assert common_name("EGY", "Egypt, Arab Rep.") == "Egypt"
    assert common_name("FRA", "France") == "France"


@respx.mock
def test_country_wiki(site: TestClient) -> None:
    route = respx.get(f"{WIKI}South_Korea").mock(
        return_value=httpx.Response(
            200,
            json={
                "title": "South Korea",
                "description": "Country in East Asia",
                "extract": "South Korea is a country...",
                "thumbnail": {"source": "https://upload.test/flag.png"},
                "content_urls": {"desktop": {"page": "https://en.wikipedia.org/wiki/South_Korea"}},
            },
        )
    )
    d = site.get("/v1/countries/KOR/wiki").json()["data"]
    assert d["title"] == "South Korea" and d["thumbnail"] == "https://upload.test/flag.png"
    assert route.calls[0].request.headers["User-Agent"].startswith("KUBER/0.1")
    site.get("/v1/countries/KR/wiki")
    assert route.call_count == 1


# ── FX, world markets, live ───────────────────────────────────────────────────

RATES = {
    "result": "success",
    "time_last_update_unix": 1_765_843_351,
    "rates": {"USD": 1, "INR": 90.0, "KRW": 1440.0, "EUR": 0.9},
}


@respx.mock
def test_fx_rebases(site: TestClient) -> None:
    route = respx.get(ERAPI).mock(return_value=httpx.Response(200, json=RATES))
    usd = site.get("/v1/fx").json()["data"]
    assert usd["base"] == "USD" and usd["rates"]["INR"] == 90.0 and usd["as_of"].endswith("Z")
    inr = site.get("/v1/fx", params={"base": "inr"}).json()["data"]
    assert inr["rates"]["INR"] == 1.0 and abs(inr["rates"]["KRW"] - 16.0) < 1e-9
    assert site.get("/v1/fx", params={"base": "XYZ"}).status_code == 404
    assert route.call_count == 1


def test_world_markets(site: TestClient) -> None:
    body = site.get("/v1/world/markets").json()
    by = {m["iso3"]: m for m in body["data"]}
    assert set(by) == {"IND", "KOR"}
    ind = by["IND"]
    assert ind["ticker"] == "INDA" and ind["tracks"] == "MSCI India" and ind["last"] == 519.0
    assert abs(ind["change_pct"] - (519 / 518 - 1)) < 1e-12
    assert abs(ind["return_1m"] - (519 / 489 - 1)) < 1e-12  # close 30 days earlier
    assert abs(ind["return_1y"] - (519 / 154 - 1)) < 1e-12  # close 365 days earlier
    assert abs(ind["return_ytd"] - (519 / 170 - 1)) < 1e-12  # close on 31 Dec 2025
    kor = by["KOR"]
    assert kor["name"] == "South Korea" and kor["return_1y"] is None and kor["return_ytd"] is None


def _fred_obs(values: list[tuple[str, str]]) -> httpx.Response:
    return httpx.Response(200, json={"observations": [{"date": d, "value": v} for d, v in values]})


@respx.mock
def test_country_live(site: TestClient) -> None:
    respx.get(ERAPI).mock(return_value=httpx.Response(200, json=RATES))
    recent = (date.today().replace(day=1) - timedelta(days=40)).replace(day=1).isoformat()
    month = date.today().replace(day=1).isoformat()

    def fred(request: httpx.Request) -> httpx.Response:
        sid = request.url.params["series_id"]
        if sid == "IRLTLT01KRM156N":
            return _fred_obs([(recent, "2.9"), (month, ".")])
        if sid == "LRHUTTTTKRM156S":
            return _fred_obs([(recent, "2.8"), (month, "2.7")])
        if sid == "IRSTCI01KRM156N":
            return _fred_obs([("2019-01-01", "1.5")])  # discontinued → dropped
        return httpx.Response(400, json={"error_message": "Bad Request"})

    route = respx.get(FRED).mock(side_effect=fred)
    d = site.get("/v1/countries/KOR/live").json()["data"]
    assert d["currency"] == {
        "code": "KRW",
        "name": "South Korean won",
        "per_usd": 1440.0,
        "per_inr": 16.0,
        "as_of": d["currency"]["as_of"],
    }
    assert d["market"]["ticker"] == "EWY" and len(d["market"]["closes"]) == 3
    macro = {m["key"]: m for m in d["macro"]}
    assert set(macro) == {"yield_10y", "unemployment"}
    assert macro["yield_10y"]["value"] == 2.9 and macro["yield_10y"]["previous"] is None
    assert macro["unemployment"]["value"] == 2.7 and macro["unemployment"]["previous"] == 2.8
    assert macro["unemployment"]["series_id"] == "LRHUTTTTKRM156S"
    calls = route.call_count
    site.get("/v1/countries/KR/live")
    assert route.call_count == calls  # macro cached per country

    ind = site.get("/v1/countries/IND/live").json()["data"]
    assert len(ind["market"]["dates"]) == 367 and ind["market"]["dates"][-1] == "2026-12-15"
    assert ind["currency"]["code"] == "INR" and ind["currency"]["per_inr"] == 1.0


@respx.mock
def test_country_live_us_series_and_missing_data(site: TestClient) -> None:
    respx.get(ERAPI).mock(return_value=httpx.Response(503))
    month = date.today().replace(day=1).isoformat()
    route = respx.get(FRED).mock(return_value=_fred_obs([(month, "4.1")]))
    d = site.get("/v1/countries/USA/live").json()["data"]
    assert d["currency"]["code"] == "USD" and d["currency"]["per_usd"] is None  # FX down
    assert d["market"] is None  # SPY has no bars in this DB
    assert [m["series_id"] for m in d["macro"]] == ["DGS10", "CPIAUCSL", "UNRATE", "FEDFUNDS"]
    cpi = next(c.request.url.params for c in route.calls if "CPIAUCSL" in str(c.request.url))
    assert cpi["units"] == "pc1"

    nor = site.get("/v1/countries/NOR/live").json()["data"]  # no ETF in this DB, FRED all 400
    assert nor["market"] is None
    assert site.get("/v1/countries/XYZ/live").status_code == 404


def test_country_live_without_fred_key(site: TestClient) -> None:
    cfg = get_settings().model_copy(update={"fred_api_key": None})
    site.app.dependency_overrides[get_settings] = lambda: cfg  # type: ignore[attr-defined]
    with respx.mock:
        respx.get(ERAPI).mock(return_value=httpx.Response(200, json=RATES))
        d = site.get("/v1/countries/NOR/live").json()["data"]
    assert d["macro"] == [] and d["currency"]["code"] == "NOK" and d["currency"]["per_usd"] is None


def test_currency_table_is_complete() -> None:
    from kuber_core.currencies import CURRENCIES

    assert len(CURRENCIES) == 217
    assert CURRENCIES["DEU"][0] == "EUR" and CURRENCIES["ECU"][0] == "USD"


@respx.mock
def test_commodities_prefer_spot_bars(site: TestClient) -> None:
    gold_id = make_security_id("XAU/USD", AssetClass.CMDTY)
    silver_id = make_security_id("XAG/USD", AssetClass.CMDTY)

    async def seed() -> None:
        engine = site.app.state.engine  # type: ignore[attr-defined]
        async with engine.begin() as conn:
            await upsert(
                conn,
                securities,
                [
                    {**_etf(gold_id, "XAU/USD", AssetClass.CMDTY), "market": None},
                    {**_etf(silver_id, "XAG/USD", AssetClass.CMDTY), "market": None},
                ],
            )
            await upsert(
                conn, bars_1d, _bars(gold_id, 30, 4000.0, 1.0) + _bars(silver_id, 30, 50.0, 0.0)
            )

    site.portal.call(seed)  # type: ignore[union-attr]
    data = site.get("/v1/commodities").json()["data"]  # no CoinGecko route mocked
    gold = next(i for i in data["items"] if i["key"] == "gold")
    assert gold["price"] == 4029.0 and gold["proxy"].startswith("Spot XAU/USD")
    assert abs(data["gold_silver_ratio"] - 4029.0 / 50.0) < 1e-9
