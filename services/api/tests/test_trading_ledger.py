"""The record of past views, its grading, and proof that signals never look ahead."""

import asyncio
import math
from datetime import date, timedelta
from typing import Any

from fastapi.testclient import TestClient
from kuber_api.trading import backtest
from kuber_api.trading.ledger import Call, grade, rank_correlation, record
from kuber_core.db import trading_calls
from sqlalchemy import select

from .test_trading_api import desk  # noqa: F401  (pytest fixture)

START = date(2025, 1, 1)


def _prices(n: int = 60) -> dict[str, list[tuple[date, float]]]:
    # s5 grows fastest, s0 slowest.
    return {
        f"s{k}": [(START + timedelta(days=i), 100 * (1 + k / 1000) ** i) for i in range(n)]
        for k in range(6)
    }


def _calls(day: int = 0, flip: bool = False) -> list[Call]:
    made = START + timedelta(days=day)
    return [
        Call("rules", made, f"s{k}", "g", "shortlist" if (k == 5) != flip else "avoid",
             float(-k if flip else k))
        for k in range(6)
    ]  # fmt: skip


def test_good_and_bad_rankings_are_told_apart() -> None:
    good = grade(_calls(), _prices(), 21)["sources"]["rules"]
    assert good["graded"] == 6 and math.isclose(good["rank_correlation"], 1)
    assert good["views"]["shortlist"]["beat_group"] == 1
    bad = grade(_calls(flip=True), _prices(), 21)["sources"]["rules"]
    assert math.isclose(bad["rank_correlation"], -1)
    assert abs(sum(v["count"] * v["average_excess"] for v in good["views"].values())) < 1e-12


def test_recent_calls_wait_and_small_samples_are_flagged() -> None:
    out = grade(_calls(50), _prices(), 21)
    assert out["waiting"] == 6 and out["sources"]["rules"]["graded"] == 0
    assert not grade(_calls(), _prices(), 21)["enough"]
    assert rank_correlation([1, 1, 1], [1, 2, 3]) is None


def test_a_recorded_view_cannot_be_rewritten(desk: TestClient) -> None:  # noqa: F811
    engine: Any = desk.app.state.engine  # type: ignore[attr-defined]

    async def go() -> list[Any]:
        first = Call("rules", START, "s1", "g", "avoid", 5)
        assert await record(engine, [first]) == 1
        assert await record(engine, [Call("rules", START, "s1", "g", "shortlist", 99)]) == 0
        async with engine.connect() as conn:
            q = select(trading_calls.c.view).where(trading_calls.c.made_on == START)
            return list((await conn.execute(q)).scalars())

    assert asyncio.run(go()) == ["avoid"]


def test_publishing_a_ranking_records_it_except_for_india(desk: TestClient) -> None:  # noqa: F811
    desk.get("/v1/trading/ideas?group=india_stocks")
    assert desk.get("/v1/trading/scorecard").json()["data"]["calls"] == 0
    desk.get("/v1/trading/ideas?group=us_stocks")
    card = desk.get("/v1/trading/scorecard").json()["data"]
    assert card["calls"] == 7 and card["horizons"][0]["waiting"] == 7


def test_the_backtest_never_looks_ahead() -> None:
    """Cutting off the future must not change a single day of the past."""
    n = 700
    dates = [START + timedelta(days=i) for i in range(n)]
    closes = {
        f"s{k}": [
            100 * math.exp(0.0004 * k * i / 5 + 0.05 * math.sin(i / (9 + k))) for i in range(n)
        ]
        for k in range(10)
    }
    full = backtest.run(dates, closes, "US", 0.001)
    cut = backtest.run(dates[:600], {s: c[:600] for s, c in closes.items()}, "US", 0.001)
    assert full and cut
    # The last day is left out: a month end is only known once the next session exists.
    assert cut.strategy[:-1] == full.strategy[: len(cut.strategy) - 1]
