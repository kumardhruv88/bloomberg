"""Standardised financial statements from SEC XBRL company facts (pure, no I/O).

Each line item maps to an ordered list of XBRL concepts (US GAAP, then IFRS for foreign
filers). For every reporting period the first concept with a value wins, and within a
concept the most recently filed value wins (restatements replace originals).

Periods
- Flow items (income, cash flow) are durations: annual ≈ 1 year, quarterly ≈ 3 months.
  Companies rarely report Q4 directly, so Q4 is derived as FY - (Q1 + Q2 + Q3).
- Balance items are instants, read at each column's period end.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

Period = Literal["annual", "quarterly"]
Kind = Literal["flow", "instant"]
Unit = Literal["money", "per_share", "shares"]

ANNUAL_DAYS = (330, 380)
QUARTER_DAYS = (80, 100)


@dataclass(frozen=True)
class Line:
    key: str
    label: str
    concepts: tuple[str, ...]
    kind: Kind = "flow"
    unit: Unit = "money"


def _l(key: str, label: str, *concepts: str, kind: Kind = "flow", unit: Unit = "money") -> Line:
    return Line(key, label, concepts, kind, unit)


INCOME: tuple[Line, ...] = (
    _l(
        "revenue",
        "Revenue",
        "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
        "us-gaap:Revenues",
        "us-gaap:SalesRevenueNet",
        "us-gaap:RevenueFromContractWithCustomerIncludingAssessedTax",
        "us-gaap:RevenuesNetOfInterestExpense",
        "ifrs-full:Revenue",
    ),
    _l(
        "cost_of_revenue",
        "Cost of revenue",
        "us-gaap:CostOfGoodsAndServicesSold",
        "us-gaap:CostOfRevenue",
        "us-gaap:CostOfGoodsSold",
        "ifrs-full:CostOfSales",
    ),
    _l("gross_profit", "Gross profit", "us-gaap:GrossProfit", "ifrs-full:GrossProfit"),
    _l("rnd", "Research & development", "us-gaap:ResearchAndDevelopmentExpense"),
    _l(
        "sga",
        "Selling, general & admin",
        "us-gaap:SellingGeneralAndAdministrativeExpense",
        "ifrs-full:SellingGeneralAndAdministrativeExpense",
    ),
    _l(
        "operating_income",
        "Operating income",
        "us-gaap:OperatingIncomeLoss",
        "ifrs-full:ProfitLossFromOperatingActivities",
    ),
    _l("interest_expense", "Interest expense", "us-gaap:InterestExpense"),
    _l(
        "pretax_income",
        "Pre-tax income",
        "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
        "us-gaap:IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
        "ifrs-full:ProfitLossBeforeTax",
    ),
    _l(
        "income_tax",
        "Income tax",
        "us-gaap:IncomeTaxExpenseBenefit",
        "ifrs-full:IncomeTaxExpenseContinuingOperations",
    ),
    _l(
        "net_income",
        "Net income",
        "us-gaap:NetIncomeLoss",
        "us-gaap:ProfitLoss",
        "ifrs-full:ProfitLossAttributableToOwnersOfParent",
        "ifrs-full:ProfitLoss",
    ),
    _l(
        "eps_basic",
        "EPS (basic)",
        "us-gaap:EarningsPerShareBasic",
        "ifrs-full:BasicEarningsLossPerShare",
        unit="per_share",
    ),
    _l(
        "eps_diluted",
        "EPS (diluted)",
        "us-gaap:EarningsPerShareDiluted",
        "ifrs-full:DilutedEarningsLossPerShare",
        unit="per_share",
    ),
    _l(
        "shares_diluted",
        "Diluted shares",
        "us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding",
        unit="shares",
    ),
)

BALANCE: tuple[Line, ...] = (
    _l(
        "cash",
        "Cash & equivalents",
        "us-gaap:CashAndCashEquivalentsAtCarryingValue",
        "us-gaap:CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
        "ifrs-full:CashAndCashEquivalents",
        kind="instant",
    ),
    _l(
        "short_term_investments",
        "Short-term investments",
        "us-gaap:MarketableSecuritiesCurrent",
        "us-gaap:ShortTermInvestments",
        "us-gaap:AvailableForSaleSecuritiesDebtSecuritiesCurrent",
        kind="instant",
    ),
    _l(
        "receivables",
        "Receivables",
        "us-gaap:AccountsReceivableNetCurrent",
        "ifrs-full:TradeAndOtherCurrentReceivables",
        kind="instant",
    ),
    _l("inventory", "Inventory", "us-gaap:InventoryNet", "ifrs-full:Inventories", kind="instant"),
    _l(
        "current_assets",
        "Total current assets",
        "us-gaap:AssetsCurrent",
        "ifrs-full:CurrentAssets",
        kind="instant",
    ),
    _l(
        "ppe",
        "Property, plant & equipment",
        "us-gaap:PropertyPlantAndEquipmentNet",
        "ifrs-full:PropertyPlantAndEquipment",
        kind="instant",
    ),
    _l("goodwill", "Goodwill", "us-gaap:Goodwill", "ifrs-full:Goodwill", kind="instant"),
    _l("total_assets", "Total assets", "us-gaap:Assets", "ifrs-full:Assets", kind="instant"),
    _l(
        "payables",
        "Accounts payable",
        "us-gaap:AccountsPayableCurrent",
        "ifrs-full:TradeAndOtherCurrentPayables",
        kind="instant",
    ),
    _l(
        "current_liabilities",
        "Total current liabilities",
        "us-gaap:LiabilitiesCurrent",
        "ifrs-full:CurrentLiabilities",
        kind="instant",
    ),
    _l(
        "long_term_debt",
        "Long-term debt",
        "us-gaap:LongTermDebtNoncurrent",
        "us-gaap:LongTermDebt",
        "ifrs-full:NoncurrentPortionOfNoncurrentBorrowings",
        kind="instant",
    ),
    _l(
        "total_liabilities",
        "Total liabilities",
        "us-gaap:Liabilities",
        "ifrs-full:Liabilities",
        kind="instant",
    ),
    _l(
        "equity",
        "Shareholders' equity",
        "us-gaap:StockholdersEquity",
        "us-gaap:StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "ifrs-full:EquityAttributableToOwnersOfParent",
        "ifrs-full:Equity",
        kind="instant",
    ),
)

CASHFLOW: tuple[Line, ...] = (
    _l(
        "cfo",
        "Operating cash flow",
        "us-gaap:NetCashProvidedByUsedInOperatingActivities",
        "us-gaap:NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
        "ifrs-full:CashFlowsFromUsedInOperatingActivities",
    ),
    _l(
        "dna",
        "Depreciation & amortisation",
        "us-gaap:DepreciationDepletionAndAmortization",
        "us-gaap:DepreciationAmortizationAndAccretionNet",
        "us-gaap:DepreciationAndAmortization",
    ),
    _l("sbc", "Stock-based compensation", "us-gaap:ShareBasedCompensation"),
    _l(
        "capex",
        "Capital expenditure",
        "us-gaap:PaymentsToAcquirePropertyPlantAndEquipment",
        "ifrs-full:PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities",
    ),
    _l(
        "cfi",
        "Investing cash flow",
        "us-gaap:NetCashProvidedByUsedInInvestingActivities",
        "us-gaap:NetCashProvidedByUsedInInvestingActivitiesContinuingOperations",
        "ifrs-full:CashFlowsFromUsedInInvestingActivities",
    ),
    _l(
        "dividends",
        "Dividends paid",
        "us-gaap:PaymentsOfDividends",
        "us-gaap:PaymentsOfDividendsCommonStock",
        "ifrs-full:DividendsPaidClassifiedAsFinancingActivities",
    ),
    _l("buybacks", "Share repurchases", "us-gaap:PaymentsForRepurchaseOfCommonStock"),
    _l(
        "cff",
        "Financing cash flow",
        "us-gaap:NetCashProvidedByUsedInFinancingActivities",
        "us-gaap:NetCashProvidedByUsedInFinancingActivitiesContinuingOperations",
        "ifrs-full:CashFlowsFromUsedInFinancingActivities",
    ),
)

STATEMENTS = {"income": INCOME, "balance": BALANCE, "cashflow": CASHFLOW}
ALL_LINES = INCOME + BALANCE + CASHFLOW


# ── Fact extraction ───────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Fact:
    start: date | None
    end: date
    val: float
    filed: str
    form: str

    @property
    def days(self) -> int:
        return (self.end - self.start).days if self.start else 0


def _concept_units(facts: dict[str, Any], concept: str) -> dict[str, list[dict[str, Any]]]:
    taxonomy, name = concept.split(":", 1)
    units: dict[str, list[dict[str, Any]]] = (
        facts.get("facts", {}).get(taxonomy, {}).get(name, {}).get("units", {})
    )
    return units


def reporting_currency(facts: dict[str, Any]) -> str:
    """The currency most monetary facts are reported in (USD for domestic filers)."""
    counts: dict[str, int] = {}
    for taxonomy in ("us-gaap", "ifrs-full"):
        for concept in facts.get("facts", {}).get(taxonomy, {}).values():
            for unit, rows in concept.get("units", {}).items():
                if len(unit) == 3 and unit.isalpha() and unit.isupper():
                    counts[unit] = counts.get(unit, 0) + len(rows)
    return max(counts, key=lambda u: counts[u]) if counts else "USD"


def _unit_rows(units: dict[str, list[dict[str, Any]]], unit: Unit, ccy: str) -> list[Any]:
    if unit == "shares":
        return units.get("shares", [])
    if unit == "per_share":
        return units.get(f"{ccy}/shares", [])
    return units.get(ccy, [])


def _facts(facts: dict[str, Any], line: Line, ccy: str) -> list[list[Fact]]:
    """Facts per concept, in the line's priority order."""
    out: list[list[Fact]] = []
    for concept in line.concepts:
        rows = _unit_rows(_concept_units(facts, concept), line.unit, ccy)
        parsed = [
            Fact(
                start=date.fromisoformat(r["start"]) if r.get("start") else None,
                end=date.fromisoformat(r["end"]),
                val=float(r["val"]),
                filed=r.get("filed", ""),
                form=r.get("form", ""),
            )
            for r in rows
            if r.get("val") is not None and r.get("end")
        ]
        if parsed:
            out.append(parsed)
    return out


