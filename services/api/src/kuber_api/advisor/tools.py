"""Advisor-only tools: more company and macro data, the user's portfolio, and planning maths.

The planning tools are deterministic calculators, so every figure the advisor quotes from them
can be checked like any other tool result. The portfolio tool reads the holdings the user sent
with the question; the model cannot pass in holdings of its own.
"""

from __future__ import annotations

import math
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from itertools import pairwise
from typing import Any

from kuber_api.ask.tools import (
    SYMBOL,
    InternalApi,
    Tool,
    ToolError,
    ToolResult,
    _meta,
    _obj,
    _security_endpoint,
    fit,
)

CALCULATOR = "KUBER calculator"
TRADING_DAYS = 252
MAX_HOLDINGS = 30

# ── Pure maths (tested directly) ──────────────────────────────────────────────


def future_value(monthly: float, years: float, annual_return: float, initial: float = 0.0) -> float:
    """Value of `initial` plus `monthly` contributions (paid at month end) after `years`."""
    n = round(years * 12)
    r = annual_return / 12
    if abs(r) < 1e-12:
        return initial + monthly * n
    growth = (1 + r) ** n
    return initial * growth + monthly * (growth - 1) / r


def monthly_needed(
    target: float, years: float, annual_return: float, initial: float = 0.0
) -> float:
    """Monthly contribution that reaches `target` after `years`."""
    n = round(years * 12)
    if n <= 0:
        return max(0.0, target - initial)
    r = annual_return / 12
    growth = (1 + r) ** n if abs(r) >= 1e-12 else 1.0
    remaining = target - initial * growth
    if remaining <= 0:
        return 0.0
    return remaining / n if abs(r) < 1e-12 else remaining * r / (growth - 1)


def annuity_need(annual_spend: float, years: float, real_return: float) -> float:
    """Corpus that pays `annual_spend` (today's money) for `years` at a real return."""
    if years <= 0:
        return 0.0
    if abs(real_return) < 1e-12:
        return annual_spend * years
    return float(annual_spend * (1 - (1 + real_return) ** -years) / real_return)


RISK_LEVELS = ("conservative", "moderate", "growth", "aggressive")
# Equity share by risk level before the horizon adjustment.
BASE_EQUITY = {"conservative": 0.30, "moderate": 0.50, "growth": 0.70, "aggressive": 0.85}


def model_allocation(risk: str, horizon_years: float, home: str = "IND") -> dict[str, float]:
    """A transparent, rule-based mix (fractions summing to 1). Short horizons cut equity."""
    level = risk if risk in BASE_EQUITY else "moderate"
    equity = BASE_EQUITY[level]
    if horizon_years < 3:
        equity = min(equity, 0.20)
    elif horizon_years < 5:
        equity = min(equity, 0.40)
    elif horizon_years >= 15:
        equity = min(0.90, equity + 0.05)
    gold = 0.10 if level in ("conservative", "moderate") else 0.07
    cash = 0.10 if horizon_years < 3 else 0.05
    bonds = max(0.0, 1 - equity - gold - cash)
    # Home bias with a global sleeve: a third of equity abroad for Indian investors.
    abroad = 1 / 3 if home == "IND" else 0.25
    home_name = "Indian" if home == "IND" else "Domestic"
    mix = {
        f"{home_name} equity": equity * (1 - abroad),
        "Global equity": equity * abroad,
        "Bonds": bonds,
        "Gold": gold,
        "Cash": cash,
    }
    return {k: round(v, 4) for k, v in mix.items() if v > 0}


def risk_stats(returns: list[float]) -> dict[str, float]:
    """Annualised volatility, one-day 95% historical VaR, and max drawdown (fractions)."""
    n = len(returns)
    if n < 20:
        raise ToolError("Not enough price history to measure risk")
    mean = sum(returns) / n
    vol = math.sqrt(sum((r - mean) ** 2 for r in returns) / (n - 1)) * math.sqrt(TRADING_DAYS)
    ordered = sorted(returns)
    var95 = max(0.0, -ordered[max(0, math.ceil(0.05 * n - 1e-9) - 1)])
    value = peak = 1.0
    mdd = 0.0
    for r in returns:
        value *= 1 + r
        peak = max(peak, value)
        mdd = max(mdd, 1 - value / peak)
    return {"volatility": vol, "var_95_1d": var95, "max_drawdown": mdd}


