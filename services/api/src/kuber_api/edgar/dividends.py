"""Dividends per share from SEC XBRL company facts, and the figures DVD shows from them.

Companies tag the dividend they declare (or pay) per share each quarter and fiscal year. That is
official and keyless, but it is per fiscal period, not per ex-date: SEC filings do not carry
ex-dividend or payment dates.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from kuber_api.edgar.financials import (
    Line,
    _facts,
    fiscal_label,
    flow_series,
    reporting_currency,
)

DPS = Line(
    "dps",
    "Dividend per share",
    (
        "us-gaap:CommonStockDividendsPerShareDeclared",
        "us-gaap:CommonStockDividendsPerShareCashPaid",
        "ifrs-full:DividendsRecognisedAsDistributionsToOwnersPerShare",
    ),
    unit="per_share",
)
EPS = Line(
    "eps",
    "EPS (diluted)",
    ("us-gaap:EarningsPerShareDiluted", "ifrs-full:DilutedEarningsLossPerShare"),
    unit="per_share",
)
ANNUAL_LIMIT = 20
QUARTER_LIMIT = 40


def dividend_history(facts: dict[str, Any]) -> dict[str, Any]:
    """Fiscal-year and quarterly dividends per share (newest first), with diluted EPS per year."""
    ccy = reporting_currency(facts)
    annual = flow_series(_facts(facts, DPS, ccy), "annual")
    quarterly = flow_series(_facts(facts, DPS, ccy), "quarterly")
    eps = flow_series(_facts(facts, EPS, ccy), "annual")
    return {
        "currency": ccy,
        "annual": [
            {
                "end": e.isoformat(),
                "label": fiscal_label(e, "annual"),
                "dps": annual[e],
                "eps": eps.get(e),
            }
            for e in sorted(annual, reverse=True)[:ANNUAL_LIMIT]
        ],
        "quarterly": [
            {"end": e.isoformat(), "label": fiscal_label(e, "quarterly"), "dps": quarterly[e]}
            for e in sorted(quarterly, reverse=True)[:QUARTER_LIMIT]
            # A derived Q4 can come out negative or zero when a special dividend sits in the
            # annual total only; those are not real quarters.
            if quarterly[e] > 0
        ],
    }


def trailing(history: dict[str, Any], today: date) -> tuple[float | None, str | None]:
    """Dividends over the last four reported quarters, else the last fiscal year.

    Returns (amount, basis). Nothing is returned when the latest figure is over 18 months old,
    since the company has most likely stopped paying.
    """
    q = history["quarterly"]
    if len(q) >= 4:
        newest, oldest = date.fromisoformat(q[0]["end"]), date.fromisoformat(q[3]["end"])
        if (newest - oldest).days <= 300 and (today - newest).days <= 550:
            return sum(x["dps"] for x in q[:4]), "last four quarters"
    a = history["annual"]
    if a and (today - date.fromisoformat(a[0]["end"])).days <= 550:
        return float(a[0]["dps"]), f"fiscal year {a[0]['label']}"
    return None, None


def growth_rate(annual: list[dict[str, Any]], years: int) -> float | None:
    """Compound annual growth of the fiscal-year dividend over `years`."""
    if len(annual) <= years:
        return None
    now, then = annual[0]["dps"], annual[years]["dps"]
    if not (now > 0 and then > 0):
        return None
    return float((now / then) ** (1 / years) - 1)


def streaks(annual: list[dict[str, Any]]) -> tuple[int, int]:
    """(years in a row of increases, years in a row without a cut), counted back from the latest."""
    rises = 0
    while rises + 1 < len(annual) and annual[rises]["dps"] > annual[rises + 1]["dps"] * 1.0001:
        rises += 1
    held = 0
    while held + 1 < len(annual) and annual[held]["dps"] >= annual[held + 1]["dps"] * 0.9999:
        held += 1
    return rises, held
