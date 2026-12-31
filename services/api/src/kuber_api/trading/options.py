"""Option pricing: Black-Scholes-Merton, Greeks, implied volatility, a CRR tree, and payoffs.

Conventions: `t` is years to expiry, `r` and `q` are continuously compounded annual rates, `vol`
is annualised, all as fractions. Vega is per 1 volatility point and theta per calendar day, the
way brokers show them. Standard library only, so the maths runs anywhere the API does.
"""

from __future__ import annotations

import calendar
import math
from dataclasses import dataclass
from datetime import date, timedelta
from itertools import pairwise
from typing import Literal

Kind = Literal["call", "put"]
DAYS = 365.0
MIN_VOL, MAX_VOL = 1e-4, 5.0


def norm_cdf(x: float) -> float:
    return 0.5 * math.erfc(-x / math.sqrt(2.0))


def norm_pdf(x: float) -> float:
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


def intrinsic(kind: Kind, s: float, k: float) -> float:
    return max(0.0, s - k) if kind == "call" else max(0.0, k - s)


@dataclass(frozen=True)
class Greeks:
    price: float
    delta: float
    gamma: float
    theta: float  # per calendar day
    vega: float  # per volatility point
    rho: float  # per percentage point of rates


def _d1d2(
    s: float, k: float, t: float, r: float, vol: float, q: float
) -> tuple[float, float, float]:
    sd = vol * math.sqrt(t)
    d1 = (math.log(s / k) + (r - q + 0.5 * vol * vol) * t) / sd
    return d1, d1 - sd, sd


def price(kind: Kind, s: float, k: float, t: float, r: float, vol: float, q: float = 0.0) -> float:
    """European option value."""
    if s <= 0 or k <= 0:
        raise ValueError("spot and strike must be positive")
    if t <= 0:
        return intrinsic(kind, s, k)
    if vol <= 0:
        return intrinsic(kind, s * math.exp(-q * t), k * math.exp(-r * t))
    d1, d2, _ = _d1d2(s, k, t, r, vol, q)
    fs, fk = s * math.exp(-q * t), k * math.exp(-r * t)
    if kind == "call":
        return fs * norm_cdf(d1) - fk * norm_cdf(d2)
    return fk * norm_cdf(-d2) - fs * norm_cdf(-d1)


def greeks(
    kind: Kind, s: float, k: float, t: float, r: float, vol: float, q: float = 0.0
) -> Greeks:
    value = price(kind, s, k, t, r, vol, q)
    if t <= 0 or vol <= 0:
        itm = intrinsic(kind, s, k) > 0
        return Greeks(value, (1.0 if kind == "call" else -1.0) if itm else 0.0, 0, 0, 0, 0)
    d1, d2, sd = _d1d2(s, k, t, r, vol, q)
    dq, dr = math.exp(-q * t), math.exp(-r * t)
    gamma = dq * norm_pdf(d1) / (s * sd)
    vega = s * dq * norm_pdf(d1) * math.sqrt(t)
    decay = -s * dq * norm_pdf(d1) * vol / (2 * math.sqrt(t))
    if kind == "call":
        delta = dq * norm_cdf(d1)
        theta = decay - r * k * dr * norm_cdf(d2) + q * s * dq * norm_cdf(d1)
        rho = k * t * dr * norm_cdf(d2)
    else:
        delta = -dq * norm_cdf(-d1)
        theta = decay + r * k * dr * norm_cdf(-d2) - q * s * dq * norm_cdf(-d1)
        rho = -k * t * dr * norm_cdf(-d2)
    return Greeks(value, delta, gamma, theta / DAYS, vega / 100, rho / 100)


def implied_vol(
    kind: Kind, premium: float, s: float, k: float, t: float, r: float, q: float = 0.0
) -> float | None:
    """Volatility that reproduces `premium`, by bisection; None if no volatility can."""
    if t <= 0 or premium <= 0:
        return None
    lo, hi = MIN_VOL, MAX_VOL
    if not price(kind, s, k, t, r, lo, q) <= premium <= price(kind, s, k, t, r, hi, q):
        return None
    for _ in range(100):
        mid = 0.5 * (lo + hi)
        if price(kind, s, k, t, r, mid, q) < premium:
            lo = mid
        else:
            hi = mid
        if hi - lo < 1e-8:
            break
    return 0.5 * (lo + hi)


def american_price(
    kind: Kind, s: float, k: float, t: float, r: float, vol: float, q: float = 0.0, steps: int = 101
) -> float:
    """American option value on a Cox-Ross-Rubinstein tree (early exercise checked at each node)."""
    if t <= 0 or vol <= 0:
        return max(intrinsic(kind, s, k), price(kind, s, k, max(t, 0), r, max(vol, 0), q))
    dt = t / steps
    u = math.exp(vol * math.sqrt(dt))
    d = 1 / u
    p = (math.exp((r - q) * dt) - d) / (u - d)
    if not 0 < p < 1:
        # Drift too large for the step size: the European value floored at exercise is safe.
        return max(intrinsic(kind, s, k), price(kind, s, k, t, r, vol, q))
    disc = math.exp(-r * dt)
    values = [intrinsic(kind, s * u ** (2 * i - steps), k) for i in range(steps + 1)]
    for n in range(steps - 1, -1, -1):
        for i in range(n + 1):
            hold = disc * (p * values[i + 1] + (1 - p) * values[i])
            values[i] = max(hold, intrinsic(kind, s * u ** (2 * i - n), k))
    return values[0]