# ── Session-bound tools ──────────────────────────────────────────────────────


@dataclass
class Session:
    """What the user sent with the question."""

    holdings: list[dict[str, Any]]
    base: str = "INR"
    profile: dict[str, Any] | None = None


def _r(x: float, d: int = 4) -> float:
    return round(x, d)


def portfolio_tool(session: Session) -> Tool:
    async def run(api: InternalApi, _a: dict[str, Any]) -> ToolResult:
        holdings = session.holdings[:MAX_HOLDINGS]
        if not holdings:
            raise ToolError("The user has no portfolio saved. Ask them to add holdings in PRTU.")
        symbols = [str(h["symbol"]) for h in holdings]
        mon = await api.get("/monitor", symbols=",".join(symbols))
        rows = {r["display"]: r for r in mon.get("data") or []}
        rows.update({r["ticker"]: r for r in mon.get("data") or [] if r["ticker"] not in rows})
        fx = (await api.get("/fx", base="USD")).get("data", {}).get("rates", {})
        base = session.base

        def to_base(amount: float, ccy: str) -> float | None:
            f = 1.0 if ccy == "USD" else fx.get(ccy)
            t = 1.0 if base == "USD" else fx.get(base)
            return amount / f * t if f and t else None

        positions = []
        for h in holdings:
            row = rows.get(h["symbol"]) or rows.get(str(h["symbol"]).split()[0])
            if not row or row.get("last") is None:
                positions.append({"symbol": h["symbol"], "priced": False})
                continue
            value = to_base(row["last"] * h["quantity"], row["currency"])
            cost = h.get("cost")
            cost_value = to_base(cost * h["quantity"], row["currency"]) if cost else None
            positions.append(
                {
                    "symbol": row["display"],
                    "name": row["name"],
                    "asset_class": row["asset_class"],
                    "currency": row["currency"],
                    "last": row["last"],
                    "day_change_pct": row.get("change_pct"),
                    "value": value,
                    "unrealised_pnl": value - cost_value if value and cost_value else None,
                    "priced": value is not None,
                }
            )
        priced = [p for p in positions if p.get("priced")]
        total = sum(p["value"] for p in priced)
        if total <= 0:
            raise ToolError("None of the holdings could be priced")
        by_class: dict[str, float] = {}
        by_ccy: dict[str, float] = {}
        for p in priced:
            p["weight"] = p["value"] / total
            by_class[p["asset_class"]] = by_class.get(p["asset_class"], 0) + p["weight"]
            by_ccy[p["currency"]] = by_ccy.get(p["currency"], 0) + p["weight"]

        risk: dict[str, Any] = {}
        top = sorted(priced, key=lambda p: -p["weight"])[:19]
        try:
            closes = await api.get("/closes", symbols=",".join(p["symbol"] for p in top), days=366)
            series = {s["display"]: s for s in closes.get("data") or []}
            used = [p for p in top if p["symbol"] in series]
            common = (
                sorted(set.intersection(*(set(series[p["symbol"]]["dates"]) for p in used)))
                if used
                else []
            )
            if len(common) > 21:
                maps = [
                    dict(
                        zip(
                            series[p["symbol"]]["dates"],
                            series[p["symbol"]]["closes"],
                            strict=False,
                        )
                    )
                    for p in used
                ]
                cover = sum(p["weight"] for p in used)
                w = [p["weight"] / cover for p in used]
                port = [
                    sum(w[k] * (maps[k][d] / maps[k][prev] - 1) for k in range(len(used)))
                    for prev, d in pairwise(common)
                ]
                risk = {k: _r(v) for k, v in risk_stats(port).items()}
                risk["days"] = len(port)
                risk["coverage_of_value"] = _r(cover)
                risk["var_95_1d_amount"] = round(risk["var_95_1d"] * total, 2)
        except ToolError:
            risk = {"note": "Risk needs a year of prices; not available for these holdings"}

        largest = max(p["weight"] for p in priced)
        data = {
            "base_currency": base,
            "total_value": round(total, 2),
            "positions": [
                {k: (_r(v) if isinstance(v, float) and k != "value" else v) for k, v in p.items()}
                for p in sorted(positions, key=lambda p: -(p.get("value") or 0))
            ],
            "weights_by_asset_class": {k: _r(v) for k, v in by_class.items()},
            "weights_by_currency": {k: _r(v) for k, v in by_ccy.items()},
            "largest_position_weight": _r(largest),
            "number_of_positions": len(priced),
            "risk_1y": risk,
            "units": "weights, returns and risk are fractions; values in base currency",
        }
        source, as_of = _meta(mon)
        return ToolResult(fit(data), "Your portfolio", source, as_of, "PORT")

    return Tool(
        "analyse_portfolio",
        "The user's own portfolio: value, weights by holding, asset class and currency, "
        "unrealised P&L, and one-year risk (volatility, 1-day 95% VaR, max drawdown).",
        _obj({}),
        run,
    )


