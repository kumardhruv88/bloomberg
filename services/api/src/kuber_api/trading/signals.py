"""The signal engine: published price factors, ranked within a market, with fixed weights.

Every number is computed here, in code. The language model may explain a view but cannot change
it. Weights are fixed judgement, not fitted: the data is too short to fit them honestly.
Sources for each factor are in docs/26.

  momentum   0.5 * z(r12/vol) + 0.5 * z(r6/vol), skipping the latest month (NSE index method;
             Jegadeesh & Titman 1993)
  low_vol    -(one-year volatility)                 (Frazzini & Pedersen 2014; Joshipura 2020)
  high_52w   price / one-year high                  (George & Hwang 2004)
  trend      sign of the one-year return            (Moskowitz, Ooi & Pedersen 2012)
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

from kuber_api.trading import indicators as ind
from kuber_api.trading.bars import Bar

MONTH, HALF_YEAR, YEAR = 21, 126, 252
MIN_SESSIONS = 230
WEIGHTS: dict[str, dict[str, float]] = {
    "US": {"momentum": 0.40, "low_vol": 0.25, "trend": 0.20, "high_52w": 0.15},
    "IN": {"momentum": 0.45, "low_vol": 0.35, "high_52w": 0.20},
}
LABELS = {
    "momentum": "Momentum",
    "low_vol": "Low volatility",
    "high_52w": "Near its yearly high",
    "trend": "One-year trend",
}

View = Literal["shortlist", "watch", "neutral", "avoid"]
VIEW_ORDER: tuple[View, ...] = ("avoid", "neutral", "watch", "shortlist")


@dataclass(frozen=True)
class Raw:
    """One security's factor inputs."""

    r12: float
    r6: float
    r1: float
    trend_return: float
    vol: float
    high_ratio: float

    @property
    def risk_adjusted_12(self) -> float:
        return self.r12 / self.vol if self.vol > 1e-6 else 0.0

    @property
    def risk_adjusted_6(self) -> float:
        return self.r6 / self.vol if self.vol > 1e-6 else 0.0


def raw_factors(closes: Sequence[float]) -> Raw | None:
    """Factor inputs from adjusted closes, or None without about a year of history. India's
    store starts in November 2025, so 'one year' may be as short as MIN_SESSIONS there."""
    n = len(closes)
    if n < MIN_SESSIONS:
        return None
    year = min(YEAR, n - 1)
    vol = ind.close_vol(closes, year)
    r12 = ind.total_return(closes, year, MONTH)
    r6 = ind.total_return(closes, HALF_YEAR + MONTH, MONTH)
    r1 = ind.total_return(closes, MONTH)
    trend = ind.total_return(closes, year)
    if vol is None or r12 is None or r6 is None or r1 is None or trend is None:
        return None
    return Raw(r12, r6, r1, trend, vol, closes[-1] / max(closes[-(year + 1) :]))


def rank_z(values: Sequence[float]) -> list[float]:
    """z-scores of ranks (Asness, Frazzini & Pedersen): outliers cannot dominate. Ties share."""
    n = len(values)
    if n < 2:
        return [0.0] * n
    order = sorted(range(n), key=values.__getitem__)
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2
        i = j + 1
    m, sd = ind.mean(ranks), ind.stdev(ranks)
    return [(r - m) / sd if sd > 0 else 0.0 for r in ranks]


@dataclass(frozen=True)
class Scored:
    score: float  # percentile within the group, 0-100
    contributions: dict[str, float]  # weight x z, summing to the composite


def score_group(raws: Sequence[Raw], market: str) -> list[Scored]:
    """Rank a group of comparable securities. Order of the output matches the input."""
    weights = WEIGHTS.get(market, WEIGHTS["US"])
    z = {
        "low_vol": rank_z([-r.vol for r in raws]),
        "high_52w": rank_z([r.high_ratio for r in raws]),
        "trend": [math.copysign(1.0, r.trend_return) if r.trend_return else 0.0 for r in raws],
    }
    z12, z6 = rank_z([r.risk_adjusted_12 for r in raws]), rank_z([r.risk_adjusted_6 for r in raws])
    z["momentum"] = [0.5 * a + 0.5 * b for a, b in zip(z12, z6, strict=True)]
    parts = [{k: w * z[k][i] for k, w in weights.items()} for i in range(len(raws))]
    totals = [sum(p.values()) for p in parts]
    out = []
    for i, total in enumerate(totals):
        below = sum(t < total for t in totals)
        ties = sum(t == total for t in totals)
        pct = 100 * (below + 0.5 * ties) / len(totals)
        out.append(Scored(round(pct, 1), {k: round(v, 3) for k, v in parts[i].items()}))
    return out


def score_absolute(raw: Raw) -> Scored:
    """For coins and currencies, where there are too few to rank: how strong the asset's own
    trend is, as 50 + 25 x (r12/vol and r6/vol averaged), capped to 0-100."""
    strength = 0.5 * raw.risk_adjusted_12 + 0.5 * raw.risk_adjusted_6
    return Scored(
        round(min(100.0, max(0.0, 50 + 25 * strength)), 1), {"momentum": round(strength, 3)}
    )


