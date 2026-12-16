"""Response schemas for company data from Finnhub: news, earnings, insiders, peers, analysts,
metrics (docs/10-api-spec.md, "Company data"). Percentages are fractions (0.05 = 5%)."""

from datetime import date

from pydantic import BaseModel

from kuber_api.schemas import Meta

# ── Earnings ──────────────────────────────────────────────────────────────────


class EarningsQuarter(BaseModel):
    """A reported quarter: EPS estimate vs actual (Finnhub /stock/earnings)."""

    period: date
    year: int | None
    quarter: int | None
    eps_estimate: float | None
    eps_actual: float | None
    surprise: float | None
    surprise_pct: float | None


class EarningsEvent(BaseModel):
    """A calendar entry (past or upcoming) with EPS and revenue estimate vs actual."""

    symbol: str
    date: date
    hour: str | None  # bmo (before open) | amc (after close) | dmh (during hours) | None
    year: int | None
    quarter: int | None
    eps_estimate: float | None
    eps_actual: float | None
    eps_surprise_pct: float | None
    revenue_estimate: float | None
    revenue_actual: float | None
    revenue_surprise_pct: float | None


class EpsPoint(BaseModel):
    period: date
    eps: float


class EarningsOut(BaseModel):
    security_id: str
    symbol: str
    history: list[EarningsQuarter]
    events: list[EarningsEvent]
    next: EarningsEvent | None
    eps_trend: list[EpsPoint]
    beat_rate: float | None


class EarningsEnvelope(BaseModel):
    data: EarningsOut
    meta: Meta


class CalendarRow(EarningsEvent):
    name: str | None
    security_id: str | None
    covered: bool


class CalendarOut(BaseModel):
    start: date
    end: date
    universe: str
    total: int
    rows: list[CalendarRow]


class CalendarEnvelope(BaseModel):
    data: CalendarOut
    meta: Meta


# ── Insiders ──────────────────────────────────────────────────────────────────


class InsiderTxn(BaseModel):
    name: str
    code: str
    kind: str  # buy | sell | other
    label: str
    shares: float
    held_after: float | None
    price: float | None
    value: float | None
    transaction_date: date | None
    filing_date: date | None
    derivative: bool


class InsiderMonth(BaseModel):
    month: str  # YYYY-MM
    buy_shares: float
    sell_shares: float
    net_shares: float
    buy_value: float
    sell_value: float
    net_value: float
    transactions: int


class InsiderHolder(BaseModel):
    name: str
    net_shares: float
    net_value: float
    buys: int
    sells: int
    transactions: int
    held_after: float | None
    last_date: date | None


class InsiderSummary(BaseModel):
    window_months: int
    buys: int
    sells: int
    buy_value: float
    sell_value: float
    net_value: float
    net_shares: float
    insiders: int


class InsidersOut(BaseModel):
    security_id: str
    symbol: str
    summary: InsiderSummary
    monthly: list[InsiderMonth]
    holders: list[InsiderHolder]
    transactions: list[InsiderTxn]


class InsidersEnvelope(BaseModel):
    data: InsidersOut
    meta: Meta


# ── Analysts ──────────────────────────────────────────────────────────────────


class RecommendationTrend(BaseModel):
    period: date
    strong_buy: int
    buy: int
    hold: int
    sell: int
    strong_sell: int
    total: int
    # 1 = strong buy … 5 = strong sell
    score: float | None


class AnalystsOut(BaseModel):
    security_id: str
    symbol: str
    consensus: str | None
    latest: RecommendationTrend | None
    trends: list[RecommendationTrend]


class AnalystsEnvelope(BaseModel):
    data: AnalystsOut
    meta: Meta


# ── Metrics ───────────────────────────────────────────────────────────────────


class MetricItem(BaseModel):
    key: str
    label: str
    value: float | str | None
    unit: str  # usd | x | pct | num | date


class MetricGroup(BaseModel):
    key: str
    label: str
    items: list[MetricItem]


class MetricsOut(BaseModel):
    security_id: str
    symbol: str
    groups: list[MetricGroup]


class MetricsEnvelope(BaseModel):
    data: MetricsOut
    meta: Meta


# ── Peers ─────────────────────────────────────────────────────────────────────


class PeerRow(BaseModel):
    symbol: str
    security_id: str | None
    name: str | None
    is_subject: bool
    price: float | None
    change: float | None
    change_pct: float | None
    price_source: str | None
    market_cap: float | None
    pe: float | None
    forward_pe: float | None
    ev_ebitda: float | None
    ps: float | None
    pb: float | None
    gross_margin: float | None
    operating_margin: float | None
    net_margin: float | None
    revenue_growth: float | None
    eps_growth: float | None
    roe: float | None
    dividend_yield: float | None
    beta: float | None
    return_52w: float | None


class PeersOut(BaseModel):
    security_id: str
    symbol: str
    rows: list[PeerRow]


class PeersEnvelope(BaseModel):
    data: PeersOut
    meta: Meta


# ── IPO calendar ──────────────────────────────────────────────────────────────


class IpoRow(BaseModel):
    date: date
    symbol: str | None
    name: str
    exchange: str | None
    status: str  # expected | priced | filed | withdrawn
    price_low: float | None
    price_high: float | None
    shares: float | None
    value: float | None
    spac: bool


class IpoOut(BaseModel):
    start: date
    end: date
    total: int
    rows: list[IpoRow]


class IpoEnvelope(BaseModel):
    data: IpoOut
    meta: Meta