def _num(a: dict[str, Any], key: str, default: float | None = None) -> float:
    v = a.get(key, default)
    try:
        f = float(v)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        raise ToolError(f"'{key}' must be a number") from None
    if not math.isfinite(f):
        raise ToolError(f"'{key}' must be finite")
    return f


async def _savings(_api: InternalApi, a: dict[str, Any]) -> ToolResult:
    monthly = _num(a, "monthly")
    years = _num(a, "years")
    ret = _num(a, "annual_return", 0.10)
    initial = _num(a, "initial", 0)
    inflation = _num(a, "inflation", 0.05)
    if not (0 < years <= 60) or monthly < 0 or not (-0.5 < ret < 1):
        raise ToolError("Use 0-60 years, a non-negative monthly amount and a return like 0.10")
    fv = future_value(monthly, years, ret, initial)
    invested = initial + monthly * round(years * 12)
    real = fv / (1 + inflation) ** years
    data = {
        "future_value": round(fv, 0),
        "total_invested": round(invested, 0),
        "growth": round(fv - invested, 0),
        "future_value_in_todays_money": round(real, 0),
        "assumptions": {"annual_return": ret, "inflation": inflation, "years": years},
    }
    return ToolResult(data, "Savings projection", CALCULATOR)


async def _goal(_api: InternalApi, a: dict[str, Any]) -> ToolResult:
    target = _num(a, "target")
    years = _num(a, "years")
    ret = _num(a, "annual_return", 0.10)
    initial = _num(a, "initial", 0)
    inflation = _num(a, "inflation", 0.05)
    if not (0 < years <= 60) or target <= 0:
        raise ToolError("Use a positive target and 0-60 years")
    future_target = (
        target * (1 + inflation) ** years if a.get("target_in_todays_money", True) else target
    )
    m = monthly_needed(future_target, years, ret, initial)
    data = {
        "target_future_value": round(future_target, 0),
        "monthly_investment_needed": round(m, 0),
        "assumptions": {"annual_return": ret, "inflation": inflation, "years": years},
    }
    return ToolResult(data, "Goal plan", CALCULATOR)


