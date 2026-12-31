"""How trading works in each country: hours, currency, settlement, taxes and option contracts.

Figures were checked on 31 December 2026 against the sources named in docs/26 and carry the date
they took effect. `paper` says whether KUBER simulates orders there; other countries are reference
cards, with a US-listed country fund as the way to practise.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Literal

CHECKED_ON = date(2026, 12, 31)


@dataclass(frozen=True)
class OptionRules:
    multiplier: int  # units per contract; index lots are in INDEX_LOTS
    style: Literal["american", "european"]
    expiry_rule: Literal["third_friday", "last_tuesday"]
    settlement: str
    rate: float  # risk-free rate used for pricing when no live rate is loaded


@dataclass(frozen=True)
class MarketRules:
    code: str
    name: str
    iso2: str
    currency: str
    benchmark: str
    hours: str
    timezone: str
    settlement: str
    taxes: tuple[str, ...]
    notes: tuple[str, ...] = ()
    lot: int = 1
    asset_classes: tuple[str, ...] = ()
    paper: bool = False
    options: OptionRules | None = None
    fund: str | None = None  # US-listed country ETF
    sources: tuple[tuple[str, str], ...] = field(default=())


MARKETS: dict[str, MarketRules] = {
    m.code: m
    for m in (
        MarketRules(
            code="US",
            name="United States",
            iso2="US",
            currency="USD",
            benchmark="S&P 500",
            hours="09:30-16:00",
            timezone="America/New_York",
            settlement="T+1",
            taxes=(
                "SEC fee on sales: $20.60 per $1 million (since 4 Apr 2026)",
                "FINRA trading fee on sales: $0.000195 a share, at most $9.79 (from 1 Jan 2027)",
            ),
            notes=(
                "The pattern day trader rule and its $25,000 minimum ended on 4 Jun 2026; brokers "
                "may phase the change in until October 2027.",
                "Nasdaq and NYSE Arca also run overnight sessions, where prices move more on "
                "fewer orders.",
            ),
            asset_classes=("equity", "etf"),
            paper=True,
            options=OptionRules(
                multiplier=100,
                style="american",
                expiry_rule="third_friday",
                settlement="Shares are delivered on exercise",
                rate=0.04,
            ),
            sources=(
                ("SEC fee advisory", "https://www.sec.gov/rules-regulations/fee-rate-advisories/2026-2"),
                (
                    "FINRA fee schedule",
                    "https://www.finra.org/rules-guidance/rule-filings/sr-finra-2024-019/fee-adjustment-schedule",
                ),
                ("FINRA notice 26-10", "https://www.finra.org/rules-guidance/notices/26-10"),
            ),
        ),
        MarketRules(
            code="IN",
            name="India",
            iso2="IN",
            currency="INR",
            benchmark="NIFTY 50",
            hours="09:15-15:30, closing auction to 15:40",
            timezone="Asia/Kolkata",
            settlement="T+1",
            taxes=(
                "Delivery: securities transaction tax of 0.1% on buys and sells",
                "Options: 0.15% of the premium on sales (since 1 Apr 2026)",
                "Futures: 0.05% on sales (since 1 Apr 2026)",
                "Stamp duty on buys, exchange and SEBI fees, and 18% GST on the fees",
            ),
            notes=(
                "Most stocks have a daily price band of 2, 5, 10 or 20%; stocks with derivatives "
                "have a band that starts at 10% and widens.",
                "KUBER uses Indian prices that are at least 30 days old here. SEBI requires that "
                "lag when market prices are used for education.",
            ),
            asset_classes=("equity",),
            options=OptionRules(
                multiplier=1,
                style="european",
                expiry_rule="last_tuesday",
                settlement="Index options settle in cash; stock options in shares",
                rate=0.06,
            ),
            fund="INDA US",
            sources=(
                ("Zerodha charges", "https://zerodha.com/charges/"),
                (
                    "SEBI session timings",
                    "https://www.sebi.gov.in/sebi_data/attachdocs/oct-2026/1792079571420.pdf",
                ),
            ),
        ),
        MarketRules(
            code="CRYPTO",
            name="Crypto",
            iso2="",
            currency="USD",
            benchmark="Bitcoin",
            hours="All day, every day",
            timezone="UTC",
            settlement="Immediate",
            taxes=("Exchange fee: 0.10% a side assumed here; it varies by exchange",),
            notes=("There is no closing bell or price band, and falls of 50% are common.",),
            asset_classes=("crypto",),
            paper=True,
        ),
        MarketRules(
            code="FX",
            name="Currencies",
            iso2="",
            currency="USD",
            benchmark="US dollar index",
            hours="Sunday evening to Friday evening, New York time",
            timezone="America/New_York",
            settlement="T+2 for most pairs",
            taxes=("The cost is the spread: 0.02% a side assumed here",),
            notes=("Prices are daily reference rates, not dealing quotes.",),
            asset_classes=("fx",),
            paper=True,
        ),
        MarketRules(
            code="GB",
            name="United Kingdom",
            iso2="GB",
            currency="GBP",
            benchmark="FTSE 100",
            hours="08:00-16:30, then a closing auction",
            timezone="Europe/London",
            settlement="T+2, moving to T+1 on 11 Oct 2027",
            taxes=("Stamp duty of 0.5% on share purchases; new listings are exempt for 3 years",),
            fund="EWU US",
        ),
        MarketRules(
            code="JP",
            name="Japan",
            iso2="JP",
            currency="JPY",
            benchmark="Nikkei 225",
            hours="09:00-11:30 and 12:30-15:30",
            timezone="Asia/Tokyo",
            settlement="Two business days",
            taxes=("Tax on gains: 20.315% for residents",),
            fund="EWJ US",
        ),
        MarketRules(
            code="DE",
            name="Germany",
            iso2="DE",
            currency="EUR",
            benchmark="DAX",
            hours="09:00-17:30, then a closing auction",
            timezone="Europe/Berlin",
            settlement="Moving to T+1 on 11 Oct 2027",
            taxes=("Tax on gains: 26.375% for residents, after a €1,000 allowance",),
            fund="EWG US",
        ),
        MarketRules(
            code="HK",
            name="Hong Kong",
            iso2="HK",
            currency="HKD",
            benchmark="Hang Seng",
            hours="09:30-12:00 and 13:00-16:00, then an auction",
            timezone="Asia/Hong_Kong",
            settlement="T+2",
            taxes=("Stamp duty of 0.1% each side, plus small levies",),
            fund="EWH US",
        ),
    )
}  # fmt: skip

# Units per index option contract, for contracts expiring from January 2026.
INDEX_LOTS = {"NIFTY": 65, "BANKNIFTY": 30}


def market_for(asset_class: str, market: str | None) -> MarketRules | None:
    """The rules a security trades under, or None if KUBER cannot simulate it."""
    if asset_class in ("equity", "etf") and market in ("US", "IN"):
        return MARKETS[market]
    return {"crypto": MARKETS["CRYPTO"], "fx": MARKETS["FX"]}.get(asset_class)
