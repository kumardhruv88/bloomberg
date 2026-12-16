"""API response schemas (docs/10-api-spec.md)."""

from datetime import date, datetime

from pydantic import BaseModel, Field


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


# ── Crypto & commodities ──────────────────────────────────────────────────────


class CryptoCoin(BaseModel):
    id: str
    symbol: str
    name: str | None
    rank: int | None
    image: str | None
    price: float | None
    market_cap: float | None
    volume_24h: float | None
    high_24h: float | None
    low_24h: float | None
    change_1h: float | None
    change_24h: float | None
    change_7d: float | None
    change_30d: float | None
    change_1y: float | None
    ath: float | None
    ath_change: float | None
    circulating_supply: float | None
    max_supply: float | None
    spark_7d: list[float]


class CryptoGlobal(BaseModel):
    total_market_cap: float | None
    total_volume: float | None
    market_cap_change_24h: float | None
    btc_dominance: float | None
    eth_dominance: float | None
    active_cryptocurrencies: int | None
    markets: int | None


class CryptoOut(BaseModel):
    model_config = {"populate_by_name": True}

    global_: CryptoGlobal = Field(alias="global")
    coins: list[CryptoCoin]


class CryptoEnvelope(BaseModel):
    data: CryptoOut
    meta: Meta


class Commodity(BaseModel):
    key: str
    name: str
    unit: str
    proxy: str
    price: float
    change_pct: float | None
    high_52w: float
    low_52w: float
    return_1y: float | None
    dates: list[str]
    closes: list[float]


class CommoditiesOut(BaseModel):
    items: list[Commodity]
    usdinr: float | None
    gold_silver_ratio: float | None
    gold_inr_10g: float | None
    silver_inr_kg: float | None


class CommoditiesEnvelope(BaseModel):
    data: CommoditiesOut
    meta: Meta


# ── Countries ─────────────────────────────────────────────────────────────────


class IndicatorMeta(BaseModel):
    key: str
    label: str
    unit: str
    category: str
    better: str
    source: str


class LatestValue(BaseModel):
    value: float
    year: int


class CountryOut(BaseModel):
    iso3: str
    iso2: str
    name: str
    region: str | None
    income_level: str | None
    capital: str | None
    latitude: float | None
    longitude: float | None
    latest: dict[str, LatestValue]


class CountriesEnvelope(BaseModel):
    data: list[CountryOut]
    indicators: list[IndicatorMeta]
    meta: Meta


class IndicatorSeries(IndicatorMeta):
    years: list[int]
    values: list[float]


class CountryDetailOut(BaseModel):
    iso3: str
    iso2: str
    name: str
    region: str | None
    income_level: str | None
    lending_type: str | None
    capital: str | None
    latitude: float | None
    longitude: float | None
    categories: list[str]
    series: list[IndicatorSeries]
    securities_listed: int


class CountryDetailEnvelope(BaseModel):
    data: CountryDetailOut
    meta: Meta


# ── Screener snapshot ─────────────────────────────────────────────────────────


class SnapshotRow(BaseModel):
    security_id: str
    ticker: str
    name: str
    sector: str | None
    indices: list[str]
    last: float
    as_of: str
    chg_1d: float | None
    ret_1w: float | None
    ret_1m: float | None
    ret_3m: float | None
    ret_6m: float | None
    ret_1y: float | None
    ret_ytd: float | None
    high_52w: float
    low_52w: float
    from_high: float | None
    volume: float | None
    traded_value: float | None
    avg_value_20d: float | None
    sma50_gap: float | None
    sma200_gap: float | None
    rsi14: float | None
    bars: int


class SnapshotOut(BaseModel):
    market: str
    as_of: str | None
    rows: list[SnapshotRow]


class SnapshotEnvelope(BaseModel):
    data: SnapshotOut
    meta: Meta


# ── Website: news, encyclopedia and live country data (apps/web/lib/api/site.ts) ──


class Article(BaseModel):
    id: str
    title: str
    description: str | None
    url: str
    source: str
    source_icon: str | None
    image: str | None
    published_at: str
    countries: list[str]
    categories: list[str]
    keywords: list[str]
    provider: str


class NewsPage(BaseModel):
    articles: list[Article]
    next_page: str | None
    total: int | None


class NewsEnvelope(BaseModel):
    data: NewsPage
    meta: Meta


class ArticlesEnvelope(BaseModel):
    data: list[Article]
    meta: Meta


class Wiki(BaseModel):
    title: str
    description: str | None
    extract: str
    thumbnail: str | None
    url: str


class WikiEnvelope(BaseModel):
    data: Wiki
    meta: Meta


class CountryMarket(BaseModel):
    """A country's stock market via its US-listed ETF. Changes and returns are fractions."""

    iso3: str
    iso2: str
    name: str
    ticker: str
    tracks: str
    last: float
    change_pct: float | None
    return_1m: float | None
    return_ytd: float | None
    return_1y: float | None
    as_of: str


class CountryMarketHistory(CountryMarket):
    dates: list[str]
    closes: list[float]


class CountryMarketsEnvelope(BaseModel):
    data: list[CountryMarket]
    meta: Meta


