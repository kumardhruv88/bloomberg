"""Country economic statistics: World Bank WDI + WGI, IMF WEO outlook, BIS house prices."""

from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from kuber_core.db import countries, country_indicators, dataset_vintages, securities
from kuber_core.geo import common_name
from kuber_core.imf import VINTAGE_SOURCE, is_forecast, vintage_year
from kuber_core.indicators import BY_KEY, CATEGORIES, IMF, INDICATORS, Indicator
from sqlalchemy import func, select

from kuber_api.db import Conn
from kuber_api.housing_data import all_stats, screener_values
from kuber_api.schemas import (
    CountriesEnvelope,
    CountryDetailEnvelope,
    CountryDetailOut,
    CountryOut,
    CountryOutlook,
    CountryOutlookEnvelope,
    IndicatorMeta,
    IndicatorSeries,
    Meta,
    OutlookSeries,
)

router = APIRouter(prefix="/countries", tags=["countries"])

SOURCE = "World Bank (WDI, WGI)"
LIST_SOURCE = "World Bank (WDI, WGI) · IMF WEO · BIS via FRED"
IMF_SOURCE = "IMF World Economic Outlook (DataMapper)"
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


def _meta(i: Indicator) -> IndicatorMeta:
    return IndicatorMeta(
        key=i.key,
        label=i.label,
        unit=i.unit,
        category=i.category,
        better=i.better,
        source=i.source_name,
    )


async def latest_values(
    conn: Conn, keys: tuple[str, ...], iso3: str | None = None
) -> dict[str, Any]:
    """Latest (value, year) per country and indicator.

    World Bank keys: the latest reported year. IMF keys: the current calendar year's estimate
    (projections beyond it are left to /outlook). Housing keys: from the latest BIS quarter.
    """
    by_provider: dict[str, tuple[str, ...]] = {}
    for k in keys:
        p = BY_KEY[k].provider
        by_provider[p] = (*by_provider.get(p, ()), k)
    out: dict[str, dict[str, Any]] = {}
    if wb := by_provider.get("worldbank"):
        await _latest_stored(conn, wb, out, iso3)
    if imf := by_provider.get("imf"):
        await _latest_stored(conn, imf, out, iso3, max_year=date.today().year)
    if bis := by_provider.get("bis"):
        for code, stats in (await all_stats(conn)).items():
            if iso3 and code != iso3:
                continue
            if vals := screener_values(stats, bis):
                out.setdefault(code, {}).update(vals)
    return out


async def _latest_stored(
    conn: Conn,
    keys: tuple[str, ...],
    out: dict[str, dict[str, Any]],
    iso3: str | None = None,
    max_year: int | None = None,
) -> None:
    latest_year = (
        select(
            country_indicators.c.iso3,
            country_indicators.c.indicator,
            func.max(country_indicators.c.year).label("year"),
        )
        .where(country_indicators.c.indicator.in_(keys))
        .group_by(country_indicators.c.iso3, country_indicators.c.indicator)
    )
    if max_year is not None:
        latest_year = latest_year.where(country_indicators.c.year <= max_year)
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
    for r in (await conn.execute(stmt)).all():
        out.setdefault(r.iso3, {})[r.indicator] = {"value": r.value, "year": r.year}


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
    latest = await latest_values(conn, want)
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
        meta=Meta(source=LIST_SOURCE, note=note),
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
    this_year = date.today().year
    for h in hist:
        if h.indicator.startswith("imf_") and h.year > this_year:
            continue  # projections live in /outlook
        by_key.setdefault(h.indicator, []).append(h)
    series = [
        IndicatorSeries(
            **_meta(i).model_dump(),
            years=[h.year for h in by_key.get(i.key, [])],
            values=[h.value for h in by_key.get(i.key, [])],
        )
        for i in INDICATORS
        if i.provider != "bis"  # house prices are quarterly: /countries/{code}/housing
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
        meta=Meta(
            source=f"{SOURCE} · IMF WEO",
            note="Annual data; latest year varies by indicator; IMF values up to the current year",
        ),
    )


async def imf_vintage(conn: Conn) -> str | None:
    vintage = await conn.scalar(
        select(dataset_vintages.c.vintage).where(dataset_vintages.c.source == VINTAGE_SOURCE)
    )
    # Typed explicitly: newer SQLAlchemy stubs return Any from scalar().
    return str(vintage) if vintage is not None else None


@router.get("/{code}/outlook", response_model=CountryOutlookEnvelope)
async def country_outlook(conn: Conn, code: str) -> CountryOutlookEnvelope:
    """IMF WEO history and projections, each year flagged `is_forecast`."""
    row = await find_country(conn, code)
    vintage = await imf_vintage(conn)
    today_year = date.today().year
    vy = vintage_year(vintage)
    forecast_from = vy if vy is not None else today_year
    hist = (
        await conn.execute(
            select(country_indicators)
            .where(
                country_indicators.c.iso3 == row.iso3,
                country_indicators.c.indicator.in_([i.key for i in IMF]),
            )
            .order_by(country_indicators.c.year)
        )
    ).all()
    by_key: dict[str, list[Any]] = {}
    for h in hist:
        by_key.setdefault(h.indicator, []).append(h)
    series = [
        OutlookSeries(
            **_meta(i).model_dump(),
            code=i.code,
            years=[h.year for h in by_key[i.key]],
            values=[h.value for h in by_key[i.key]],
            is_forecast=[is_forecast(h.year, vy, today_year) for h in by_key[i.key]],
        )
        for i in IMF
        if by_key.get(i.key)
    ]
    note = (
        f"Years from {forecast_from} on are IMF projections"
        if series
        else "No IMF data loaded. Run: python -m kuber_ingest imf"
    )
    return CountryOutlookEnvelope(
        data=CountryOutlook(
            iso3=row.iso3,
            name=common_name(row.iso3, row.name),
            vintage=vintage,
            forecast_from=forecast_from,
            series=series,
        ),
        meta=Meta(
            source=f"{IMF_SOURCE}, {vintage}" if vintage else IMF_SOURCE,
            note=note,
        ),
    )
