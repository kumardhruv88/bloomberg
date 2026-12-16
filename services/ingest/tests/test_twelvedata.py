from datetime import date
from pathlib import Path

import httpx
import pytest
import respx
from kuber_core import AssetClass, Market
from kuber_core.db import bars_1d, init_db, make_engine, securities, upsert
from kuber_core.symbology import make_security_id
from kuber_ingest.jobs import SymbolResult, _twelvedata_bars
from kuber_ingest.providers import twelvedata
from kuber_ingest.settings import DEFAULT_SEC_USER_AGENT, Settings
from sqlalchemy import func, select

ETF_PAYLOAD = {
    "meta": {"symbol": "EWJ", "interval": "1day", "type": "ETF"},
    "values": [
        {"datetime": "2026-12-14", "open": "87.18", "high": "87.5", "low": "86.34",
         "close": "86.36", "volume": "3805200"},
        {"datetime": "2026-12-15", "open": "86.5", "high": "87.0", "low": "86.1",
         "close": "86.9", "volume": "100"},
        {"datetime": "2026-12-15", "open": "86.5", "high": "87.1", "low": "86.1",
         "close": "87.0", "volume": "200"},  # duplicate date: last one wins
        {"datetime": "2026-12-16", "open": "n/a", "high": "1", "low": "1", "close": "1"},
    ],
    "status": "ok",
}  # fmt: skip

GOLD_PAYLOAD = {
    "meta": {"symbol": "XAU/USD", "type": "Precious Metal"},
    "values": [
        {"datetime": "2026-12-15", "open": "3663.48", "high": "3726.08", "low": "3654.97",
         "close": "3715.0"},
    ],
    "status": "ok",
}  # fmt: skip


