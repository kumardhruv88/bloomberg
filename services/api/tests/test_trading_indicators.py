import math
import random
from datetime import date, timedelta

import pytest
from kuber_api.trading import indicators as ind
from kuber_api.trading.bars import Bar, adjust


def series(closes: list[float]) -> list[Bar]:
    d0 = date(2026, 1, 1)
    return [
        Bar(d0 + timedelta(days=i), c, c * 1.01, c * 0.99, c, 1000.0) for i, c in enumerate(closes)
    ]


def test_bonus_issue_is_adjusted_and_latest_price_kept() -> None:
    bars, actions = adjust(series([100, 102, 51.5, 52]))  # 1:1 bonus on day 3
    assert [round(a.factor, 3) for a in actions] == [0.5]
    assert [b.close for b in bars] == [50, 51, 51.5, 52]
    assert bars[0].volume == 2000


def test_two_actions_compound_and_a_reverse_split_is_handled() -> None:
    bars, actions = adjust(series([1000, 100, 101, 50.5]))
    assert len(actions) == 2
    assert bars[0].close == pytest.approx(50)
    up, _ = adjust(series([10, 100, 101]))
    assert up[0].close == pytest.approx(100)


def test_a_real_crash_is_left_alone() -> None:
    bars, actions = adjust(series([100, 75, 74]))
    assert not actions
    assert bars[0].close == 100


def test_momentum_skips_the_latest_month() -> None:
    closes = [100.0] * 231 + [150.0] + [75.0] * 21
    assert len(closes) == 253
    assert ind.total_return(closes, 252, 21) == pytest.approx(0.5)
    assert ind.total_return(closes[1:], 252, 21) is None


def test_rsi_limits() -> None:
    assert ind.rsi([float(i) for i in range(1, 40)]) == 100
    assert ind.rsi([5.0] * 40) == 50
    assert ind.rsi([1.0, 2.0]) is None


def test_volatility_estimators_recover_a_known_volatility() -> None:
    rng = random.Random(7)
    daily, steps = 0.25 / math.sqrt(252), 60
    bars, price = [], 100.0
    for i in range(600):
        path = [price]
        for _ in range(steps):
            path.append(path[-1] * math.exp(rng.gauss(0, daily / math.sqrt(steps))))
        bars.append(
            Bar(date(2024, 1, 1) + timedelta(days=i), price, max(path), min(path), path[-1], 1)
        )
        price = path[-1]
    closes = [b.close for b in bars]
    assert ind.close_vol(closes, 500) == pytest.approx(0.25, rel=0.1)
    assert ind.yang_zhang_vol(bars, 500) == pytest.approx(0.25, rel=0.12)
    assert ind.ewma_vol(closes) == pytest.approx(0.25, rel=0.4)


def test_drawdown_and_atr() -> None:
    assert ind.max_drawdown([100, 120, 60, 90]) == pytest.approx(0.5)
    assert ind.atr(series([100.0] * 30)) == pytest.approx(2.0)