def _latest(facts: list[Fact]) -> dict[tuple[date | None, date], Fact]:
    """One fact per (start, end) period: the most recently filed."""
    best: dict[tuple[date | None, date], Fact] = {}
    for f in facts:
        key = (f.start, f.end)
        if key not in best or f.filed > best[key].filed:
            best[key] = f
    return best


def _in(days: int, bounds: tuple[int, int]) -> bool:
    return bounds[0] <= days <= bounds[1]


def flow_series(per_concept: list[list[Fact]], period: Period) -> dict[date, float]:
    """Values by period end for a flow line, filling gaps from lower-priority concepts."""
    out: dict[date, float] = {}
    for facts in per_concept:
        latest = _latest(facts).values()
        annual = {f.end: f for f in latest if _in(f.days, ANNUAL_DAYS)}
        if period == "annual":
            series = {end: f.val for end, f in annual.items()}
        else:
            quarters = {f.end: f for f in latest if _in(f.days, QUARTER_DAYS)}
            series = {end: f.val for end, f in quarters.items()}
            # Derive missing Q4s: FY minus the three reported quarters inside the year.
            for end, fy in annual.items():
                if end in series or fy.start is None:
                    continue
                inside = [
                    q for q in quarters.values() if q.start and fy.start <= q.start and q.end < end
                ]
                if len(inside) == 3:
                    series[end] = fy.val - sum(q.val for q in inside)
        for end, val in series.items():
            out.setdefault(end, val)
    return out


