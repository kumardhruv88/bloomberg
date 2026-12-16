"""API response schemas (docs/10-api-spec.md)."""

from datetime import datetime

from pydantic import BaseModel


class Meta(BaseModel):
    source: str
    as_of: datetime | None = None
    delay_sec: int = 0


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
