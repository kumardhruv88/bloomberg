import math
from datetime import date

import pytest
from kuber_api.trading import options as o


def test_black_scholes_matches_hull_example() -> None:
    # Hull, Options, Futures and Other Derivatives: S=42, K=40, r=10%, vol=20%, T=0.5.
    assert o.price("call", 42, 40, 0.5, 0.10, 0.20) == pytest.approx(4.76, abs=0.005)
    assert o.price("put", 42, 40, 0.5, 0.10, 0.20) == pytest.approx(0.81, abs=0.005)


@pytest.mark.parametrize("k", [80.0, 100.0, 125.0])
def test_put_call_parity_with_dividends(k: float) -> None:
    s, t, r, vol, q = 100.0, 0.75, 0.05, 0.3, 0.02
    c, p = o.price("call", s, k, t, r, vol, q), o.price("put", s, k, t, r, vol, q)
    assert c - p == pytest.approx(s * math.exp(-q * t) - k * math.exp(-r * t), abs=1e-10)


@pytest.mark.parametrize("kind", ["call", "put"])
def test_greeks_match_finite_differences(kind: o.Kind) -> None:
    s, k, t, r, vol, q = 100.0, 105.0, 0.5, 0.05, 0.25, 0.01
    g = o.greeks(kind, s, k, t, r, vol, q)

    def f(s: float = s, t: float = t, r: float = r, vol: float = vol) -> float:
        return o.price(kind, s, k, t, r, vol, q)

    h = 1e-3
    assert g.delta == pytest.approx((f(s=s + h) - f(s=s - h)) / (2 * h), abs=1e-6)
    assert g.gamma == pytest.approx((f(s=s + h) - 2 * f() + f(s=s - h)) / h**2, abs=1e-5)
    assert g.vega == pytest.approx((f(vol=vol + h) - f(vol=vol - h)) / (2 * h) / 100, abs=1e-6)
    assert g.rho == pytest.approx((f(r=r + h) - f(r=r - h)) / (2 * h) / 100, abs=1e-6)
    assert g.theta == pytest.approx(-(f(t=t + h) - f(t=t - h)) / (2 * h) / 365, abs=1e-6)


def test_implied_vol_round_trip_and_impossible_price() -> None:
    premium = o.price("put", 100, 90, 0.25, 0.05, 0.42)
    assert o.implied_vol("put", premium, 100, 90, 0.25, 0.05) == pytest.approx(0.42, abs=1e-5)
    assert o.implied_vol("call", 150, 100, 90, 0.25, 0.05) is None


def test_american_put_is_worth_more_and_call_the_same() -> None:
    args = (50.0, 50.0, 5 / 12, 0.10, 0.40)
    assert o.american_price("put", *args) == pytest.approx(4.28, abs=0.03)  # Hull's tree example
    assert o.american_price("put", *args) > o.price("put", *args)
    assert o.american_price("call", *args) == pytest.approx(o.price("call", *args), abs=0.03)


def test_payoffs() -> None:
    long_call = o.payoff([o.Leg("call", 1, 100, 5)])
    assert (long_call.max_profit, long_call.max_loss, long_call.breakevens) == (None, -5, [105])
    short_call = o.payoff([o.Leg("call", -1, 100, 5)])
    assert (short_call.max_profit, short_call.max_loss) == (5, None)
    spread = o.payoff([o.Leg("call", 1, 100, 5), o.Leg("call", -1, 110, 2)])
    assert (spread.max_profit, spread.max_loss, spread.breakevens) == (7, -3, [103])
    straddle = o.payoff([o.Leg("call", 1, 100, 5), o.Leg("put", 1, 100, 4)])
    assert straddle.breakevens == [91, 109]
    covered = o.payoff([o.Leg("stock", 1, 0, 100), o.Leg("call", -1, 110, 3)])
    assert (covered.max_profit, covered.max_loss, covered.breakevens) == (13, -97, [97])


def test_prob_of_profit_splits_between_buyer_and_seller() -> None:
    args = (100.0, 0.25, 0.04, 0.3)
    buy = o.prob_of_profit([o.Leg("call", 1, 100, 6)], *args)
    sell = o.prob_of_profit([o.Leg("call", -1, 100, 6)], *args)
    assert 0 < buy < 0.5 < sell < 1
    assert buy + sell == pytest.approx(1)


def test_strikes_and_expiries() -> None:
    assert o.strike_step(200) == 5
    assert o.strikes_around(101, 2) == [95.0, 97.5, 100.0, 102.5, 105.0]
    assert o.monthly_expiries(date(2026, 12, 31), "third_friday", 2) == [
        date(2027, 1, 15),
        date(2027, 2, 19),
    ]
    assert o.monthly_expiries(date(2026, 12, 29), "last_tuesday", 1) == [date(2027, 1, 26)]