@dataclass(frozen=True)
class Regime:
    """Market state. Momentum crashes follow falls with high volatility (Daniel & Moskowitz)."""

    below_year_ago: bool
    high_vol: bool

    @property
    def stressed(self) -> bool:
        return self.below_year_ago and self.high_vol


def regime_of(closes: Sequence[float]) -> Regime | None:
    if len(closes) < MIN_SESSIONS:
        return None
    year = min(YEAR, len(closes) - 1)
    recent, usual = ind.close_vol(closes, MONTH), ind.close_vol(closes, year)
    change = ind.total_return(closes, year)
    if recent is None or usual is None or change is None:
        return None
    return Regime(change < 0, recent > 1.25 * usual)


@dataclass
class Verdict:
    view: View
    cautions: list[str] = field(default_factory=list)


def view_for(
    score: float, raw: Raw, regime: Regime | None = None, rsi: float | None = None
) -> Verdict:
    """The view from the score, then caps that can only lower it."""
    view: View = (
        "shortlist"
        if score >= 80
        else "watch"
        if score >= 60
        else "neutral"
        if score >= 35
        else "avoid"
    )
    cautions: list[str] = []

    def cap(at: View) -> None:
        nonlocal view
        if VIEW_ORDER.index(view) > VIEW_ORDER.index(at):
            view = at

    if raw.trend_return < 0:
        cap("neutral")
        cautions.append("The price is lower than a year ago, so the trend is against buyers.")
    if regime and regime.stressed:
        cap("watch")
        cautions.append(
            "The wider market is down over the year and unusually volatile. Momentum has failed "
            "badly in rebounds from markets like this."
        )
    if raw.r1 > 0.20 or (rsi is not None and rsi > 75):
        cap("watch")
        cautions.append("It has risen fast in the past month. Sharp one-month rises often pause.")
    if raw.vol > 0.60:
        cautions.append("It swings far more than most assets, so a small position is still risky.")
    return Verdict(view, cautions)


# ── Position sizing ──────────────────────────────────────────────────────────

RISK_BUDGET = {"conservative": 0.005, "moderate": 0.01, "aggressive": 0.02}
MAX_WEIGHT = {"conservative": 0.05, "moderate": 0.10, "aggressive": 0.15}
VOL_TARGET = {"conservative": 0.08, "moderate": 0.12, "aggressive": 0.18}
STOP_ATRS = 3.0


@dataclass(frozen=True)
class Plan:
    quantity: float
    value: float
    weight: float
    stop: float
    loss_at_stop: float
    limited_by: Literal["risk budget", "volatility target", "position cap"]


def position_plan(
    price: float,
    atr: float,
    vol: float,
    account: float,
    risk: str = "moderate",
    fractional: bool = False,
) -> Plan | None:
    """The smallest of three limits: the loss if the stop is hit (risk budget over 3 ATR), a
    volatility target over the security's volatility, and a cap on any one position."""
    if min(price, atr, vol, account) <= 0:
        return None
    risk = risk if risk in RISK_BUDGET else "moderate"
    distance = min(STOP_ATRS * atr, 0.9 * price)
    sizes: dict[Literal["risk budget", "volatility target", "position cap"], float] = {
        "risk budget": RISK_BUDGET[risk] * account / distance,
        # A tenth of the volatility budget goes to any one position.
        "volatility target": VOL_TARGET[risk] / vol * account * 0.10 / price,
        "position cap": MAX_WEIGHT[risk] * account / price,
    }
    limited = min(sizes, key=sizes.__getitem__)
    qty = sizes[limited] if fractional else math.floor(sizes[limited])
    value = qty * price
    return Plan(qty, value, value / account, price - distance, qty * distance, limited)


def atr_of(bars: Sequence[Bar]) -> float | None:
    return ind.atr(bars[-120:])


# ── When to enter and leave ──────────────────────────────────────────────────


@dataclass(frozen=True)
class Rule:
    """One condition, checked in code. `level` is a price or score to watch."""

    text: str
    met: bool
    level: float | None = None


@dataclass(frozen=True)
class Timing:
    enter: list[Rule]
    leave: list[Rule]


def timing_rules(
    bars: Sequence[Bar], score: float, raw: Raw, results_in_days: int | None = None
) -> Timing:
    """Rules for when a purchase would fit the method, and when a holding would no longer."""
    closes = [b.close for b in bars]
    price = closes[-1]
    average = ind.sma(closes, 200)
    atr = atr_of(bars)
    enter = [
        Rule("It ranks in the top fifth of its group", score >= 80, 80.0),
        Rule("It is higher than a year ago", raw.trend_return > 0),
        Rule("It has not risen more than 20% in a month", raw.r1 <= 0.20),
    ]
    leave = [Rule("It drops out of the top two fifths of its group", score < 60, 60.0)]
    if average:
        enter.insert(1, Rule("The price is above its 200-day average", price > average, average))
        leave.append(Rule("The price falls below its 200-day average", price < average, average))
    if atr:
        # Chandelier exit: a stop that follows the 22-day high up and never moves down with price.
        stop = max(b.high for b in bars[-22:]) - STOP_ATRS * atr
        leave.append(Rule("The price falls below its trailing stop", price < stop, stop))
    if results_in_days is not None:
        enter.append(Rule("No results are due within a week", not 0 <= results_in_days <= 7))
    return Timing(enter, leave)
