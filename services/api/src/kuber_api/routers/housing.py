"""House prices: BIS residential property price indices (nominal and real) via FRED."""

from __future__ import annotations

from datetime import date
from typing import Any

from fastapi import APIRouter, HTTPException
from kuber_core.db import countries
from kuber_core.geo import common_name
from kuber_core.housing import CITY_ONLY, housing_stats
from sqlalchemy import select

from kuber_api.db import Conn
from kuber_api.housing_data import load_series
from kuber_api.routers.countries import find_country
from kuber_api.schemas import (
    CountryHousing,
    CountryHousingEnvelope,
    HousingEnvelope,
    HousingHistory,
    HousingRow,
    Meta,
)

router = APIRouter(tags=["housing"])

SOURCE = "BIS residential property prices via FRED"
NOTE = (
    "Quarterly index, 2010 = 100; real = deflated by CPI. "
    "YoY and CAGR are percent, comparing the same quarter in earlier years."
)


def _row(country: Any, stats: dict[str, Any]) -> dict[str, Any]:
    return {
        "iso3": country.iso3,
        "iso2": country.iso2,
        "name": common_name(country.iso3, country.name),
        "coverage": CITY_ONLY.get(country.iso2),
        **stats,
    }


@router.get("/housing", response_model=HousingEnvelope)
async def housing(conn: Conn) -> HousingEnvelope:
    """Every economy with BIS house prices: latest index, YoY, 5/10-year CAGR, sparkline."""
    series = await load_series(conn)
    rows = (
        await conn.execute(
            select(countries.c.iso3, countries.c.iso2, countries.c.name).where(
                countries.c.iso3.in_(list(series))
            )
        )
    ).all()
    data = [HousingRow(**_row(r, housing_stats(*series[r.iso3]))) for r in rows]
    data.sort(key=lambda h: h.name.casefold())
    last = max((h.date for h in data if h.date), default=None)
    as_of = date.fromisoformat(last) if last else None
    note = NOTE if data else "No house prices loaded. Run: python -m kuber_ingest housing"
    return HousingEnvelope(data=data, meta=Meta(source=SOURCE, as_of=as_of, note=note))


@router.get("/countries/{code}/housing", response_model=CountryHousingEnvelope)
async def country_housing(conn: Conn, code: str) -> CountryHousingEnvelope:
    """Full quarterly history (nominal and real) plus the same stats as /housing."""
    row = await find_country(conn, code)
    series = (await load_series(conn, row.iso3)).get(row.iso3)
    if not series:
        raise HTTPException(404, f"No BIS house price data for {row.iso3}")
    dates, nominal, real = series
    stats = housing_stats(dates, nominal, real)
    return CountryHousingEnvelope(
        data=CountryHousing(
            **_row(row, stats),
            history=HousingHistory(
                dates=[d.isoformat() for d in dates], nominal=nominal, real=real
            ),
        ),
        meta=Meta(
            source=SOURCE,
            as_of=date.fromisoformat(stats["date"]) if stats["date"] else None,
            note=NOTE,
        ),
    )
