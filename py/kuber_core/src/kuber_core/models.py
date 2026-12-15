"""Canonical models. Every provider adapter must map its payloads into these types.

See docs/09-data-model.md (schemas) and docs/10-api-spec.md (envelope).
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AssetClass(StrEnum):
    EQUITY = "equity"
    ETF = "etf"
    INDEX = "index"
    FX = "fx"
    CRYPTO = "crypto"
    GOVT = "govt"
    FUND = "fund"
    OPTION = "option"
    CMDTY = "cmdty"


class Market(StrEnum):
    """Terminal market codes (docs/03). Map to MIC codes in the security master."""

    US = "US"
    IN = "IN"  # NSE
    IB = "IB"  # BSE
    LN = "LN"
    JP = "JP"
    HK = "HK"
    GR = "GR"


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid", str_strip_whitespace=True)


class DataMeta(_Model):
    """Provenance attached to every value served to users (trust + attribution)."""

    source: str = Field(min_length=1, description="Human-readable provider name")
    as_of: datetime
    delay_sec: int = Field(default=0, ge=0)
    citation_id: str | None = None


class Envelope[T](_Model):
    data: T
    meta: DataMeta


class Security(_Model):
    security_id: str = Field(pattern=r"^KUB[A-Z2-7]{9}$")
    ticker: str = Field(min_length=1, max_length=20)
    market: Market | None = None
    asset_class: AssetClass
    name: str
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    figi: str | None = Field(default=None, pattern=r"^BBG[A-Z0-9]{9}$")
    isin: str | None = Field(default=None, pattern=r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")
    entity_id: str | None = None

    @property
    def display(self) -> str:
        parts = [self.ticker, self.market.value if self.market else None]
        return " ".join(p for p in parts if p)


class Quote(_Model):
    security_id: str
    last: Decimal
    prev_close: Decimal | None = None
    bid: Decimal | None = None
    ask: Decimal | None = None
    volume: int | None = Field(default=None, ge=0)
    ts: datetime

    @property
    def change(self) -> Decimal | None:
        return None if self.prev_close is None else self.last - self.prev_close

    @property
    def change_pct(self) -> Decimal | None:
        if self.prev_close in (None, 0):
            return None
        assert self.prev_close is not None
        return (self.last - self.prev_close) / self.prev_close


class Bar(_Model):
    """Daily OHLCV bar. Validates OHLC consistency (docs/06 §4 data quality)."""

    security_id: str
    ts: date
    open: Decimal = Field(gt=0)
    high: Decimal = Field(gt=0)
    low: Decimal = Field(gt=0)
    close: Decimal = Field(gt=0)
    adj_close: Decimal | None = Field(default=None, gt=0)
    volume: int = Field(ge=0)
    source: str

    @model_validator(mode="after")
    def _check_ohlc(self) -> Self:
        if self.low > min(self.open, self.close) or self.high < max(self.open, self.close):
            raise ValueError("OHLC inconsistent: low must be <= open/close <= high")
        if self.low > self.high:
            raise ValueError("OHLC inconsistent: low > high")
        return self
