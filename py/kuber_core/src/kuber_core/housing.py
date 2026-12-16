"""BIS residential property price indices on FRED, and the house-price maths.

Series (quarterly, index 2010 = 100): nominal `Q{ISO2}N628BIS`, real (CPI-deflated)
`Q{ISO2}R628BIS`. The list below was validated against FRED's series search (Dec 2026):
58 economies, excluding the BIS aggregates (XM euro area, 4T emerging, 5R advanced).
Where BIS only has a city index, `CITY_ONLY` names the city.

Growth figures are percent (3.2 = +3.2%), like other macro values in the API.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import date
from typing import Any, Final

_BIS = (
    "AE AT AU BE BG BR CA CH CL CN CO CY CZ DE DK EE ES FI FR GB GR HK HR HU ID IE IL IN "
    "IS IT JP KR LT LU LV MA MK MT MX MY NL NO NZ PE PH PL PT RO RS RU SE SG SI SK TH TR "
    "US ZA"
)
BIS_ISO2: Final[tuple[str, ...]] = tuple(_BIS.split())

CITY_ONLY: Final[dict[str, str]] = {
    "IS": "Reykjavik",
    "MK": "Skopje",
    "PH": "Makati",
    "TH": "Bangkok",
}

MORTGAGE_SERIES = "MORTGAGE30US"  # Freddie Mac 30-year fixed, weekly, percent


def nominal_id(iso2: str) -> str:
    return f"Q{iso2.upper()}N628BIS"


def real_id(iso2: str) -> str:
    return f"Q{iso2.upper()}R628BIS"


def _shift_years(d: date, years: int) -> date:
    return d.replace(year=d.year - years)


def _pct(new: float, old: float | None) -> float | None:
    if old is None or old <= 0:
        return None
    return round((new / old - 1) * 100, 3)


def cagr(new: float, old: float | None, years: int) -> float | None:
    """Compound annual growth rate in percent; None when the base is missing or not positive."""
    if old is None or old <= 0 or new <= 0 or years <= 0:
        return None
    growth: float = (new / old) ** (1 / years) - 1
    return round(growth * 100, 3)


def _lookup(by_date: dict[date, float], d: date) -> float | None:
    return by_date.get(d)


def series_stats(dates: Sequence[date], values: Sequence[float | None]) -> dict[str, Any]:
    """Latest value, YoY and 5/10-year CAGR for one quarterly index.

    Comparisons use the same quarter in earlier years (exact date match), so a gap in the
    history gives None rather than a mismatched base.
    """
    pts = [(d, v) for d, v in zip(dates, values, strict=True) if v is not None]
    if not pts:
        return {"latest": None, "date": None, "yoy": None, "cagr_5y": None, "cagr_10y": None}
    by_date = dict(pts)
    last_d, last_v = pts[-1]
    return {
        "latest": round(last_v, 3),
        "date": last_d.isoformat(),
        "yoy": _pct(last_v, _lookup(by_date, _shift_years(last_d, 1))),
        "cagr_5y": cagr(last_v, _lookup(by_date, _shift_years(last_d, 5)), 5),
        "cagr_10y": cagr(last_v, _lookup(by_date, _shift_years(last_d, 10)), 10),
    }


def housing_stats(
    dates: Sequence[date],
    nominal: Sequence[float | None],
    real: Sequence[float | None],
    spark_quarters: int = 40,
) -> dict[str, Any]:
    """Nominal and real stats plus the last `spark_quarters` points of both indices."""
    n, r = series_stats(dates, nominal), series_stats(dates, real)
    keep = range(max(0, len(dates) - spark_quarters), len(dates))
    return {
        "date": n["date"] or r["date"],
        "nominal": n["latest"],
        "real": r["latest"],
        "nominal_yoy": n["yoy"],
        "real_yoy": r["yoy"],
        "nominal_cagr_5y": n["cagr_5y"],
        "real_cagr_5y": r["cagr_5y"],
        "nominal_cagr_10y": n["cagr_10y"],
        "real_cagr_10y": r["cagr_10y"],
        "spark_dates": [dates[i].isoformat() for i in keep],
        "spark_nominal": [nominal[i] for i in keep],
        "spark_real": [real[i] for i in keep],
    }