async def _retirement(_api: InternalApi, a: dict[str, Any]) -> ToolResult:
    age = _num(a, "age")
    retire = _num(a, "retire_age", 60)
    spend = _num(a, "monthly_expense")
    savings = _num(a, "current_savings", 0)
    inflation = _num(a, "inflation", 0.06)
    pre = _num(a, "return_before", 0.10)
    post = _num(a, "return_after", 0.07)
    life = _num(a, "life_expectancy", 85)
    if not (15 <= age < retire < life <= 110) or spend <= 0:
        raise ToolError("Ages must rise: age < retire_age < life_expectancy, expense > 0")
    years_to = retire - age
    spend_at_retirement = spend * 12 * (1 + inflation) ** years_to
    real_post = (1 + post) / (1 + inflation) - 1
    corpus = annuity_need(spend_at_retirement, life - retire, real_post)
    monthly = monthly_needed(corpus, years_to, pre, savings)
    data = {
        "years_to_retirement": years_to,
        "annual_spend_at_retirement": round(spend_at_retirement, 0),
        "corpus_needed": round(corpus, 0),
        "current_savings_grow_to": round(future_value(0, years_to, pre, savings), 0),
        "monthly_investment_needed": round(monthly, 0),
        "assumptions": {
            "inflation": inflation,
            "return_before_retirement": pre,
            "return_after_retirement": post,
            "life_expectancy": life,
        },
    }
    return ToolResult(data, "Retirement plan", CALCULATOR)


async def _allocation(_api: InternalApi, a: dict[str, Any]) -> ToolResult:
    risk = str(a.get("risk", "moderate")).lower()
    horizon = _num(a, "horizon_years", 10)
    home = str(a.get("home_country", "IND")).upper()[:3]
    mix = model_allocation(risk, horizon, home)
    data = {
        "allocation": mix,
        "risk_level": risk if risk in RISK_LEVELS else "moderate",
        "horizon_years": horizon,
        "method": "Rule of thumb: equity share set by risk level, capped for short horizons; "
        "gold and cash fixed sleeves; a third of equity abroad for Indian investors.",
    }
    return ToolResult(data, "Model allocation", CALCULATOR)


async def _emergency(_api: InternalApi, a: dict[str, Any]) -> ToolResult:
    expense = _num(a, "monthly_expense")
    dependents = int(_num(a, "dependents", 0))
    stable = bool(a.get("stable_income", True))
    months = 6 + (0 if stable else 3) + min(dependents, 3)
    data = {"months_of_expenses": months, "emergency_fund": round(expense * months, 0)}
    return ToolResult(data, "Emergency fund", CALCULATOR)


def _fred_summary(sid: str, label: str) -> Callable[[InternalApi], Awaitable[dict[str, Any]]]:
    async def run(api: InternalApi) -> dict[str, Any]:
        body = await api.get(f"/fred/series/{sid}")
        d = body.get("data") or {}
        dates, values = d.get("dates") or [], d.get("values") or []
        if not values:
            raise ToolError(f"No data for {sid}")

        def ago(days: int) -> float | None:
            from datetime import date, timedelta

            target = (date.fromisoformat(dates[-1]) - timedelta(days=days)).isoformat()
            for i in range(len(dates) - 1, -1, -1):
                if dates[i] <= target:
                    return float(values[i])
            return None

        last = float(values[-1])
        window = values[-2600:]
        return {
            "series": sid,
            "name": label,
            "date": dates[-1],
            "latest": _r(last),
            "one_month_ago": ago(30),
            "one_year_ago": ago(365),
            "percentile_in_history": _r(sum(1 for v in window if v <= last) / len(window), 2),
        }

    return run


GAUGES = [
    ("VIXCLS", "VIX: S&P 500 implied volatility"),
    ("BAMLH0A0HYM2", "US high-yield credit spread (percentage points)"),
    ("STLFSI4", "St. Louis Fed Financial Stress Index (0 = normal)"),
    ("T10Y2Y", "US 10-year minus 2-year yield (percentage points)"),
    ("DTWEXBGS", "Broad US dollar index"),
]


async def _gauges(api: InternalApi, _a: dict[str, Any]) -> ToolResult:
    out = []
    for sid, label in GAUGES:
        try:
            out.append(await _fred_summary(sid, label)(api))
        except ToolError:
            continue
    if not out:
        raise ToolError("Risk gauges are unavailable")
    return ToolResult(
        out, "Market risk gauges", "FRED, Federal Reserve Bank of St. Louis", out[0]["date"], "FEAR"
    )


