"""IMF World Economic Outlook via the keyless DataMapper API.

`https://www.imf.org/external/datamapper/api/v1/{INDICATOR}` returns every economy's
annual values, history plus projections (about five years ahead). The indicator list
(`/api/v1/indicators`) names the vintage in `source`, e.g. "World Economic Outlook
(October 2026)".

Forecast rule: DataMapper does not expose WEO's per-country "estimates start after" year,
so every year from the vintage's year on is flagged `is_forecast`. For the October 2026
WEO that is 2026 onwards; a few countries' previous year may still be a staff estimate.
"""

from __future__ import annotations

import re
from typing import Final

DATAMAPPER = "https://www.imf.org/external/datamapper/api/v1"

# IMF codes that differ from the World Bank's ISO3 codes.
IMF_TO_ISO3: Final[dict[str, str]] = {"UVK": "XKX", "WBG": "PSE"}

VINTAGE_SOURCE = "imf_weo"  # key in the dataset_vintages table


def to_iso3(imf_code: str) -> str:
    return IMF_TO_ISO3.get(imf_code, imf_code)


def vintage_label(source: str | None) -> str | None:
    """'World Economic Outlook (October 2026)' → 'October 2026'."""
    if not source:
        return None
    m = re.search(r"\(([A-Za-z]+ \d{4})\)", source)
    return m.group(1) if m else None


def vintage_year(vintage: str | None) -> int | None:
    m = re.search(r"(\d{4})", vintage or "")
    return int(m.group(1)) if m else None


def is_forecast(year: int, vintage_yr: int | None, today_year: int) -> bool:
    """Projection flag: years from the vintage year on (current year if vintage unknown)."""
    return year >= (vintage_yr if vintage_yr is not None else today_year)
