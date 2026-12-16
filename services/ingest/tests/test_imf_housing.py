"""IMF WEO and BIS house price ingest (DataMapper and FRED mocked)."""

from datetime import date
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from kuber_core.db import (
    countries,
    country_indicators,
    dataset_vintages,
    house_prices,
    init_db,
    make_engine,
    upsert,
)
from kuber_core.housing import BIS_ISO2
from kuber_core.imf import DATAMAPPER
from kuber_core.indicators import BY_KEY, IMF, STORED, WORLD_BANK
from kuber_ingest import jobs
from kuber_ingest.providers import bis_housing, imf
from kuber_ingest.settings import get_settings
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

FRED = "https://api.stlouisfed.org/fred/series/observations"


def test_catalog_providers() -> None:
    assert {i.provider for i in WORLD_BANK} == {"worldbank"}
    assert len(IMF) == 8 and all(i.key.startswith("imf_") for i in IMF)
    assert all(i.provider != "bis" for i in STORED)
    assert BY_KEY["price_level"].code == "PA.NUS.GDP.PLI"
    assert BY_KEY["political_stability"].source_name == "World Bank WGI"


def test_imf_parse_maps_codes_and_skips_bad_values() -> None:
    payload = {
        "values": {
            "NGDP_RPCH": {
                "IND": {"2025": 6.5, "2030": 6.0, "x": 1.0},
                "UVK": {"2025": 3.9},  # Kosovo → XKX
                "WEOWORLD": {"2025": 3.2},  # aggregate: not a country
                "USA": {"2025": None},
            }
        }
    }
    rows = imf.parse_indicator(payload, BY_KEY["imf_gdp_growth"], {"IND", "XKX", "USA"})
    assert sorted((r["iso3"], r["year"], r["value"]) for r in rows) == [
        ("IND", 2025, 6.5),
        ("IND", 2030, 6.0),
        ("XKX", 2025, 3.9),
    ]
    assert imf.parse_indicator({}, BY_KEY["imf_gdp_growth"], {"IND"}) == []


def test_imf_vintage_from_indicator_list() -> None:
    payload = {"indicators": {"NGDP_RPCH": {"source": "World Economic Outlook (October 2026)"}}}
    assert imf.parse_vintage(payload) == "October 2026"
    assert imf.parse_vintage({"indicators": {}}) is None


def test_bis_parse_and_merge() -> None:
    nominal = bis_housing.parse_observations(
        {
            "observations": [
                {"date": "2025-10-01", "value": "101.5"},
                {"date": "2026-01-01", "value": "."},
                {"date": "2026-04-01", "value": "103"},
            ]
        }
    )
    real = bis_housing.parse_observations({"observations": [{"date": "2026-01-01", "value": "99"}]})
    rows = bis_housing.merge("IND", nominal, real)
    assert [(r["date"], r["nominal"], r["real"]) for r in rows] == [
        (date(2025, 10, 1), 101.5, None),
        (date(2026, 1, 1), None, 99.0),
        (date(2026, 4, 1), 103.0, None),
    ]


async def _engine(tmp_path: Path) -> AsyncEngine:
    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 't.db').as_posix()}")
    await init_db(engine)
    async with engine.begin() as conn:
        await upsert(
            conn,
            countries,
            [
                {"iso3": "IND", "iso2": "IN", "name": "India", "source": "World Bank"},
                {"iso3": "GBR", "iso2": "GB", "name": "United Kingdom", "source": "World Bank"},
            ],
        )
    return engine


@pytest.mark.asyncio
@respx.mock
async def test_load_imf_replaces_rows_and_stores_vintage(tmp_path: Path) -> None:
    engine = await _engine(tmp_path)
    async with engine.begin() as conn:  # a stale year from an older vintage is dropped
        await upsert(
            conn,
            country_indicators,
            [{"iso3": "IND", "indicator": "imf_gdp_growth", "year": 2040, "value": 1.0}],
        )
    respx.get(f"{DATAMAPPER}/indicators").mock(
        return_value=httpx.Response(
            200,
            json={"indicators": {"NGDP_RPCH": {"source": "World Economic Outlook (April 2027)"}}},
        )
    )

    def values(request: httpx.Request) -> httpx.Response:
        code = request.url.path.rsplit("/", 1)[-1]
        if code == "LUR":
            return httpx.Response(404)
        return httpx.Response(200, json={"values": {code: {"IND": {"2026": 6.4, "2027": 6.3}}}})

    respx.get(url__regex=rf"{DATAMAPPER}/[A-Z_]+$").mock(side_effect=values)
    results = await jobs.load_imf(engine)
    assert results["imf"] == 14  # 7 indicators x 2 years (LUR failed, skipped)
    async with engine.connect() as conn:
        years = (
            await conn.execute(
                select(country_indicators.c.year).where(
                    country_indicators.c.indicator == "imf_gdp_growth"
                )
            )
        ).scalars()
        assert sorted(years) == [2026, 2027]
        vintage = await conn.scalar(select(dataset_vintages.c.vintage))
        assert vintage == "April 2027"
    await engine.dispose()


@pytest.mark.asyncio
@respx.mock
async def test_load_housing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    engine = await _engine(tmp_path)
    monkeypatch.setattr(bis_housing, "PACE_SEC", 0)
    cfg = get_settings().model_copy(update={"fred_api_key": "k"})
    monkeypatch.setattr(jobs, "get_settings", lambda: cfg)

    def fred(request: httpx.Request) -> httpx.Response:
        sid = request.url.params["series_id"]
        if sid == "QINN628BIS":
            obs: list[dict[str, Any]] = [{"date": "2026-04-01", "value": "372.0"}]
        elif sid == "QINR628BIS":
            obs = [{"date": "2026-04-01", "value": "162.1"}]
        elif sid.startswith("QGB"):
            return httpx.Response(400)  # unknown series → skipped
        else:
            raise AssertionError(f"unexpected series {sid}")
        return httpx.Response(200, json={"observations": obs})

    respx.get(FRED).mock(side_effect=fred)
    assert "IN" in BIS_ISO2 and "GB" in BIS_ISO2
    assert await jobs.load_housing(engine) == {"housing": 1}
    async with engine.connect() as conn:
        rows = (await conn.execute(select(house_prices))).all()
    assert [(r.iso3, r.nominal, r.real) for r in rows] == [("IND", 372.0, 162.1)]
    await engine.dispose()


@pytest.mark.asyncio
async def test_load_housing_needs_key(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    engine = await _engine(tmp_path)
    cfg = get_settings().model_copy(update={"fred_api_key": ""})
    monkeypatch.setattr(jobs, "get_settings", lambda: cfg)
    assert await jobs.load_housing(engine) == {}
    await engine.dispose()
