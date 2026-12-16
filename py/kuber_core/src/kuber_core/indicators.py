"""Country indicator catalog (World Bank WDI + Worldwide Governance Indicators).

Shared by the ingest job (what to fetch) and the API (labels, units, categories).
`better` says which direction is favourable, for colouring only, never for advice.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Unit = Literal["usd", "pct", "count", "years", "score", "index"]


@dataclass(frozen=True)
class Indicator:
    key: str
    code: str
    label: str
    unit: Unit
    category: str
    better: Literal["higher", "lower", "neutral"] = "neutral"
    source: int = 2  # World Bank source id: 2 = WDI, 3 = WGI


def _i(*args: object, **kw: object) -> Indicator:
    return Indicator(*args, **kw)  # type: ignore[arg-type]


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
    # Fiscal & monetary
    _i(
        "govt_debt",
        "GC.DOD.TOTL.GD.ZS",
        "Central government debt (% of GDP)",
        "pct",
        "Fiscal & monetary",
        "lower",
    ),
    _i("tax_revenue", "GC.TAX.TOTL.GD.ZS", "Tax revenue (% of GDP)", "pct", "Fiscal & monetary"),
    _i("lending_rate", "FR.INR.LEND", "Lending interest rate", "pct", "Fiscal & monetary"),
    _i("real_interest", "FR.INR.RINR", "Real interest rate", "pct", "Fiscal & monetary"),
    _i("broad_money", "FM.LBL.BMNY.GD.ZS", "Broad money (% of GDP)", "pct", "Fiscal & monetary"),
    # People
    _i("population", "SP.POP.TOTL", "Population", "count", "People"),
    _i("pop_growth", "SP.POP.GROW", "Population growth", "pct", "People"),
    _i("net_migration", "SM.POP.NETM", "Net migration", "count", "People"),
    _i("life_expectancy", "SP.DYN.LE00.IN", "Life expectancy", "years", "People", "higher"),
    _i("urban_pop", "SP.URB.TOTL.IN.ZS", "Urban population", "pct", "People"),
    _i("internet", "IT.NET.USER.ZS", "Internet users", "pct", "People", "higher"),
    _i("electricity", "EG.ELC.ACCS.ZS", "Access to electricity", "pct", "People", "higher"),
    _i("tertiary_enrol", "SE.TER.ENRR", "Tertiary enrolment (gross)", "pct", "People", "higher"),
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
)

BY_KEY = {i.key: i for i in INDICATORS}
CATEGORIES = tuple(dict.fromkeys(i.category for i in INDICATORS))
