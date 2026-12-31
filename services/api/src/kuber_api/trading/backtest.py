"""Backtest of the signal engine's own rules, with costs and a test for luck.

Method: signals at each month's close, trades at the next session's close, so nothing uses a price
it could not have known. The strategy holds the top fifth by score and keeps a holding until it
leaves the top two fifths, which cuts turnover (Novy-Marx & Velikov 2016). It is compared with
owning every stock in the same group equally: both sides then share the same survivorship bias.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from statistics import NormalDist

from kuber_api.trading import indicators as ind
from kuber_api.trading.signals import MIN_SESSIONS, YEAR, raw_factors, score_group

EULER_GAMMA = 0.5772156649
_N = NormalDist()


@dataclass(frozen=True)
class Stats:
    cagr: float
    volatility: float
    sharpe: float
    max_drawdown: float
    total_return: float


@dataclass(frozen=True)
class Result:
    dates: list[date]
    strategy: list[float]  # growth of 1
    benchmark: list[float]
    strategy_stats: Stats
    benchmark_stats: Stats
    excess_t: float  # t-statistic of the daily excess return
    deflated_sharpe: float  # probability the excess Sharpe beats luck, given `trials`
    trials: int
    annual_turnover: float
    cost_rate: float
    rebalances: int
    group_size: int


def stats_of(rets: Sequence[float]) -> Stats:
    curve = growth(rets)
    years = len(rets) / YEAR
    return Stats(
        cagr=curve[-1] ** (1 / years) - 1 if curve[-1] > 0 and years > 0 else -1.0,
        volatility=ind.stdev(rets) * math.sqrt(YEAR),
        sharpe=ind.sharpe(rets),
        max_drawdown=ind.max_drawdown(curve),
        total_return=curve[-1] - 1,
    )


def growth(rets: Sequence[float]) -> list[float]:
    out = [1.0]
    for r in rets:
        out.append(out[-1] * (1 + r))
    return out


def deflated_sharpe(
    rets: Sequence[float], trials: int, trial_variance: float | None = None
) -> float:
    """Bailey & Lopez de Prado (2014): the chance the true Sharpe ratio is above what the best of
    `trials` skill-less strategies would show, allowing for skew and fat tails."""
    n = len(rets)
    sd = ind.stdev(rets)
    if n < 30 or sd <= 1e-12:
        return 0.0
    m = ind.mean(rets)
    sr = m / sd
    skew = sum(((r - m) / sd) ** 3 for r in rets) / n
    kurt = sum(((r - m) / sd) ** 4 for r in rets) / n
    sr0 = 0.0
    if trials > 1:
        # Without the trials' own results, use the variance of a Sharpe estimate with no skill.
        v = trial_variance if trial_variance is not None else 1 / (n - 1)
        sr0 = math.sqrt(v) * (
            (1 - EULER_GAMMA) * _N.inv_cdf(1 - 1 / trials)
            + EULER_GAMMA * _N.inv_cdf(1 - 1 / (trials * math.e))
        )
    denom = 1 - skew * sr + (kurt - 1) / 4 * sr * sr
    return _N.cdf((sr - sr0) * math.sqrt(n - 1) / math.sqrt(max(denom, 1e-9)))


def month_ends(dates: Sequence[date]) -> list[int]:
    return [
        i
        for i in range(len(dates) - 1)
        if (dates[i].year, dates[i].month) != (dates[i + 1].year, dates[i + 1].month)
    ]


def run(
    dates: Sequence[date],
    closes: dict[str, list[float]],
    market: str,
    cost_round_trip: float,
    trials: int = 1,
) -> Result | None:
    """`closes` are adjusted and aligned to `dates`. Returns None without enough history."""
    names = sorted(closes)
    if len(names) < 5 or len(dates) < MIN_SESSIONS + 63:
        return None
    signals = [i for i in month_ends(dates) if i + 1 >= YEAR + 1 and i + 1 < len(dates)]
    if not signals:
        return None
    top, keep = max(1, round(len(names) / 5)), max(2, round(2 * len(names) / 5))
    targets: dict[int, list[str]] = {}
    held: list[str] = []
    for i in signals:
        window = {n: closes[n][max(0, i - YEAR) : i + 1] for n in names}
        ready = [(n, r) for n in names if (r := raw_factors(window[n])) is not None]
        if len(ready) < 5:
            continue
        scored = score_group([r for _, r in ready], market)
        order = [
            n
            for _, n in sorted(zip([-s.score for s in scored], [n for n, _ in ready], strict=True))
        ]
        held = [n for n in held if n in order[:keep]]
        held += [n for n in order if n not in held][: max(0, top - len(held))]
        held = held[:top]
        targets[i + 1] = list(held)

    start = min(targets)
    strat: list[float] = []
    bench: list[float] = []
    weights: dict[str, float] = {}
    even = {n: 1 / len(names) for n in names}
    traded = 0.0
    half = cost_round_trip / 2
    for t in range(start, len(dates)):
        if t > start:
            moves = {n: closes[n][t] / closes[n][t - 1] - 1 for n in names}
            strat.append(sum(w * moves[n] for n, w in weights.items()))
            bench.append(sum(w * moves[n] for n, w in even.items()))
            weights = _drift(weights, moves)
            even = _drift(even, moves)
        if t in targets:
            new = {n: 1 / len(targets[t]) for n in targets[t]}
            change = sum(abs(new.get(n, 0) - weights.get(n, 0)) for n in {*new, *weights})
            traded += change
            weights = new
            level = {n: 1 / len(names) for n in names}
            shift = 0.0 if t == start else sum(abs(level[n] - even[n]) for n in names)
            even = level
            # Trading happens at this close, so its cost lands on this day's return.
            if strat:
                strat[-1] -= change * half
                bench[-1] -= shift * half
    if len(strat) < 63:
        return None
    excess = [a - b for a, b in zip(strat, bench, strict=True)]
    sd = ind.stdev(excess)
    return Result(
        dates=list(dates[start:]),
        strategy=growth(strat),
        benchmark=growth(bench),
        strategy_stats=stats_of(strat),
        benchmark_stats=stats_of(bench),
        excess_t=ind.mean(excess) / sd * math.sqrt(len(excess)) if sd > 1e-12 else 0.0,
        deflated_sharpe=deflated_sharpe(excess, trials),
        trials=trials,
        annual_turnover=traded / 2 / (len(strat) / YEAR),
        cost_rate=cost_round_trip,
        rebalances=len(targets),
        group_size=len(names),
    )


def _drift(weights: dict[str, float], moves: dict[str, float]) -> dict[str, float]:
    grown = {n: w * (1 + moves[n]) for n, w in weights.items()}
    total = sum(grown.values())
    return {n: g / total for n, g in grown.items()} if total > 0 else weights
