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
