"""Trading costs: every tax and fee on an order, itemised, plus an assumed spread and slippage.

Rates carry the date they start, because they change often. Brokerage follows a common discount
broker in each market. Sources and the checking date are in docs/26.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date
from typing import Literal

Side = Literal["buy", "sell"]
Product = Literal["delivery", "intraday", "option"]


@dataclass(frozen=True)
class Fee:
    name: str
    amount: float


def dated(schedule: tuple[tuple[date, float], ...], on: date) -> float:
    """The rate in force on a day, from (start date, rate) pairs in date order."""
    value = schedule[0][1]
    for start, rate in schedule:
        if on >= start:
            value = rate
    return value


NEW_YEAR_27 = date(2027, 1, 1)
SEC_FEE = 20.60 / 1_000_000
# FINRA paused its fee for the last quarter of 2026.
TAF_SHARE = ((date(2026, 10, 1), 0.0), (NEW_YEAR_27, 0.000195))
TAF_CONTRACT = ((date(2026, 10, 1), 0.0), (NEW_YEAR_27, 0.00329))
OCC_CONTRACT = ((date(2026, 12, 1), 0.0), (NEW_YEAR_27, 0.025))
TAF_CAP = 9.79
US_OPTION_COMMISSION = 0.65

IN_STT = {"delivery": 0.001, "intraday": 0.00025, "option": 0.0015}
IN_EXCHANGE = {"delivery": 0.0000307, "intraday": 0.0000307, "option": 0.0003553}
IN_STAMP = {"delivery": 0.00015, "intraday": 0.00003, "option": 0.00003}
IN_SEBI = 10 / 1e7
IN_GST = 0.18
IN_DP = 15.34

CRYPTO_FEE = 0.001


def fees(
    market: str,
    side: Side,
    product: Product,
    quantity: float,
    price: float,
    on: date,
    contracts: float = 0,
) -> list[Fee]:
    """Itemised charges in the market's currency. `quantity` is units (shares), so for options it
    is contracts times the multiplier, and `price` is the premium per unit."""
    value = quantity * price
    out: list[Fee] = []
    if market == "US":
        if product == "option":
            out.append(Fee("Broker commission", US_OPTION_COMMISSION * contracts))
            out.append(Fee("Clearing fee", dated(OCC_CONTRACT, on) * contracts))
        if side == "sell":
            # Both regulators round up to a whole cent.
            out.append(Fee("SEC fee", _cent_up(value * SEC_FEE)))
            taf = (
                dated(TAF_CONTRACT, on) * contracts
                if product == "option"
                else min(TAF_CAP, dated(TAF_SHARE, on) * quantity)
            )
            out.append(Fee("FINRA fee", _cent_up(taf)))
    elif market == "IN":
        brokerage = {
            "delivery": 0.0,
            "intraday": min(20.0, 0.0003 * value),
            "option": 20.0,
        }[product]
        exchange, sebi = value * IN_EXCHANGE[product], value * IN_SEBI
        taxed = side == "sell" or product == "delivery"
        out += [
            Fee("Brokerage", brokerage),
            Fee("Securities transaction tax", value * IN_STT[product] if taxed else 0.0),
            Fee("Exchange charge", exchange),
            Fee("SEBI fee", sebi),
            Fee("Stamp duty", value * IN_STAMP[product] if side == "buy" else 0.0),
            Fee("GST", IN_GST * (brokerage + exchange + sebi)),
            Fee("Depository charge", IN_DP if side == "sell" and product == "delivery" else 0.0),
        ]
    elif market == "CRYPTO":
        out.append(Fee("Exchange fee", value * CRYPTO_FEE))
    return [f for f in out if f.amount > 0]


def _cent_up(x: float) -> float:
    return math.ceil(x * 100 - 1e-9) / 100 if x > 0 else 0.0


# ── Spread and slippage ──────────────────────────────────────────────────────

BASE_HALF_SPREAD = {"US": 0.0002, "IN": 0.0005, "CRYPTO": 0.0003, "FX": 0.0002}
OPTION_HALF_SPREAD = 0.02
OPTION_MIN_HALF_SPREAD = 0.02
IMPACT = 0.1
MAX_PARTICIPATION = 0.05


def slippage(
    market: str, quantity: float, daily_volume: float | None, daily_vol: float | None
) -> float:
    """Assumed cost of crossing the market, as a fraction of price: half the spread plus a
    square-root impact term, impact = 0.1 x daily volatility x sqrt(order / daily volume)."""
    half = BASE_HALF_SPREAD.get(market, 0.0005)
    if not daily_volume or not daily_vol or daily_volume <= 0:
        return half
    return half + IMPACT * daily_vol * math.sqrt(quantity / daily_volume)


def option_half_spread(premium: float) -> float:
    """Assumed half-spread in price units; options trade much wider than shares."""
    return max(OPTION_MIN_HALF_SPREAD, premium * OPTION_HALF_SPREAD)


def round_trip_rate(market: str) -> float:
    """Approximate cost of buying and later selling, as a fraction; used by backtests."""
    fixed = {"US": 0.00003, "IN": 0.0023, "CRYPTO": 0.002, "FX": 0.0}.get(market, 0.001)
    return fixed + 2 * BASE_HALF_SPREAD.get(market, 0.0005)
