"""Volatility forecast for the next month, from a small trained model.

A HAR regression (Corsi 2009): tomorrow's volatility from the past day, week, month and quarter.
services/ml/train_risk.py trains it, tests it on years it had not seen and writes the
coefficients shipped beside this file, so serving needs no ML library. It was tested on US funds
and stocks only, so other markets keep the plain moving average.
"""

from __future__ import annotations

import json
import math
from collections.abc import Sequence
from functools import cache
from itertools import pairwise
from pathlib import Path
from typing import Any

from kuber_api.trading import indicators as ind
from kuber_api.trading.bars import Bar

SESSIONS = 252


@cache
def model() -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads(
        Path(__file__).with_name("volatility_model.json").read_text(encoding="utf-8")
    )
    return loaded


def daily_variance(before: Bar, bar: Bar, floor: float) -> float:
    """Overnight gap squared plus the Garman-Klass range estimate."""
    gap = math.log(bar.open / before.close) ** 2
    high, low = max(bar.high, bar.open, bar.close), min(bar.low, bar.open, bar.close)
    body = math.log(bar.close / bar.open) ** 2
    spread = math.log(high / low) ** 2
    return max(gap + 0.5 * spread - (2 * math.log(2) - 1) * body, floor)


def har_vol(bars: Sequence[Bar]) -> float | None:
    """Annualised volatility expected over the next 21 sessions."""
    m = model()
    windows = m["windows"]
    recent = bars[-(max(windows) + 1) :]
    if len(recent) <= max(windows) or any(min(b.open, b.low, b.close) <= 0 for b in recent):
        return None
    var = [daily_variance(a, b, m["floor"]) for a, b in pairwise(recent)]
    log_var = m["intercept"] + sum(
        c * math.log(ind.mean(var[-n:])) for c, n in zip(m["coefficients"], windows, strict=True)
    )
    return math.sqrt(math.exp(log_var) * SESSIONS)


def forecast(bars: Sequence[Bar], market: str | None) -> tuple[float, str] | None:
    """(annualised volatility, method) using the trained model only where it was tested."""
    if market == "US" and (v := har_vol(bars)):
        return v, "trained model"
    v = ind.ewma_vol([b.close for b in bars])
    return (v, "moving average") if v else None
