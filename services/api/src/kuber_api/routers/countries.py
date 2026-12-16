"""Country economic statistics (World Bank WDI + WGI)."""

from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from kuber_core.db import countries, country_indicators, securities
from kuber_core.geo import common_name
from kuber_core.indicators import BY_KEY, CATEGORIES, INDICATORS
from sqlalchemy import func, select

from kuber_api.db import Conn
from kuber_api.schemas import (
    CountriesEnvelope,
    CountryDetailEnvelope,
    CountryDetailOut,
    CountryOut,
    IndicatorMeta,
    IndicatorSeries,
    Meta,
)

router = APIRouter(prefix="/countries", tags=["countries"])

SOURCE = "World Bank (WDI, WGI)"
LIST_KEYS = (
    "gdp",
    "gdp_growth",
    "gdp_per_capita",
    "inflation",
    "unemployment",
    "govt_debt",
    "current_account",
    "population",
    "fdi_inflows",
    "exports",
    "market_cap",
    "rule_of_law",
)


def _meta(i: Any) -> IndicatorMeta:
    return IndicatorMeta(
        key=i.key, label=i.label, unit=i.unit, category=i.category, better=i.better
    )


async def _latest(conn: Conn, keys: tuple[str, ...], iso3: str | None = None) -> dict[str, Any]:
    """Latest available (value, year) per country and indicator."""
    latest_year = (
        select(
            country_indicators.c.iso3,
            country_indicators.c.indicator,
            func.max(country_indicators.c.year).label("year"),
        )
        .where(country_indicators.c.indicator.in_(keys))
        .group_by(country_indicators.c.iso3, country_indicators.c.indicator)
    )
    if iso3:
        latest_year = latest_year.where(country_indicators.c.iso3 == iso3)
    ly = latest_year.subquery()
    stmt = select(
        country_indicators.c.iso3,
        country_indicators.c.indicator,
        country_indicators.c.year,
        country_indicators.c.value,
    ).join(
        ly,
        (country_indicators.c.iso3 == ly.c.iso3)
        & (country_indicators.c.indicator == ly.c.indicator)
        & (country_indicators.c.year == ly.c.year),
    )
    out: dict[str, dict[str, Any]] = {}
    for r in (await conn.execute(stmt)).all():
        out.setdefault(r.iso3, {})[r.indicator] = {"value": r.value, "year": r.year}
    return out


def parse_keys(raw: str | None) -> tuple[str, ...]:
    """`all` → every catalog indicator; `a,b` → those (validated); empty → LIST_KEYS."""
    if not raw or not raw.strip():
        return LIST_KEYS
    if raw.strip().lower() == "all":
        return tuple(i.key for i in INDICATORS)
    keys = tuple(dict.fromkeys(k.strip() for k in raw.split(",") if k.strip()))
    unknown = [k for k in keys if k not in BY_KEY]
    if unknown:
        raise HTTPException(422, f"Unknown indicator keys: {', '.join(unknown)}")
    return keys or LIST_KEYS


async def find_country(conn: Conn, code: str) -> Any:
    """Country row by ISO3 or ISO2 code, or 404."""
    code = code.strip().upper()
    col = countries.c.iso3 if len(code) == 3 else countries.c.iso2
    row = (await conn.execute(select(countries).where(col == code))).first()
    if row is None:
        raise HTTPException(404, f"Country '{code}' not found")
    return row


@router.get("", response_model=CountriesEnvelope)
async def list_countries(
    conn: Conn,
    region: str | None = None,
    income: str | None = None,
    q: Annotated[str | None, Query(max_length=60)] = None,
    keys: Annotated[str | None, Query(max_length=1000)] = None,
) -> CountriesEnvelope:
    """Economies with the latest value of each requested indicator (`keys=all` for every one)."""
    want = parse_keys(keys)
    stmt = select(countries)
    if region:
        stmt = stmt.where(countries.c.region == region)
    if income:
        stmt = stmt.where(countries.c.income_level == income)
    rows = sorted(
        (await conn.execute(stmt)).all(), key=lambda r: common_name(r.iso3, r.name).casefold()
    )
    if q and q.strip():
        # Match the World Bank name and the common name, so "Korea" and "South Korea" both work.
        needle = q.strip().casefold()
        rows = [
            r
            for r in rows
            if needle in r.name.casefold()
            or needle in common_name(r.iso3, r.name).casefold()
            or needle.upper() in (r.iso3, r.iso2)
        ]
    latest = await _latest(conn, want)
    data = [
        CountryOut(
            iso3=r.iso3,
            iso2=r.iso2,
            name=common_name(r.iso3, r.name),
            region=r.region,
            income_level=r.income_level,
            capital=r.capital,
            latitude=r.latitude,
            longitude=r.longitude,
            latest=latest.get(r.iso3, {}),
        )
        for r in rows
    ]
    note = None if data else "No countries loaded. Run: python -m kuber_ingest countries"
    return CountriesEnvelope(
        data=data,
        indicators=[_meta(BY_KEY[k]) for k in want],
        meta=Meta(source=SOURCE, note=note),
    )


@router.get("/{code}", response_model=CountryDetailEnvelope)
async def country(conn: Conn, code: str) -> CountryDetailEnvelope:
    """Full profile: every indicator's annual history, plus securities listed in the country."""
    row = await find_country(conn, code)
    hist = (
        await conn.execute(
            select(country_indicators)
            .where(country_indicators.c.iso3 == row.iso3)
            .order_by(country_indicators.c.year)
        )
    ).all()
    by_key: dict[str, list[Any]] = {}
    for h in hist:
        by_key.setdefault(h.indicator, []).append(h)
    series = [
        IndicatorSeries(
            **_meta(i).model_dump(),
            years=[h.year for h in by_key.get(i.key, [])],
            values=[h.value for h in by_key.get(i.key, [])],
        )
        for i in INDICATORS
    ]
    listed = await conn.scalar(
        select(func.count()).select_from(securities).where(securities.c.country == row.iso2)
    )
    return CountryDetailEnvelope(
        data=CountryDetailOut(
            iso3=row.iso3,
            iso2=row.iso2,
            name=common_name(row.iso3, row.name),
            region=row.region,
            income_level=row.income_level,
            lending_type=row.lending_type,
            capital=row.capital,
            latitude=row.latitude,
            longitude=row.longitude,
            categories=list(CATEGORIES),
            series=series,
            securities_listed=listed or 0,
        ),
        meta=Meta(source=SOURCE, note="Annual data; latest year varies by indicator"),
    )
