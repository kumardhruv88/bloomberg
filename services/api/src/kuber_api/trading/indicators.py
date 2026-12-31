"""Price indicators and risk measures on daily closes and bars. Pure functions, no look-ahead:
the value at index i uses only bars up to and including i."""

from __future__ import annotations

import math
from collections.abc import Sequence
from itertools import pairwise

from kuber_api.trading.bars import Bar

YEAR = 252
RISKMETRICS_LAMBDA = 0.94


def returns(closes: Sequence[float]) -> list[float]:
    return [b / a - 1 for a, b in pairwise(closes)]


def mean(xs: Sequence[float]) -> float:
    return sum(xs) / len(xs)


def stdev(xs: Sequence[float]) -> float:
    if len(xs) < 2:
        return 0.0
    m = mean(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))


def sma(closes: Sequence[float], n: int) -> float | None:
    return mean(closes[-n:]) if len(closes) >= n else None


def total_return(closes: Sequence[float], lookback: int, skip: int = 0) -> float | None:
    """Return from `lookback` sessions ago to `skip` sessions ago (12-1 momentum: 252, 21)."""
    if len(closes) <= lookback or lookback <= skip:
        return None
    return closes[-1 - skip] / closes[-1 - lookback] - 1


def rsi(closes: Sequence[float], n: int = 14) -> float | None:
    """Wilder's relative strength index, 0-100."""
    if len(closes) <= n:
        return None
    moves = [b - a for a, b in pairwise(closes)]
    up = mean([max(m, 0) for m in moves[:n]])
    down = mean([max(-m, 0) for m in moves[:n]])
    for m in moves[n:]:
        up = (up * (n - 1) + max(m, 0)) / n
        down = (down * (n - 1) + max(-m, 0)) / n
    if down == 0:
        return 50.0 if up == 0 else 100.0
    return 100 - 100 / (1 + up / down)


def atr(bars: Sequence[Bar], n: int = 14) -> float | None:
    """Wilder's average true range, in price units."""
    if len(bars) <= n:
        return None
    tr = [
        max(b.high - b.low, abs(b.high - a.close), abs(b.low - a.close)) for a, b in pairwise(bars)
    ]
    value = mean(tr[:n])
    for x in tr[n:]:
        value = (value * (n - 1) + x) / n
    return value


def close_vol(closes: Sequence[float], n: int = 63) -> float | None:
    """Annualised close-to-close volatility over the last `n` returns."""
    rets = returns(closes[-(n + 1) :])
    return stdev(rets) * math.sqrt(YEAR) if len(rets) >= 20 else None


def ewma_vol(closes: Sequence[float], lam: float = RISKMETRICS_LAMBDA) -> float | None:
    """RiskMetrics volatility, annualised: var = lam * var + (1 - lam) * r^2."""
    rets = returns(closes)
    if len(rets) < 20:
        return None
    var = mean([r * r for r in rets[:20]])
    for r in rets[20:]:
        var = lam * var + (1 - lam) * r * r
    return math.sqrt(var * YEAR)


def yang_zhang_vol(bars: Sequence[Bar], n: int = 63) -> float | None:
    """Yang-Zhang (2000) volatility from open, high, low and close; handles overnight gaps."""
    window = bars[-(n + 1) :]
    m = len(window) - 1
    if m < 20:
        return None
    overnight = [math.log(b.open / a.close) for a, b in pairwise(window)]
    session = [math.log(b.close / b.open) for b in window[1:]]
    rs = mean(
        [
            math.log(b.high / b.close) * math.log(b.high / b.open)
            + math.log(b.low / b.close) * math.log(b.low / b.open)
            for b in window[1:]
        ]
    )
    k = 0.34 / (1.34 + (m + 1) / (m - 1))
    var = stdev(overnight) ** 2 + k * stdev(session) ** 2 + (1 - k) * rs
    return math.sqrt(max(var, 0.0) * YEAR)


def max_drawdown(values: Sequence[float]) -> float:
    """Largest fall from a peak, as a positive fraction."""
    peak, worst = -math.inf, 0.0
    for v in values:
        peak = max(peak, v)
        worst = max(worst, 1 - v / peak)
    return worst


def sharpe(rets: Sequence[float]) -> float:
    """Annualised Sharpe ratio of daily (excess) returns."""
    sd = stdev(rets)
    return mean(rets) / sd * math.sqrt(YEAR) if sd > 1e-12 else 0.0
