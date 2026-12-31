import math
import random
from datetime import date, timedelta

import pytest
from kuber_api.trading import backtest as bt
from kuber_api.trading import signals as s


def path(drift: float, vol: float, n: int = 300, seed: int = 1) -> list[float]:
    rng = random.Random(seed)
    out = [100.0]
    for _ in range(n - 1):
        out.append(out[-1] * math.exp(rng.gauss(drift / 252, vol / math.sqrt(252))))
    return out


def test_needs_most_of_a_year() -> None:
    assert s.raw_factors(path(0.1, 0.2, 200)) is None
    assert s.raw_factors(path(0.1, 0.2, 240)) is not None


def test_rank_z_ignores_outliers_and_shares_ties() -> None:
    assert s.rank_z([1, 2, 1000]) == s.rank_z([1, 2, 3]) == pytest.approx([-1, 0, 1])
    assert s.rank_z([5, 5]) == [0, 0]


def test_a_steady_riser_outranks_a_volatile_faller() -> None:
    raws = [s.raw_factors(path(d, v, seed=i)) for i, (d, v) in enumerate(
        [(0.6, 0.12), (0.1, 0.2), (0.0, 0.3), (-0.2, 0.3), (-0.8, 0.5)]
    )]  # fmt: skip
    scored = s.score_group([r for r in raws if r], "US")
    assert scored[0].score == 90 and scored[-1].score == 10
    assert set(scored[0].contributions) == set(s.WEIGHTS["US"])
    for weights in s.WEIGHTS.values():
        assert sum(weights.values()) == pytest.approx(1)


def raw(**kw: float) -> s.Raw:
    base = {"r12": 0.3, "r6": 0.2, "r1": 0.02, "trend_return": 0.3, "vol": 0.2, "high_ratio": 0.98}
    return s.Raw(**{**base, **kw})


def test_cautions_only_ever_lower_the_view() -> None:
    assert s.view_for(90, raw()).view == "buy_candidate"
    assert s.view_for(90, raw(trend_return=-0.1)).view == "neutral"
    assert s.view_for(90, raw(), s.Regime(True, True)).view == "watch"
    assert s.view_for(90, raw(r1=0.3)).view == "watch"
    assert s.view_for(20, raw(r1=0.3, trend_return=-0.1), s.Regime(True, True)).view == "avoid"


def test_position_is_the_tightest_of_three_limits() -> None:
    plan = s.position_plan(price=100, atr=2, vol=0.2, account=100_000)
    assert plan is not None
    assert plan.limited_by == "volatility target" and plan.quantity == 60
    assert plan.stop == 94 and plan.loss_at_stop == 360
    wild = s.position_plan(price=100, atr=30, vol=0.2, account=100_000)
    assert wild is not None and wild.limited_by == "risk budget"
    assert wild.loss_at_stop <= 1000
    assert s.position_plan(100, 0, 0.2, 1000) is None


def weekdays(n: int) -> list[date]:
    out, d = [], date(2020, 1, 1)
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


def test_backtest_finds_persistent_winners_and_charges_costs() -> None:
    n = 900
    closes = {f"S{i}": path(-0.3 + 0.08 * i, 0.15, n, seed=i) for i in range(10)}
    free = bt.run(weekdays(n), closes, "US", 0.0)
    paid = bt.run(weekdays(n), closes, "US", 0.01)
    assert free and paid
    assert free.strategy_stats.cagr > free.benchmark_stats.cagr + 0.1
    assert free.excess_t > 3 and free.deflated_sharpe > 0.95
    assert paid.strategy[-1] < free.strategy[-1]
    assert len(free.dates) == len(free.strategy) == len(free.benchmark)


def test_noise_is_not_called_skill() -> None:
    lucky = 0
    for k in range(12):
        closes = {f"S{i}": path(0.08, 0.2, 700, seed=100 * k + i) for i in range(10)}
        result = bt.run(weekdays(700), closes, "US", 0.001)
        assert result
        lucky += result.deflated_sharpe > 0.95
    assert lucky <= 2


def test_signals_never_see_the_future() -> None:
    """Changing prices after a date must not change returns up to that date."""
    n, cut = 700, 550
    closes = {f"S{i}": path(0.05 * i, 0.2, n, seed=i) for i in range(8)}
    altered = {
        k: v[:cut] + [x * (1 + i % 3) for i, x in enumerate(v[cut:])] for k, v in closes.items()
    }
    a, b = (bt.run(weekdays(n), c, "US", 0.001) for c in (closes, altered))
    assert a and b
    upto = [i for i, d in enumerate(a.dates) if d < weekdays(n)[cut]]
    assert [a.strategy[i] for i in upto] == pytest.approx([b.strategy[i] for i in upto])


def test_more_trials_deflate_the_same_record() -> None:
    rets = [0.001 + 0.01 * math.sin(i) for i in range(500)]
    assert bt.deflated_sharpe(rets, 1) > bt.deflated_sharpe(rets, 50)