class MacroPoint(BaseModel):
    key: str
    label: str
    unit: str = "pct"
    value: float
    date: str
    previous: float | None
    series_id: str
    dates: list[str]
    values: list[float]


class LiveCurrency(BaseModel):
    code: str
    name: str
    per_usd: float | None
    per_inr: float | None
    as_of: str | None


class CountryLive(BaseModel):
    iso3: str
    currency: LiveCurrency | None
    market: CountryMarketHistory | None
    macro: list[MacroPoint]


class CountryLiveEnvelope(BaseModel):
    data: CountryLive
    meta: Meta


class Fx(BaseModel):
    base: str
    as_of: str | None
    rates: dict[str, float]


class FxEnvelope(BaseModel):
    data: Fx
    meta: Meta


# ── Country pillars: housing, rates, trade, outlook ───────────────────────────


class HousingRow(BaseModel):
    """BIS residential property prices (index 2010 = 100). Growth figures are percent."""

    iso3: str
    iso2: str
    name: str
    coverage: str | None  # city name when BIS only has a city index, else None (national)
    date: str | None
    nominal: float | None
    real: float | None
    nominal_yoy: float | None
    real_yoy: float | None
    nominal_cagr_5y: float | None
    real_cagr_5y: float | None
    nominal_cagr_10y: float | None
    real_cagr_10y: float | None
    spark_dates: list[str]
    spark_nominal: list[float | None]
    spark_real: list[float | None]


class HousingEnvelope(BaseModel):
    data: list[HousingRow]
    meta: Meta


class HousingHistory(BaseModel):
    dates: list[str]
    nominal: list[float | None]
    real: list[float | None]


class CountryHousing(HousingRow):
    history: HousingHistory


class CountryHousingEnvelope(BaseModel):
    data: CountryHousing
    meta: Meta


class RatePoint(BaseModel):
    """A FRED series' latest value (percent), the previous one and recent history."""

    value: float
    date: str
    previous: float | None
    series_id: str
    label: str
    dates: list[str]
    values: list[float]


class CountryRates(BaseModel):
    iso3: str
    iso2: str
    name: str
    policy_rate: RatePoint | None
    yield_10y: RatePoint | None
    cpi_yoy: RatePoint | None
    real_policy_rate: float | None  # policy rate minus CPI YoY, percentage points
    lending_rate: LatestValue | None
    real_interest: LatestValue | None
    interest_spread: LatestValue | None
    private_credit: LatestValue | None


class RatesOut(BaseModel):
    countries: list[CountryRates]
    us_mortgage_30y: RatePoint | None


class RatesEnvelope(BaseModel):
    data: RatesOut
    meta: Meta


class TradePartner(BaseModel):
    code: int  # Comtrade partner code (M49 variant)
    iso3: str | None
    name: str
    value: float  # USD
    share: float  # fraction of the flow total


class TradeProduct(BaseModel):
    code: str  # HS chapter, 2 digits
    name: str
    value: float
    share: float


class TradeFlow(BaseModel):
    total: float  # USD
    partners: list[TradePartner]
    products: list[TradeProduct]
    partner_hhi: float | None  # Herfindahl-Hirschman index of partner shares, 0-1
    product_hhi: float | None  # same over HS chapters
    share_china: float | None
    share_us: float | None
    share_eu27: float | None


class CountryTrade(BaseModel):
    iso3: str
    name: str
    year: int
    reporter_code: int
    exports: TradeFlow | None
    imports: TradeFlow | None
    balance: float | None  # exports minus imports, USD


class CountryTradeEnvelope(BaseModel):
    data: CountryTrade
    meta: Meta


class OutlookSeries(IndicatorMeta):
    code: str
    years: list[int]
    values: list[float]
    is_forecast: list[bool]


class CountryOutlook(BaseModel):
    iso3: str
    name: str
    vintage: str | None
    forecast_from: int
    series: list[OutlookSeries]


class CountryOutlookEnvelope(BaseModel):
    data: CountryOutlook
    meta: Meta


class DividendYear(BaseModel):
    end: str
    label: str
    dps: float
    eps: float | None
    payout: float | None


class DividendQuarter(BaseModel):
    end: str
    label: str
    dps: float


class DividendsOut(BaseModel):
    security_id: str
    currency: str
    pays: bool
    trailing_dps: float | None
    trailing_basis: str | None
    price: float | None
    price_date: date | None
    yield_: float | None = Field(serialization_alias="yield")
    payout: float | None
    growth_1y: float | None
    growth_5y: float | None
    growth_10y: float | None
    years_of_increases: int
    years_without_cut: int
    annual: list[DividendYear]
    quarterly: list[DividendQuarter]


class DividendsEnvelope(BaseModel):
    data: DividendsOut
    meta: Meta


class InsiderPerson(BaseModel):
    cik: str
    name: str
    title: str | None
    officer: bool
    director: bool
    ten_percent: bool
    other: str | None
    last_filed: str
    filings: int


class ManagementOut(BaseModel):
    security_id: str
    officers: list[InsiderPerson]
    directors: list[InsiderPerson]
    owners: list[InsiderPerson]
    filings_read: int
    proxy_url: str | None


class ManagementEnvelope(BaseModel):
    data: ManagementOut
    meta: Meta