def instant_series(per_concept: list[list[Fact]]) -> dict[date, float]:
    out: dict[date, float] = {}
    for facts in per_concept:
        latest: dict[date, Fact] = {}
        for f in facts:
            if f.end not in latest or f.filed > latest[f.end].filed:
                latest[f.end] = f
        for end, f in latest.items():
            out.setdefault(end, f.val)
    return out


# ── Statements ────────────────────────────────────────────────────────────────


def fiscal_label(end: date, period: Period) -> str:
    """FY label by the calendar year the fiscal year ends in (NVIDIA's Jan 2026 year end is
    its fiscal 2026); quarters by end month."""
    if period == "annual":
        return f"FY{end.year}"
    return end.strftime("%b %Y")


def _snap(ends: list[date], target: date, tolerance: int = 10) -> date | None:
    """Match a balance-sheet date to a column end (fiscal calendars drift by a few days)."""
    best = min(ends, key=lambda e: abs((e - target).days), default=None)
    return best if best is not None and abs((best - target).days) <= tolerance else None


def build_statements(facts: dict[str, Any], period: Period, limit: int = 10) -> dict[str, Any]:
    ccy = reporting_currency(facts)
    flows = {
        line.key: flow_series(_facts(facts, line, ccy), period)
        for line in ALL_LINES
        if line.kind == "flow"
    }
    # Columns: periods where revenue or net income is reported (most recent first).
    anchors = set(flows.get("revenue", {})) | set(flows.get("net_income", {}))
    ends = sorted(anchors, reverse=True)[:limit]

    values: dict[str, list[float | None]] = {}
    for line in ALL_LINES:
        if line.kind == "flow":
            series = flows[line.key]
            values[line.key] = [series.get(e) for e in ends]
        else:
            raw = instant_series(_facts(facts, line, ccy))
            snapped: dict[date, float] = {}
            for d, v in sorted(raw.items()):
                col = _snap(ends, d)
                if col is not None:
                    snapped[col] = v
            values[line.key] = [snapped.get(e) for e in ends]

    statements = {
        name: [
            {"key": ln.key, "label": ln.label, "unit": ln.unit, "values": values[ln.key]}
            for ln in lines
            if any(v is not None for v in values[ln.key])
        ]
        for name, lines in STATEMENTS.items()
    }
    statements["ratios"] = ratios(values, len(ends), period)
    return {
        "period": period,
        "currency": ccy,
        "columns": [{"end": e.isoformat(), "label": fiscal_label(e, period)} for e in ends],
        "statements": statements,
    }


