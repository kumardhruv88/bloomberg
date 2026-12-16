"""API response schemas (docs/10-api-spec.md)."""

from datetime import date, datetime

from pydantic import BaseModel


class Meta(BaseModel):
    source: str
    as_of: datetime | date | None = None
    delay_sec: int = 0
    note: str | None = None


class SecurityOut(BaseModel):
    security_id: str
    ticker: str
    market: str | None
    asset_class: str
    name: str
    exchange: str | None
    currency: str
    country: str | None = None
    isin: str | None = None
    cik: int | None = None
    sector: str | None = None
    region: str | None = None
    display: str


class SecurityEnvelope(BaseModel):
    data: SecurityOut
    meta: Meta


class SearchEnvelope(BaseModel):
    data: list[SecurityOut]
    meta: Meta


class BarOut(BaseModel):
    date: date
    open: float
    high: float
    low: float
    close: float
    volume: float | None


class BarsEnvelope(BaseModel):
    data: list[BarOut]
    meta: Meta


class QuoteOut(BaseModel):
    security_id: str
    display: str
    name: str
    currency: str
    last: float
    prev_close: float | None
    change: float | None
    change_pct: float | None
    as_of: date
    source: str


class QuotesEnvelope(BaseModel):
    data: list[QuoteOut]
    meta: Meta


class MonitorRow(BaseModel):
    """A monitor/watchlist line. Price fields are null when no bars are loaded yet."""

    security_id: str
    ticker: str
    market: str | None
    asset_class: str
    name: str
    currency: str
    region: str | None = None
    display: str
    last: float | None = None
    prev_close: float | None = None
    change: float | None = None
    change_pct: float | None = None
    volume: float | None = None
    traded_value: float | None = None
    high52: float | None = None
    low52: float | None = None
    spark: list[float] = []
    as_of: date | None = None
    source: str | None = None


class MonitorEnvelope(BaseModel):
    data: list[MonitorRow]
    meta: Meta


# ── Fundamentals (SEC EDGAR) ──────────────────────────────────────────────────


class FormerName(BaseModel):
    name: str | None
    until: str | None


class ProfileOut(BaseModel):
    security_id: str
    cik: int
    legal_name: str | None
    industry: str | None
    sic: str | None
    category: str | None
    fiscal_year_end: str | None
    state_of_incorporation: str | None
    ein: str | None
    phone: str | None
    website: str | None
    business_address: str | None
    exchanges: list[str]
    tickers: list[str]
    former_names: list[FormerName]
    shares_outstanding: float | None = None
    shares_as_of: str | None = None
    public_float: float | None = None
    public_float_as_of: str | None = None


class ProfileEnvelope(BaseModel):
    data: ProfileOut
    meta: Meta


class StatementColumn(BaseModel):
    end: str
    label: str


class StatementLine(BaseModel):
    key: str
    label: str
    unit: str
    values: list[float | None]


class FinancialsOut(BaseModel):
    security_id: str
    period: str
    currency: str
    columns: list[StatementColumn]
    statements: dict[str, list[StatementLine]]


class FinancialsEnvelope(BaseModel):
    data: FinancialsOut
    meta: Meta


class FilingOut(BaseModel):
    form: str
    group: str
    filing_date: str | None
    report_date: str | None
    accession: str
    description: str
    items: str | None
    size: int | None
    url: str
    index_url: str


class FilingsOut(BaseModel):
    security_id: str
    total: int
    groups: dict[str, int]
    filings: list[FilingOut]


class FilingsEnvelope(BaseModel):
    data: FilingsOut
    meta: Meta


# ── Analytics & status ────────────────────────────────────────────────────────


class CloseSeries(BaseModel):
    security_id: str
    display: str
    ticker: str
    market: str | None
    asset_class: str
    name: str
    currency: str
    dates: list[date]
    closes: list[float]


class ClosesEnvelope(BaseModel):
    data: list[CloseSeries]
    meta: Meta


class IngestRunOut(BaseModel):
    job: str
    provider: str
    status: str
    rows: int
    started_at: datetime
    finished_at: datetime | None
    error: str | None


class SourceCoverage(BaseModel):
    source: str
    bars: int
    securities: int
    first: date
    last: date


class StatusOut(BaseModel):
    runs: list[IngestRunOut]
    coverage: list[SourceCoverage]
    securities_by_class: dict[str, int]


class StatusEnvelope(BaseModel):
    data: StatusOut
    meta: Meta