class FakeClock:
    def __init__(self) -> None:
        self.now = 0.0
        self.sleeps: list[float] = []

    def __call__(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def fake_limiter() -> tuple[twelvedata.RateLimiter, FakeClock]:
    clock = FakeClock()
    return twelvedata.RateLimiter(8, 60.0, clock=clock, sleep=clock.sleep), clock


# --- settings ---------------------------------------------------------------------------


@pytest.mark.parametrize("value", ["", "   ", "\t"])
def test_blank_sec_user_agent_falls_back(value: str) -> None:
    assert Settings(_env_file=None, sec_user_agent=value).sec_user_agent == DEFAULT_SEC_USER_AGENT


def test_blank_sec_user_agent_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SEC_USER_AGENT", " ")
    assert Settings(_env_file=None).sec_user_agent == DEFAULT_SEC_USER_AGENT
    monkeypatch.setenv("SEC_USER_AGENT", " Acme research a@b.c ")
    assert Settings(_env_file=None).sec_user_agent == "Acme research a@b.c"


# --- parsing and errors -----------------------------------------------------------------


def test_parse_dedupes_and_skips_bad_rows() -> None:
    rows = twelvedata.parse("KUBX", ETF_PAYLOAD)
    assert [r["date"] for r in rows] == [date(2026, 12, 14), date(2026, 12, 15)]
    assert rows[0] == {
        "security_id": "KUBX",
        "date": date(2026, 12, 14),
        "open": 87.18,
        "high": 87.5,
        "low": 86.34,
        "close": 86.36,
        "volume": 3805200.0,
        "source": "twelvedata",
    }
    assert rows[1]["close"] == 87.0


def test_parse_metal_has_no_volume() -> None:
    (row,) = twelvedata.parse("KUBG", GOLD_PAYLOAD)
    assert row["volume"] is None and row["close"] == 3715.0


def test_parse_empty_payload() -> None:
    assert twelvedata.parse("KUBX", {"status": "ok"}) == []


def test_check_errors() -> None:
    assert twelvedata.check("EWJ", ETF_PAYLOAD) is ETF_PAYLOAD
    plan = {"code": 404, "message": "available starting with the Grow plan", "status": "error"}
    with pytest.raises(twelvedata.TwelveDataError, match="404 for XAG/USD: available") as err:
        twelvedata.check("XAG/USD", plan)
    assert not isinstance(err.value, twelvedata.TwelveDataRateLimited)
    with pytest.raises(twelvedata.TwelveDataRateLimited):
        twelvedata.check("SPY", {"code": 429, "message": "out of credits", "status": "error"})
    with pytest.raises(twelvedata.TwelveDataRateLimited):
        twelvedata.check("SPY", {}, http_status=429)
    with pytest.raises(twelvedata.TwelveDataAuthError):
        twelvedata.check("SPY", {"code": 401, "message": "bad key", "status": "error"})


# --- rate limiter and incremental size --------------------------------------------------


async def test_rate_limiter_allows_eight_per_rolling_minute() -> None:
    limiter, clock = fake_limiter()
    for _ in range(8):
        await limiter.acquire()
        clock.now += 1.0
    assert clock.sleeps == []
    await limiter.acquire()  # 9th call at t=8 waits until the first (t=0) leaves the window
    assert clock.sleeps == [52.0]
    assert clock.now == 60.0
    await limiter.acquire()  # t=60: the t=1 call is still inside the window
    assert clock.sleeps == [52.0, 1.0]


async def test_rate_limiter_no_wait_after_window() -> None:
    limiter, clock = fake_limiter()
    for _ in range(8):
        await limiter.acquire()
    clock.now = 60.0
    for _ in range(8):
        await limiter.acquire()
    assert clock.sleeps == []


def test_outputsize_for() -> None:
    today = date(2026, 12, 16)
    assert twelvedata.outputsize_for(None, today) == 5000
    assert twelvedata.outputsize_for(date(2026, 12, 15), today) == 6
    assert twelvedata.outputsize_for(date(2026, 12, 16), today) == 5
    assert twelvedata.outputsize_for(date(2026, 12, 15), today, full=True) == 5000
    assert twelvedata.outputsize_for(date(2000, 1, 1), today) == 5000


# --- instruments and security rows ------------------------------------------------------


def test_instruments_dedupe_and_names() -> None:
    items = twelvedata.instruments(["country", "us_index"])
    symbols = [i.symbol for i in items]
    assert symbols.count("SPY") == 1 and "QQQ" in symbols
    by = {i.symbol: i for i in items}
    assert by["INDA"].name == "iShares MSCI India ETF"
    assert (by["INDA"].country, by["INDA"].region) == ("IN", "Asia-Pacific")
    assert by["VNM"].name == "VanEck Vietnam ETF"
    with pytest.raises(ValueError, match="unknown"):
        twelvedata.instruments(["bonds"])


def test_security_rows_reuse_existing_ids() -> None:
    items = [
        i
        for i in twelvedata.instruments(twelvedata.SET_NAMES)
        if i.symbol in {"SPY", "EWJ", "AAPL", "BRK.B", "XAU/USD"}
    ]
    existing = {"SPY": "KUBSPYOLD000", "AAPL": "KUBAAPLOLD00"}
    rows, ids = twelvedata.security_rows(items, existing)
    by = {r["ticker"]: r for r in rows}
    # Existing stock: id reused, row untouched.
    assert ids["AAPL"] == "KUBAAPLOLD00" and "AAPL" not in by
    # Existing ETF: id reused, enriched, original provenance kept.
    assert ids["SPY"] == "KUBSPYOLD000"
    assert by["SPY"]["asset_class"] == "etf" and "source" not in by["SPY"]
    # New ETF: equity-namespace id so the SEC master can never duplicate it.
    assert ids["EWJ"] == make_security_id("EWJ", AssetClass.EQUITY, Market.US)
    assert by["EWJ"]["source"] == "twelvedata" and by["EWJ"]["country"] == "JP"
    # Missing stock gets created as an equity.
    assert by["BRK.B"]["asset_class"] == "equity"
    assert ids["BRK.B"] == make_security_id("BRK.B", AssetClass.EQUITY, Market.US)
    # Gold: commodity with no market.
    assert ids["XAU/USD"] == make_security_id("XAUUSD", AssetClass.CMDTY)
    assert by["XAUUSD"]["market"] is None and by["XAUUSD"]["asset_class"] == "cmdty"


# --- job: upsert + incremental against a temp DB ----------------------------------------


@respx.mock
async def test_twelvedata_job_incremental_and_upsert(tmp_path: Path) -> None:
    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 't.db').as_posix()}")
    await init_db(engine)
    spy_id = make_security_id("SPY", AssetClass.EQUITY, Market.US)
    async with engine.begin() as conn:
        await upsert(
            conn,
            securities,
            [
                {
                    "security_id": spy_id,
                    "ticker": "SPY",
                    "market": "US",
                    "asset_class": "equity",
                    "name": "SPDR S&P 500 ETF TRUST",
                    "currency": "USD",
                    "is_active": True,
                    "source": "SEC EDGAR",
                }
            ],
        )
        await upsert(
            conn,
            bars_1d,
            [
                {"security_id": spy_id, "date": date(2026, 12, 12), "open": 1.0, "high": 1.0,
                 "low": 1.0, "close": 1.0, "volume": 1.0, "source": "twelvedata"}
            ],
        )  # fmt: skip

    sizes: dict[str, str] = {}

    def respond(request: httpx.Request) -> httpx.Response:
        sym = request.url.params["symbol"]
        sizes[sym] = request.url.params["outputsize"]
        assert request.headers["Authorization"] == "apikey test-key"
        assert "apikey" not in request.url.params  # key never in the URL
        if sym == "XAU/USD":
            return httpx.Response(200, json=GOLD_PAYLOAD)
        if sym == "IWM":
            return httpx.Response(200, json={"code": 404, "message": "nope", "status": "error"})
        return httpx.Response(200, json={**ETF_PAYLOAD, "meta": {"symbol": sym}})

    respx.get(twelvedata.URL).mock(side_effect=respond)
    limiter, clock = fake_limiter()
    results: list[SymbolResult] = []
    async with httpx.AsyncClient() as client:
        total = await _twelvedata_bars(
            engine,
            client,
            "test-key",
            ["us_index", "metals"],
            False,
            limiter=limiter,
            today=date(2026, 12, 16),
            results=results,
        )

    assert sizes["SPY"] == "9"  # 4 days since 12-12, plus 5 overlap
    assert sizes["QQQ"] == "5000" and sizes["XAU/USD"] == "5000"
    by = {r.symbol: r for r in results}
    assert by["IWM"].error and by["IWM"].bars == 0
    assert by["SPY"].bars == 2 and by["SPY"].last == date(2026, 12, 15)
    assert total == 2 * 3 + 1  # SPY, QQQ, DIA (2 each) + gold
    assert clock.sleeps == []  # 5 calls, under the limit

    async with engine.connect() as conn:
        spy_rows = (
            await conn.execute(select(securities).where(securities.c.ticker == "SPY"))
        ).all()
        assert len(spy_rows) == 1  # reused, not duplicated
        assert spy_rows[0].asset_class == "etf" and spy_rows[0].source == "SEC EDGAR"
        count = await conn.scalar(
            select(func.count()).select_from(bars_1d).where(bars_1d.c.security_id == spy_id)
        )
        assert count == 3  # the old bar plus two new ones
    await engine.dispose()


@respx.mock
async def test_twelvedata_job_aborts_when_credits_exhausted(tmp_path: Path) -> None:
    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 't.db').as_posix()}")
    await init_db(engine)
    respx.get(twelvedata.URL).mock(
        return_value=httpx.Response(429, json={"code": 429, "message": "daily", "status": "error"})
    )
    limiter, clock = fake_limiter()
    async with httpx.AsyncClient() as client:
        with pytest.raises(twelvedata.TwelveDataRateLimited):
            await _twelvedata_bars(
                engine, client, "k", ["metals"], False, limiter=limiter, today=date(2026, 12, 16)
            )
    assert clock.sleeps == [twelvedata.RATE_PERIOD]  # waited once, retried once, gave up
    await engine.dispose()