def _div(a: float | None, b: float | None) -> float | None:
    return a / b if a is not None and b not in (None, 0) else None


def _sub(a: float | None, b: float | None) -> float | None:
    return a - b if a is not None and b is not None else None


def ratios(v: dict[str, list[float | None]], n: int, period: Period) -> list[dict[str, Any]]:
    """Derived ratios per column. Growth compares with the same period a year earlier."""
    lag = 1 if period == "annual" else 4

    def col(key: str, i: int) -> float | None:
        return v[key][i] if i < n else None

    def growth(key: str, i: int) -> float | None:
        prev = col(key, i + lag)
        cur = col(key, i)
        return _div(_sub(cur, prev), abs(prev)) if prev else None

    def fcf(i: int) -> float | None:
        return _sub(col("cfo", i), col("capex", i))

    debt = [col("long_term_debt", i) for i in range(n)]
    rows: list[tuple[str, str, str, list[float | None]]] = [
        ("revenue_growth", "Revenue growth (YoY)", "pct", [growth("revenue", i) for i in range(n)]),
        ("eps_growth", "EPS growth (YoY)", "pct", [growth("eps_diluted", i) for i in range(n)]),
        (
            "gross_margin",
            "Gross margin",
            "pct",
            [
                _div(
                    col("gross_profit", i) or _sub(col("revenue", i), col("cost_of_revenue", i)),
                    col("revenue", i),
                )
                for i in range(n)
            ],
        ),
        (
            "operating_margin",
            "Operating margin",
            "pct",
            [_div(col("operating_income", i), col("revenue", i)) for i in range(n)],
        ),
        (
            "net_margin",
            "Net margin",
            "pct",
            [_div(col("net_income", i), col("revenue", i)) for i in range(n)],
        ),
        ("fcf", "Free cash flow", "money", [fcf(i) for i in range(n)]),
        ("fcf_margin", "FCF margin", "pct", [_div(fcf(i), col("revenue", i)) for i in range(n)]),
        (
            "roe",
            "Return on equity",
            "pct",
            [_div(col("net_income", i), col("equity", i)) for i in range(n)]
            if period == "annual"
            else [None] * n,
        ),
        (
            "roa",
            "Return on assets",
            "pct",
            [_div(col("net_income", i), col("total_assets", i)) for i in range(n)]
            if period == "annual"
            else [None] * n,
        ),
        (
            "current_ratio",
            "Current ratio",
            "x",
            [_div(col("current_assets", i), col("current_liabilities", i)) for i in range(n)],
        ),
        (
            "debt_to_equity",
            "LT debt / equity",
            "x",
            [_div(debt[i], col("equity", i)) for i in range(n)],
        ),
        (
            "tax_rate",
            "Effective tax rate",
            "pct",
            [_div(col("income_tax", i), col("pretax_income", i)) for i in range(n)],
        ),
        (
            "payout",
            "Dividend payout",
            "pct",
            [_div(col("dividends", i), col("net_income", i)) for i in range(n)],
        ),
    ]
    return [
        {"key": k, "label": label, "unit": unit, "values": vals}
        for k, label, unit, vals in rows
        if any(x is not None for x in vals)
    ]


def latest_shares(facts: dict[str, Any]) -> tuple[float | None, str | None]:
    """Most recent cover-page shares outstanding (dei), with its as-of date."""
    rows = _concept_units(facts, "dei:EntityCommonStockSharesOutstanding").get("shares", [])
    if not rows:
        return None, None
    # Multi-class issuers report one row per class on the same date: sum the latest date.
    last = max(r["end"] for r in rows)
    latest_filed = max(r.get("filed", "") for r in rows if r["end"] == last)
    total = sum(
        float(r["val"]) for r in rows if r["end"] == last and r.get("filed", "") == latest_filed
    )
    return total, last


def public_float(facts: dict[str, Any]) -> tuple[float | None, str | None]:
    rows = _concept_units(facts, "dei:EntityPublicFloat").get("USD", [])
    if not rows:
        return None, None
    last = max(rows, key=lambda r: (r["end"], r.get("filed", "")))
    return float(last["val"]), str(last["end"])
