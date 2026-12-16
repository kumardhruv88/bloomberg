"""FRED monthly macro series per country (validated against the live FRED API, Dec 2026).

Patterns cover the OECD Main Economic Indicators and Eurostat HICP mirrors on FRED. Each
pattern lists only the ISO2 codes where the series exists and is current; coverage was
checked series by series, because FRED answers HTTP 400 for IDs that do not exist.

`units` is FRED's transformation: "lin" = as published, "pc1" = % change from a year ago
(used to turn a price index into CPI inflation).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final


@dataclass(frozen=True)
class MacroSeries:
    key: str
    label: str
    series_id: str
    units: str = "lin"
    # FRED frequency aggregation for daily series: "m" monthly, end of period.
    frequency: str | None = None


LABELS: Final[dict[str, str]] = {
    "yield_10y": "10-year government bond yield",
    "cpi_yoy": "CPI inflation (YoY)",
    "unemployment": "Unemployment rate",
    "policy_rate": "Policy / overnight rate",
}
KEYS: Final[tuple[str, ...]] = tuple(LABELS)

# OECD MEI long-term rates: 10-year government bond yields, % p.a.
_YIELD = "IRLTLT01{}M156N"
_YIELD_ISO2 = (
    "AT AU BE CA CH CL CZ DE DK ES FI FR GB GR HU IE IL IT JP KR LU MX NL NO NZ PL PT SE SI SK ZA"
)
# Eurostat HICP total index (2015=100), fresh for the EU/EEA, Switzerland and Turkiye.
_HICP = "CP0000{}M086NEST"
_HICP_ISO2 = (
    "AT BE BG CH CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LT LU LV MT NL NO PL PT RO SE SI SK TR"
)
# OECD MEI CPI, % change on a year earlier. Discontinued in early 2025, so it is only a
# fallback where no fresher HICP exists; the served date shows how old it is.
_CPI_MEI = "CPALTT01{}M659N"
_CPI_MEI_ISO2 = "BR CA CN GB ID IL IN ZA"
# OECD harmonised unemployment rate, monthly, seasonally adjusted.
_UNEMP = "LRHUTTTT{}M156S"
_UNEMP_ISO2 = (
    "AT AU BE CA CL CZ DE DK EE ES FI FR GB GR HU IE IL IS IT JP KR LU MX NL NO PL PT SE SI SK TR"
)
# OECD MEI immediate rates (call money / interbank overnight): tracks the policy rate.
# Euro-area members all show the euro overnight rate.
_CALL = "IRSTCI01{}M156N"
_CALL_ISO2 = (
    "AT AU BE BR CA CH CL CN CZ DE DK EE ES FI FR GB GR HU ID IE IL IN IS IT JP KR LU MX NL NO "
    "NZ PL PT RU SI SK TR ZA"
)

# Countries whose own series replace the patterns entirely.
EXCEPTIONS: Final[dict[str, tuple[MacroSeries, ...]]] = {
    "US": (
        MacroSeries("yield_10y", LABELS["yield_10y"], "DGS10", frequency="m"),
        MacroSeries("cpi_yoy", LABELS["cpi_yoy"], "CPIAUCSL", units="pc1"),
        MacroSeries("unemployment", LABELS["unemployment"], "UNRATE"),
        MacroSeries("policy_rate", "Fed funds effective rate", "FEDFUNDS"),
    ),
}


def macro_series(iso2: str) -> list[MacroSeries]:
    """FRED series for a country, in KEYS order; [] when FRED has none."""
    iso2 = iso2.upper()
    if iso2 in EXCEPTIONS:
        return list(EXCEPTIONS[iso2])
    out: list[MacroSeries] = []
    if iso2 in _YIELD_ISO2.split():
        out.append(MacroSeries("yield_10y", LABELS["yield_10y"], _YIELD.format(iso2)))
    if iso2 in _HICP_ISO2.split():
        out.append(MacroSeries("cpi_yoy", LABELS["cpi_yoy"], _HICP.format(iso2), units="pc1"))
    elif iso2 in _CPI_MEI_ISO2.split():
        out.append(MacroSeries("cpi_yoy", LABELS["cpi_yoy"], _CPI_MEI.format(iso2)))
    if iso2 in _UNEMP_ISO2.split():
        out.append(MacroSeries("unemployment", LABELS["unemployment"], _UNEMP.format(iso2)))
    if iso2 in _CALL_ISO2.split():
        out.append(MacroSeries("policy_rate", LABELS["policy_rate"], _CALL.format(iso2)))
    return out


def coverage() -> dict[str, int]:
    """How many countries get each macro key (US included)."""
    patterns = (_YIELD_ISO2, _HICP_ISO2, _CPI_MEI_ISO2, _UNEMP_ISO2, _CALL_ISO2)
    every = {c for p in patterns for c in p.split()} | set(EXCEPTIONS)
    counts = dict.fromkeys(KEYS, 0)
    for c in every:
        for s in macro_series(c):
            counts[s.key] += 1
    return counts