def prob_above(s: float, level: float, t: float, r: float, vol: float, q: float = 0.0) -> float:
    """Risk-neutral probability that the price ends above `level`."""
    if level <= 0:
        return 1.0
    if t <= 0 or vol <= 0:
        return 1.0 if s > level else 0.0
    return norm_cdf(_d1d2(s, level, t, r, vol, q)[1])


# ── Multi-leg positions ──────────────────────────────────────────────────────


@dataclass(frozen=True)
class Leg:
    """`side` is +1 bought, -1 sold; `kind` 'stock' is the underlying itself at `premium`."""

    kind: Literal["call", "put", "stock"]
    side: int
    strike: float
    premium: float
    quantity: float = 1.0

    def pnl(self, s: float) -> float:
        value = s if self.kind == "stock" else intrinsic(self.kind, s, self.strike)
        return self.side * self.quantity * (value - self.premium)


@dataclass(frozen=True)
class Payoff:
    max_profit: float | None  # None: unlimited
    max_loss: float | None  # negative number; None: unlimited
    breakevens: list[float]
    net_premium: float  # positive: paid, negative: received


def payoff(legs: list[Leg]) -> Payoff:
    """Exact profit, loss and break-evens at expiry (the payoff is linear between strikes)."""
    if not legs:
        raise ValueError("at least one leg is needed")
    knots = sorted({0.0, *(leg.strike for leg in legs if leg.kind != "stock")})
    values = [sum(leg.pnl(x) for leg in legs) for x in knots]
    slope = sum(leg.side * leg.quantity for leg in legs if leg.kind in ("call", "stock"))
    breaks: list[float] = []
    for (x0, y0), (x1, y1) in zip(
        zip(knots, values, strict=True), zip(knots[1:], values[1:], strict=True), strict=False
    ):
        if y0 == 0:
            breaks.append(x0)
        elif y0 * y1 < 0:
            breaks.append(x0 + (x1 - x0) * -y0 / (y1 - y0))
    if values[-1] == 0:
        breaks.append(knots[-1])
    elif slope and values[-1] * slope < 0:
        breaks.append(knots[-1] - values[-1] / slope)
    return Payoff(
        max_profit=None if slope > 1e-12 else max(values),
        max_loss=None if slope < -1e-12 else min(values),
        breakevens=[b for b in breaks if b > 0],
        net_premium=sum(g.side * g.quantity * g.premium for g in legs if g.kind != "stock"),
    )


def prob_of_profit(
    legs: list[Leg], s: float, t: float, r: float, vol: float, q: float = 0.0
) -> float:
    """Risk-neutral chance the position ends with a profit, from its break-even points."""
    edges = [0.0, *payoff(legs).breakevens, math.inf]
    total = 0.0
    for a, b in pairwise(edges):
        mid = (a + b) / 2 if math.isfinite(b) else (a or s) * 2
        if sum(leg.pnl(mid) for leg in legs) > 0:
            above_b = prob_above(s, b, t, r, vol, q) if math.isfinite(b) else 0.0
            total += prob_above(s, a, t, r, vol, q) - above_b
    return min(1.0, max(0.0, total))


# ── Contracts ────────────────────────────────────────────────────────────────


def strike_step(spot: float) -> float:
    """A round strike interval near 2.5% of the price: 1, 2.5, 5, 10, 25, 50, 100..."""
    if spot <= 0:
        raise ValueError("spot must be positive")
    raw = spot * 0.02
    base = 10.0 ** math.floor(math.log10(raw))
    return next(m * base for m in (1, 2.5, 5, 10) if m * base >= raw * 0.999)


def strikes_around(spot: float, count: int = 8, step: float | None = None) -> list[float]:
    step = step or strike_step(spot)
    mid = round(spot / step)
    return [round((mid + i) * step, 6) for i in range(-count, count + 1) if mid + i > 0]


def nth_weekday(year: int, month: int, weekday: int, n: int) -> date:
    first = date(year, month, 1)
    return first + timedelta(days=(weekday - first.weekday()) % 7 + 7 * (n - 1))


def last_weekday(year: int, month: int, weekday: int) -> date:
    end = date(year, month, calendar.monthrange(year, month)[1])
    return end - timedelta(days=(end.weekday() - weekday) % 7)


def monthly_expiries(
    today: date, rule: Literal["third_friday", "last_tuesday", "last_friday"], count: int = 3
) -> list[date]:
    """The next `count` monthly expiries after today. Exchange holidays can move the real date."""
    out: list[date] = []
    y, m = today.year, today.month
    while len(out) < count:
        if rule == "third_friday":
            d = nth_weekday(y, m, 4, 3)
        else:
            d = last_weekday(y, m, 1 if rule == "last_tuesday" else 4)
        if d > today:
            out.append(d)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out