async def _fred(api: InternalApi, a: dict[str, Any]) -> ToolResult:
    sid = str(a.get("series_id", "")).upper().strip()
    if not sid:
        raise ToolError("series_id is required")
    data = await _fred_summary(sid, sid)(api)
    return ToolResult(
        data,
        f"FRED {sid}",
        "FRED, Federal Reserve Bank of St. Louis",
        data["date"],
        f"FRED id={sid}",
    )


EXTRA_DATA_TOOLS: list[Tool] = [
    Tool(
        "get_dividends",
        "Dividends per share by fiscal year, trailing dividend, yield, payout ratio, growth and "
        "years of increases (SEC filers).",
        _obj({"symbol": SYMBOL}, ["symbol"]),
        _security_endpoint("dividends", "Dividends", "DVD"),
    ),
    Tool(
        "get_analyst_ratings",
        "Analyst buy/hold/sell counts by month and the consensus (US listings).",
        _obj({"symbol": SYMBOL}, ["symbol"]),
        _security_endpoint("analysts", "Analyst ratings", "ANR"),
    ),
    Tool(
        "get_risk_gauges",
        "Market stress gauges: VIX, high-yield spread, Fed stress index, 2s10s curve, dollar; "
        "each with latest value, a month and a year ago, and its historical percentile.",
        _obj({}),
        _gauges,
    ),
    Tool(
        "get_fred_series",
        "Latest value, changes and percentile for any FRED series id (e.g. UNRATE, CPIAUCSL).",
        _obj({"series_id": {"type": "string"}}, ["series_id"]),
        _fred,
    ),
]

PLANNING_TOOLS: list[Tool] = [
    Tool(
        "project_savings",
        "Future value of a lump sum plus monthly investing (SIP). Fractions for rates.",
        _obj(
            {
                "monthly": {"type": "number"},
                "years": {"type": "number"},
                "annual_return": {"type": "number", "description": "e.g. 0.10"},
                "initial": {"type": "number"},
                "inflation": {"type": "number", "description": "e.g. 0.05"},
            },
            ["monthly", "years"],
        ),
        _savings,
    ),
    Tool(
        "plan_goal",
        "Monthly investment needed to reach a target (in today's money by default).",
        _obj(
            {
                "target": {"type": "number"},
                "years": {"type": "number"},
                "annual_return": {"type": "number"},
                "initial": {"type": "number"},
                "inflation": {"type": "number"},
            },
            ["target", "years"],
        ),
        _goal,
    ),
    Tool(
        "plan_retirement",
        "Retirement corpus and monthly investment needed from age, retirement age and "
        "today's monthly expenses.",
        _obj(
            {
                "age": {"type": "number"},
                "retire_age": {"type": "number"},
                "monthly_expense": {"type": "number"},
                "current_savings": {"type": "number"},
                "inflation": {"type": "number"},
                "return_before": {"type": "number"},
                "return_after": {"type": "number"},
                "life_expectancy": {"type": "number"},
            },
            ["age", "monthly_expense"],
        ),
        _retirement,
    ),
    Tool(
        "model_allocation",
        "Rule-based asset mix for a risk level (conservative, moderate, growth, aggressive) "
        "and horizon.",
        _obj(
            {
                "risk": {"type": "string", "enum": list(RISK_LEVELS)},
                "horizon_years": {"type": "number"},
                "home_country": {"type": "string", "description": "ISO alpha-3, default IND"},
            },
            ["risk"],
        ),
        _allocation,
    ),
    Tool(
        "emergency_fund",
        "Suggested emergency fund from monthly expenses, dependents and income stability.",
        _obj(
            {
                "monthly_expense": {"type": "number"},
                "dependents": {"type": "integer"},
                "stable_income": {"type": "boolean"},
            },
            ["monthly_expense"],
        ),
        _emergency,
    ),
]
