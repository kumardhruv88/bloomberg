"""Country indicator catalog: World Bank (WDI, WGI), IMF WEO and BIS house prices.

Shared by the ingest jobs (what to fetch) and the API (labels, units, categories, sources).
`better` says which direction is favourable, for colouring only, never for advice.

Providers:
- `worldbank`: annual, fetched by `kuber-ingest countries`; `code` is the WDI/WGI code and
  `wb_source` the World Bank source id (2 = WDI, 3 = WGI).
- `imf`: IMF World Economic Outlook via DataMapper, fetched by `kuber-ingest imf` and stored
  in country_indicators under the `imf_` key; includes projections to ~2030 (see
  `kuber_core.imf`). Screener values are the current calendar year's estimate.
- `bis`: derived from the BIS residential property price indices on FRED (`house_prices`
  table, `kuber-ingest housing`); computed at request time, never stored as indicators.

Units: `pct` values are percent (4.9 = 4.9%); `ratio` is a plain ratio (1.0 = parity);
`months` is months of imports.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Unit = Literal["usd", "pct", "count", "years", "score", "index", "ratio", "months"]
Provider = Literal["worldbank", "imf", "bis"]


@dataclass(frozen=True)
class Indicator:
    key: str
    code: str
    label: str
    unit: Unit
    category: str
    better: Literal["higher", "lower", "neutral"] = "neutral"
    source: int = 2  # World Bank source id: 2 = WDI, 3 = WGI (worldbank provider only)
    provider: Provider = "worldbank"

    @property
    def source_name(self) -> str:
        """Human-readable source for the indicator meta."""
        if self.provider == "imf":
            return "IMF World Economic Outlook"
        if self.provider == "bis":
            return "BIS residential property prices (via FRED)"
        return "World Bank WGI" if self.source == 3 else "World Bank WDI"


def _i(*args: object, **kw: object) -> Indicator:
    return Indicator(*args, **kw)  # type: ignore[arg-type]


def _imf(key: str, code: str, label: str, unit: Unit, better: str) -> Indicator:
    return _i(key, code, label, unit, "Outlook (IMF)", better, provider="imf")


def _bis(key: str, label: str) -> Indicator:
    return _i(key, key, label, "pct", "Housing", "neutral", provider="bis")


MONEY = "Money & loans"

INDICATORS: tuple[Indicator, ...] = (
    # Economy
    _i("gdp", "NY.GDP.MKTP.CD", "GDP", "usd", "Economy", "higher"),
    _i("gdp_growth", "NY.GDP.MKTP.KD.ZG", "GDP growth (real)", "pct", "Economy", "higher"),
    _i("gdp_per_capita", "NY.GDP.PCAP.CD", "GDP per capita", "usd", "Economy", "higher"),
    _i(
        "gdp_per_capita_ppp",
        "NY.GDP.PCAP.PP.CD",
        "GDP per capita (PPP)",
        "usd",
        "Economy",
        "higher",
    ),
    _i("inflation", "FP.CPI.TOTL.ZG", "Inflation (CPI)", "pct", "Economy", "lower"),
    _i(
        "inflation_deflator",
        "NY.GDP.DEFL.KD.ZG",
        "Inflation (GDP deflator)",
        "pct",
        "Economy",
        "lower",
    ),
    _i("unemployment", "SL.UEM.TOTL.ZS", "Unemployment", "pct", "Economy", "lower"),
    _i("gini", "SI.POV.GINI", "Gini index (inequality)", "index", "Economy", "lower"),
    # Trade
    _i("exports", "NE.EXP.GNFS.CD", "Exports of goods & services", "usd", "Trade", "higher"),
    _i("imports", "NE.IMP.GNFS.CD", "Imports of goods & services", "usd", "Trade"),
    _i("trade_gdp", "NE.TRD.GNFS.ZS", "Trade (% of GDP)", "pct", "Trade"),
    _i(
        "current_account",
        "BN.CAB.XOKA.GD.ZS",
        "Current account (% of GDP)",
        "pct",
        "Trade",
        "higher",
    ),
    _i(
        "hightech_exports",
        "TX.VAL.TECH.MF.ZS",
        "High-tech exports (% of manuf.)",
        "pct",
        "Trade",
        "higher",
    ),
    # Investment & markets
    _i("fdi_inflows", "BX.KLT.DINV.CD.WD", "FDI net inflows", "usd", "Investment", "higher"),
    _i(
        "fdi_gdp",
        "BX.KLT.DINV.WD.GD.ZS",
        "FDI net inflows (% of GDP)",
        "pct",
        "Investment",
        "higher",
    ),
    _i(
        "market_cap", "CM.MKT.LCAP.CD", "Stock market capitalisation", "usd", "Investment", "higher"
    ),
    _i("market_cap_gdp", "CM.MKT.LCAP.GD.ZS", "Market cap (% of GDP)", "pct", "Investment"),
    _i("listed_companies", "CM.MKT.LDOM.NO", "Listed domestic companies", "count", "Investment"),
    _i("reserves", "FI.RES.TOTL.CD", "Total reserves incl. gold", "usd", "Investment", "higher"),
    # Fiscal & monetary (stability)
    _i(
        "govt_debt",
        "GC.DOD.TOTL.GD.ZS",
        "Central government debt (% of GDP)",
        "pct",
        "Fiscal & monetary",
        "lower",
    ),
    _i("tax_revenue", "GC.TAX.TOTL.GD.ZS", "Tax revenue (% of GDP)", "pct", "Fiscal & monetary"),
    _i(
        "reserves_months",
        "FI.RES.TOTL.MO",
        "Reserves (months of imports)",
        "months",
        "Fiscal & monetary",
        "higher",
    ),
    # Money & loans
    _i("lending_rate", "FR.INR.LEND", "Lending interest rate", "pct", MONEY),
    _i("real_interest", "FR.INR.RINR", "Real interest rate", "pct", MONEY),
    _i(
        "interest_spread",
        "FR.INR.LNDP",
        "Interest rate spread (lending minus deposit)",
        "pct",
        MONEY,
        "lower",
    ),
    _i(
        "private_credit",
        "FS.AST.PRVT.GD.ZS",
        "Domestic credit to private sector (% of GDP)",
        "pct",
        MONEY,
    ),
    _i("broad_money", "FM.LBL.BMNY.GD.ZS", "Broad money (% of GDP)", "pct", MONEY),
    # People
    _i("population", "SP.POP.TOTL", "Population", "count", "People"),
    _i("pop_growth", "SP.POP.GROW", "Population growth", "pct", "People"),
    _i("net_migration", "SM.POP.NETM", "Net migration", "count", "People"),
    _i("life_expectancy", "SP.DYN.LE00.IN", "Life expectancy", "years", "People", "higher"),
    _i("urban_pop", "SP.URB.TOTL.IN.ZS", "Urban population", "pct", "People"),
    _i("internet", "IT.NET.USER.ZS", "Internet users", "pct", "People", "higher"),
    _i("electricity", "EG.ELC.ACCS.ZS", "Access to electricity", "pct", "People", "higher"),
    _i("tertiary_enrol", "SE.TER.ENRR", "Tertiary enrolment (gross)", "pct", "People", "higher"),
    _i(
        "price_level",
        "PA.NUS.GDP.PLI",
        "Price level index vs US (cost-of-living proxy, US = 100)",
        "index",
        "People",
    ),
    _i(
        "remittances",
        "BX.TRF.PWKR.DT.GD.ZS",
        "Personal remittances received (% of GDP)",
        "pct",
        "People",
    ),
    # Governance (score ≈ -2.5 weak … +2.5 strong)
    _i(
        "gov_effectiveness",
        "GOV_WGI_GE.EST",
        "Government effectiveness",
        "score",
        "Governance",
        "higher",
        3,
    ),
    _i("rule_of_law", "GOV_WGI_RL.EST", "Rule of law", "score", "Governance", "higher", 3),
    _i(
        "corruption_control",
        "GOV_WGI_CC.EST",
        "Control of corruption",
        "score",
        "Governance",
        "higher",
        3,
    ),
    _i(
        "political_stability",
        "GOV_WGI_PV.EST",
        "Political stability",
        "score",
        "Governance",
        "higher",
        3,
    ),
    _i(
        "regulatory_quality",
        "GOV_WGI_RQ.EST",
        "Regulatory quality",
        "score",
        "Governance",
        "higher",
        3,
    ),
    _i(
        "voice_accountability",
        "GOV_WGI_VA.EST",
        "Voice & accountability",
        "score",
        "Governance",
        "higher",
        3,
    ),
    # Housing (BIS via FRED, quarterly; computed from house_prices)
    _bis("housing_real_yoy", "House prices, real (YoY)"),
    _bis("housing_nominal_yoy", "House prices, nominal (YoY)"),
    _bis("housing_real_cagr_5y", "House prices, real (5-year CAGR)"),
    _bis("housing_nominal_cagr_5y", "House prices, nominal (5-year CAGR)"),
    # Outlook (IMF WEO; current-year estimate in the screener, projections in /outlook)
    _imf("imf_gdp_growth", "NGDP_RPCH", "Real GDP growth (IMF)", "pct", "higher"),
    _imf("imf_inflation", "PCPIPCH", "Inflation, average CPI (IMF)", "pct", "lower"),
    _imf("imf_unemployment", "LUR", "Unemployment (IMF)", "pct", "lower"),
    _imf("imf_govt_debt", "GGXWDG_NGDP", "General govt gross debt (% of GDP, IMF)", "pct", "lower"),
    _imf(
        "imf_fiscal_balance",
        "GGXCNL_NGDP",
        "Govt net lending/borrowing (% of GDP, IMF)",
        "pct",
        "higher",
    ),
    _imf("imf_current_account", "BCA_NGDPD", "Current account (% of GDP, IMF)", "pct", "higher"),
    _imf("imf_gdp_per_capita", "NGDPDPC", "GDP per capita (IMF)", "usd", "higher"),
    _imf("imf_gdp_per_capita_ppp", "PPPPC", "GDP per capita, PPP (IMF, intl $)", "usd", "higher"),
)

BY_KEY = {i.key: i for i in INDICATORS}
CATEGORIES = tuple(dict.fromkeys(i.category for i in INDICATORS))
WORLD_BANK = tuple(i for i in INDICATORS if i.provider == "worldbank")
IMF = tuple(i for i in INDICATORS if i.provider == "imf")
HOUSING = tuple(i for i in INDICATORS if i.provider == "bis")
STORED = WORLD_BANK + IMF  # rows in country_indicators
