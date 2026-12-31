"""Daily bars for the signal engine, adjusted for splits and bonus issues.

The NSE price store is unadjusted, so a 1:1 bonus looks like a 50% crash and would wreck every
momentum and volatility figure. An opening gap beyond any NSE circuit limit is treated as a
corporate action and earlier prices are rescaled. Twelve Data's US history is already adjusted.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date

GAP_DOWN, GAP_UP = 0.70, 1.60
# Post/pre price ratios of common splits and bonuses: 1:2 bonus, 1:1, 2:1, 5-for-1, 10-for-1...
RATIOS = (2 / 3, 3 / 5, 1 / 2, 2 / 5, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 10, 1 / 15, 1 / 20)
SNAP = 0.06


@dataclass(frozen=True)
class Bar:
    date: date
    open: float
    high: float
    low: float
    close: float
    volume: float


@dataclass(frozen=True)
class Action:
    """A detected corporate action: prices before `date` were multiplied by `factor`."""

    date: date
    factor: float


def action_factor(prev_close: float, open_: float) -> float | None:
    """The price ratio of a split or bonus on this open, or None for an ordinary session."""
    if prev_close <= 0 or open_ <= 0:
        return None
    gap = open_ / prev_close
    if GAP_DOWN <= gap <= GAP_UP:
        return None
    ratios = RATIOS if gap < 1 else tuple(1 / r for r in RATIOS)
    nearest = min(ratios, key=lambda r: abs(gap / r - 1))
    return nearest if abs(gap / nearest - 1) <= SNAP else gap


def adjust(bars: list[Bar]) -> tuple[list[Bar], list[Action]]:
    """Back-adjust so the series is continuous; the latest prices never change."""
    out: list[Bar] = []
    actions: list[Action] = []
    factor = 1.0
    for i in range(len(bars) - 1, -1, -1):
        b = bars[i]
        out.append(
            b
            if factor == 1.0
            else replace(
                b,
                open=b.open * factor,
                high=b.high * factor,
                low=b.low * factor,
                close=b.close * factor,
                volume=b.volume / factor,
            )
        )
        if i > 0 and (f := action_factor(bars[i - 1].close, b.open)):
            actions.append(Action(b.date, f))
            factor *= f
    return out[::-1], actions[::-1]
