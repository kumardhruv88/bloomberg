"""Country-level market proxies shared by ingest and the API.

Most countries' headline stock indices are not on free data plans, so a US-listed
country ETF stands in as "the country's stock market". Each one tracks a broad
MSCI or FTSE country index and trades in USD.
"""

from __future__ import annotations

from typing import Final

# ISO3 -> (ETF ticker, what it tracks)
COUNTRY_ETFS: Final[dict[str, tuple[str, str]]] = {
    "USA": ("SPY", "S&P 500"),
    "IND": ("INDA", "MSCI India"),
    "CHN": ("MCHI", "MSCI China"),
    "JPN": ("EWJ", "MSCI Japan"),
    "DEU": ("EWG", "MSCI Germany"),
    "GBR": ("EWU", "MSCI United Kingdom"),
    "FRA": ("EWQ", "MSCI France"),
    "ITA": ("EWI", "MSCI Italy"),
    "ESP": ("EWP", "MSCI Spain"),
    "NLD": ("EWN", "MSCI Netherlands"),
    "CHE": ("EWL", "MSCI Switzerland"),
    "SWE": ("EWD", "MSCI Sweden"),
    "BEL": ("EWK", "MSCI Belgium"),
    "AUT": ("EWO", "MSCI Austria"),
    "DNK": ("EDEN", "MSCI Denmark"),
    "FIN": ("EFNL", "MSCI Finland"),
    "NOR": ("NORW", "MSCI Norway"),
    "IRL": ("EIRL", "MSCI Ireland"),
    "POL": ("EPOL", "MSCI Poland"),
    "GRC": ("GREK", "MSCI Greece"),
    "TUR": ("TUR", "MSCI Turkey"),
    "ISR": ("EIS", "MSCI Israel"),
    "CAN": ("EWC", "MSCI Canada"),
    "MEX": ("EWW", "MSCI Mexico"),
    "BRA": ("EWZ", "MSCI Brazil"),
    "ARG": ("ARGT", "MSCI All Argentina 25/50"),
    "CHL": ("ECH", "MSCI Chile"),
    "PER": ("EPU", "MSCI All Peru"),
    "AUS": ("EWA", "MSCI Australia"),
    "NZL": ("ENZL", "MSCI New Zealand"),
    "KOR": ("EWY", "MSCI South Korea"),
    "TWN": ("EWT", "MSCI Taiwan"),
    "HKG": ("EWH", "MSCI Hong Kong"),
    "SGP": ("EWS", "MSCI Singapore"),
    "MYS": ("EWM", "MSCI Malaysia"),
    "IDN": ("EIDO", "MSCI Indonesia"),
    "PHL": ("EPHE", "MSCI Philippines"),
    "THA": ("THD", "MSCI Thailand"),
    "VNM": ("VNM", "MarketVector Vietnam"),
    "ZAF": ("EZA", "MSCI South Africa"),
    "SAU": ("KSA", "MSCI Saudi Arabia"),
    "ARE": ("UAE", "MSCI UAE"),
    "QAT": ("QAT", "MSCI Qatar"),
}

# US index proxies (SPX/NDX/DJI/RUT are not on free plans).
US_INDEX_ETFS: Final[dict[str, str]] = {
    "SPY": "S&P 500",
    "QQQ": "Nasdaq-100",
    "DIA": "Dow Jones Industrial Average",
    "IWM": "Russell 2000",
}

# World Bank names are formal or sorted ("Korea, Rep.", "Egypt, Arab Rep.", "Bahamas, The").
# ISO3 -> the name people use. Countries whose World Bank name is already friendly are absent.
COMMON_NAMES: Final[dict[str, str]] = {
    "BHS": "Bahamas",
    "BRN": "Brunei",
    "CIV": "Côte d'Ivoire",
    "COD": "DR Congo",
    "COG": "Republic of the Congo",
    "CUW": "Curaçao",
    "EGY": "Egypt",
    "FSM": "Micronesia",
    "GMB": "Gambia",
    "HKG": "Hong Kong",
    "IRN": "Iran",
    "KGZ": "Kyrgyzstan",
    "KNA": "Saint Kitts and Nevis",
    "KOR": "South Korea",
    "LAO": "Laos",
    "LCA": "Saint Lucia",
    "MAC": "Macao",
    "MAF": "Saint Martin",
    "NRU": "Nauru",
    "PRI": "Puerto Rico",
    "PRK": "North Korea",
    "PSE": "Palestine",
    "RUS": "Russia",
    "SOM": "Somalia",
    "STP": "São Tomé and Príncipe",
    "SVK": "Slovakia",
    "SXM": "Sint Maarten",
    "SYR": "Syria",
    "TUR": "Türkiye",
    "VCT": "Saint Vincent and the Grenadines",
    "VEN": "Venezuela",
    "VGB": "British Virgin Islands",
    "VIR": "US Virgin Islands",
    "VNM": "Vietnam",
    "YEM": "Yemen",
}

# Wikipedia article titles where the common name is ambiguous or not the article's title.
WIKI_TITLES: Final[dict[str, str]] = {
    "CHI": "Channel Islands",
    "CIV": "Ivory Coast",
    "COD": "Democratic Republic of the Congo",
    "COG": "Republic of the Congo",
    "FSM": "Federated States of Micronesia",
    "GEO": "Georgia (country)",
    "GMB": "The Gambia",
    "BHS": "The Bahamas",
    "IRL": "Republic of Ireland",
    "MAC": "Macau",
    "MAF": "Collectivity of Saint Martin",
    "PSE": "State of Palestine",
    "TUR": "Turkey",
    "VIR": "United States Virgin Islands",
}


def common_name(iso3: str, name: str) -> str:
    """The friendly display name for a World Bank economy."""
    return COMMON_NAMES.get(iso3.upper(), name)


def wiki_title(iso3: str, name: str) -> str:
    """English Wikipedia article title for a country (spaces as underscores)."""
    title = WIKI_TITLES.get(iso3.upper()) or common_name(iso3, name)
    return title.replace(" ", "_")
