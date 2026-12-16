"""House-price statistics from the `house_prices` table (BIS via FRED), shared by the housing
endpoints and the country screener."""

from __future__ import annotations

from datetime import date
from typing import Any

from kuber_core.db import house_prices
from kuber_core.housing import housing_stats
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncConnection

Series = tuple[list[date], list[float | None], list[float | None]]


async def load_series(conn: AsyncConnection, iso3: str | None = None) -> dict[str, Series]:
    """Quarterly (dates, nominal, real) per country, oldest first."""
    stmt = select(house_prices).order_by(house_prices.c.iso3, house_prices.c.date)
    if iso3:
        stmt = stmt.where(house_prices.c.iso3 == iso3)
    out: dict[str, Series] = {}
    for r in (await conn.execute(stmt)).all():
        d, n, rl = out.setdefault(r.iso3, ([], [], []))
        d.append(r.date)
        n.append(r.nominal)
        rl.append(r.real)
    return out


async def all_stats(conn: AsyncConnection) -> dict[str, dict[str, Any]]:
    return {iso3: housing_stats(*s) for iso3, s in (await load_series(conn)).items()}


SCREENER_FIELDS = {
    "housing_real_yoy": "real_yoy",
    "housing_nominal_yoy": "nominal_yoy",
    "housing_real_cagr_5y": "real_cagr_5y",
    "housing_nominal_cagr_5y": "nominal_cagr_5y",
}


def screener_values(stats: dict[str, Any], keys: tuple[str, ...]) -> dict[str, dict[str, Any]]:
    """Housing catalog keys → {value, year} (year of the latest quarter)."""
    if not stats.get("date"):
        return {}
    year = int(stats["date"][:4])
    out: dict[str, dict[str, Any]] = {}
    for k in keys:
        v = stats.get(SCREENER_FIELDS.get(k, ""))
        if v is not None:
            out[k] = {"value": v, "year": year}
    return out
