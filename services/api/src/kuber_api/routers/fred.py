"""FRED: any series by ID, series search, and the US economic release calendar.

All three read the St. Louis Fed API with the server's FRED_API_KEY and are cached in the
database, so the terminal's FRED and ECO functions cost a handful of upstream calls a day.
"""

from __future__ import annotations

import asyncio
import re
from datetime import date, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.schemas import Meta
from kuber_api.settings import Settings, get_settings

router = APIRouter(tags=["fred"])
Cfg = Annotated[Settings, Depends(get_settings)]

BASE = "https://api.stlouisfed.org/fred"
SOURCE = "FRED, Federal Reserve Bank of St. Louis"
SERIES_TTL = timedelta(hours=6)
SEARCH_TTL = timedelta(days=1)
CALENDAR_TTL = timedelta(hours=6)
SERIES_ID_RE = re.compile(r"^[A-Za-z0-9_.]{1,40}$")
MAX_POINTS = 5000


# ── Schemas ───────────────────────────────────────────────────────────────────


class FredSeries(BaseModel):
    id: str
    title: str
    units: str
    frequency: str
    seasonal_adjustment: str | None
    last_updated: str | None
    notes: str | None
    dates: list[str]
    values: list[float]


class FredSeriesEnvelope(BaseModel):
    data: FredSeries
    meta: Meta


class FredSearchHit(BaseModel):
    id: str
    title: str
    units: str
    frequency: str
    observation_end: str | None
    popularity: int | None


class FredSearchEnvelope(BaseModel):
    data: list[FredSearchHit]
    meta: Meta


class HeadlineValue(BaseModel):
    series_id: str
    units: str  # FRED transformation: lin, chg or pc1
    label: str
    unit: str
    date: str
    value: float
    previous: float | None


class EconomicRelease(BaseModel):
    date: str
    release_id: int
    name: str
    importance: int  # 1 low · 2 medium · 3 high
    headline: HeadlineValue | None


class EconomicCalendarEnvelope(BaseModel):
    data: list[EconomicRelease]
    meta: Meta


# ── Release importance and headline figures ───────────────────────────────────

# FRED release id → (importance, headline series, label, unit, FRED units). Matched by id, not
# name, because FRED has many near-namesakes ("Research Consumer Price Index", state versions).
# Units: pc1 = percent change from a year ago, chg = change, lin = level.
Spec = tuple[str, str, str, str]
KEY_RELEASES: dict[int, tuple[int, Spec | None]] = {
    50: (3, ("PAYEMS", "Payrolls, monthly change", "thousands", "chg")),  # Employment Situation
    10: (3, ("CPIAUCSL", "CPI inflation, year on year", "%", "pc1")),  # Consumer Price Index
    53: (3, ("A191RL1Q225SBEA", "Real GDP growth, annualised", "%", "lin")),  # GDP
    54: (3, ("PCEPILFE", "Core PCE inflation, year on year", "%", "pc1")),  # Income and Outlays
    46: (2, ("PPIFIS", "PPI final demand, year on year", "%", "pc1")),  # Producer Price Index
    9: (2, ("RSAFS", "Retail sales, year on year", "%", "pc1")),  # Advance retail sales
    192: (2, ("JTSJOL", "Job openings", "thousands", "lin")),  # JOLTS
    13: (2, ("INDPRO", "Industrial production, year on year", "%", "pc1")),  # G.17
    180: (2, ("ICSA", "Initial jobless claims", "claims", "lin")),  # Weekly claims
    27: (
        2,
        ("HOUST", "Housing starts, annual rate", "thousands", "lin"),
    ),  # Residential construction
    91: (2, ("UMCSENT", "Consumer sentiment", "index", "lin")),  # Surveys of Consumers
    51: (2, ("BOPGSTB", "Trade balance", "USD mn", "lin")),  # International trade
    97: (2, ("HSN1F", "New home sales, annual rate", "thousands", "lin")),  # New residential sales
    291: (2, None),  # Existing Home Sales
    47: (2, None),  # Productivity and Costs
    11: (2, None),  # Employment Cost Index
}
# Released every business day; noise in a calendar.
SKIP_RELEASES = {101}  # FOMC Press Release


def classify(release_id: int) -> tuple[int, Spec | None]:
    """Importance (1 to 3) and headline series spec for a FRED release."""
    return KEY_RELEASES.get(release_id, (1, None))


# ── Upstream ──────────────────────────────────────────────────────────────────


def _key(cfg: Settings) -> str:
    if not cfg.fred_api_key:
        raise HTTPException(503, "FRED is not set up: add FRED_API_KEY to .env")
    return cfg.fred_api_key


async def _get(http: httpx.AsyncClient, path: str, **params: Any) -> dict[str, Any]:
    res = await http.get(f"{BASE}/{path}", params={**params, "file_type": "json"})
    if res.status_code == 400:
        # FRED answers 400 for unknown series IDs.
        raise LookupError(res.json().get("error_message", "Bad request"))
    res.raise_for_status()
    body = res.json()
    if not isinstance(body, dict):
        raise RuntimeError("Unexpected FRED response")
    return body


def _observations(obs: list[dict[str, Any]]) -> tuple[list[str], list[float]]:
    dates: list[str] = []
    values: list[float] = []
    for o in obs:
        v = o.get("value")
        if v in (None, ".", ""):
            continue
        try:
            values.append(float(v))
        except (TypeError, ValueError):
            continue
        dates.append(str(o["date"]))
    return dates, values


async def _series(http: httpx.AsyncClient, key: str, sid: str, units: str) -> dict[str, Any]:
    meta, obs = await asyncio.gather(
        _get(http, "series", series_id=sid, api_key=key),
        _get(http, "series/observations", series_id=sid, api_key=key, units=units),
    )
    s = (meta.get("seriess") or [{}])[0]
    dates, values = _observations(obs.get("observations") or [])
    notes = (s.get("notes") or "").strip()
    return {
        "id": s.get("id", sid),
        "title": s.get("title", sid),
        "units": s.get("units", "") if units == "lin" else f"{s.get('units', '')} ({units})",
        "frequency": s.get("frequency", ""),
        "seasonal_adjustment": s.get("seasonal_adjustment_short"),
        "last_updated": s.get("last_updated"),
        "notes": notes[:600] or None,
        "dates": dates[-MAX_POINTS:],
        "values": values[-MAX_POINTS:],
    }


# ── Routes ────────────────────────────────────────────────────────────────────

UNITS = {"lin", "chg", "ch1", "pch", "pc1", "pca", "log"}


@router.get("/fred/series/{series_id}", response_model=FredSeriesEnvelope)
async def fred_series(
    series_id: str,
    request: Request,
    cfg: Cfg,
    units: Annotated[str, Query(description="lin, chg, ch1, pch, pc1, pca or log")] = "lin",
) -> FredSeriesEnvelope:
    """Any FRED series with its full history (up to 5,000 points), optionally transformed:
    pc1 = percent change from a year ago, pch = percent change, chg = change."""
    if not SERIES_ID_RE.match(series_id):
        raise HTTPException(422, "Series IDs are letters, digits, dots and underscores")
    if units not in UNITS:
        raise HTTPException(422, f"units must be one of {', '.join(sorted(UNITS))}")
    key, sid = _key(cfg), series_id.upper()
    http, engine = request.app.state.http, request.app.state.engine
    try:
        hit = await cached_json(
            engine, f"fred:full:{sid}:{units}", SERIES_TTL, lambda: _series(http, key, sid, units)
        )
    except UpstreamError as exc:
        if isinstance(exc.__cause__, LookupError):
            raise HTTPException(404, f"FRED has no series '{sid}'") from exc
        raise HTTPException(502, "FRED did not respond; try again shortly") from exc
    data = FredSeries(**hit.payload)
    if not data.values:
        raise HTTPException(404, f"FRED series '{sid}' has no observations")
    return FredSeriesEnvelope(
        data=data,
        meta=Meta(
            source=SOURCE,
            as_of=date.fromisoformat(data.dates[-1]),
            note="Served from a copy up to 6 hours old" if hit.stale else None,
        ),
    )


@router.get("/fred/search", response_model=FredSearchEnvelope)
async def fred_search(
    request: Request,
    cfg: Cfg,
    q: Annotated[str, Query(min_length=2, max_length=80)],
) -> FredSearchEnvelope:
    """Find FRED series by words, most popular first."""
    key = _key(cfg)
    http, engine = request.app.state.http, request.app.state.engine
    text = " ".join(q.split()).lower()

    async def fetch() -> list[dict[str, Any]]:
        body = await _get(
            http,
            "series/search",
            search_text=text,
            api_key=key,
            limit=25,
            order_by="popularity",
            sort_order="desc",
        )
        return [
            {
                "id": s["id"],
                "title": s.get("title", ""),
                "units": s.get("units", ""),
                "frequency": s.get("frequency", ""),
                "observation_end": s.get("observation_end"),
                "popularity": s.get("popularity"),
            }
            for s in body.get("seriess") or []
        ]

    try:
        hit = await cached_json(engine, f"fred:search:{text}", SEARCH_TTL, fetch)
    except UpstreamError as exc:
        raise HTTPException(502, "FRED search did not respond; try again shortly") from exc
    return FredSearchEnvelope(
        data=[FredSearchHit(**h) for h in hit.payload], meta=Meta(source=SOURCE)
    )


async def _headline(
    http: httpx.AsyncClient, engine: Any, key: str, spec: Spec
) -> HeadlineValue | None:
    sid, label, unit, units = spec

    async def fetch() -> dict[str, Any]:
        start = (date.today() - timedelta(days=500)).isoformat()
        body = await _get(
            http,
            "series/observations",
            series_id=sid,
            api_key=key,
            units=units,
            observation_start=start,
        )
        dates, values = _observations(body.get("observations") or [])
        if not values:
            raise RuntimeError(f"No observations for {sid}")
        return {
            "date": dates[-1],
            "value": values[-1],
            "previous": values[-2] if len(values) > 1 else None,
        }

    try:
        hit = await cached_json(engine, f"fred:headline:{sid}:{units}", SERIES_TTL, fetch)
    except UpstreamError:
        return None
    p = hit.payload
    return HeadlineValue(
        series_id=sid,
        units=units,
        label=label,
        unit=unit,
        date=p["date"],
        value=round(float(p["value"]), 3),
        previous=round(float(p["previous"]), 3) if p.get("previous") is not None else None,
    )


@router.get("/calendar/economic", response_model=EconomicCalendarEnvelope)
async def economic_calendar(
    request: Request,
    cfg: Cfg,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
    min_importance: Annotated[int, Query(ge=1, le=3)] = 1,
) -> EconomicCalendarEnvelope:
    """US data releases from FRED's release calendar, with importance and, for the key ones,
    the latest reading of their headline series. Default window: last 7 days to next 21."""
    key = _key(cfg)
    today = date.today()
    start = start or today - timedelta(days=7)
    end = end or today + timedelta(days=21)
    if end < start or (end - start).days > 92:
        raise HTTPException(422, "Use a window of up to 92 days")
    http, engine = request.app.state.http, request.app.state.engine

    async def fetch() -> list[dict[str, Any]]:
        body = await _get(
            http,
            "releases/dates",
            api_key=key,
            realtime_start=start.isoformat(),
            realtime_end=end.isoformat(),
            include_release_dates_with_no_data="true",
            limit=1000,
            order_by="release_date",
            sort_order="asc",
        )
        return [
            {"date": r["date"], "release_id": int(r["release_id"]), "name": r["release_name"]}
            for r in body.get("release_dates") or []
        ]

    try:
        hit = await cached_json(engine, f"fred:calendar:{start}:{end}", CALENDAR_TTL, fetch)
    except UpstreamError as exc:
        raise HTTPException(
            502, "FRED's release calendar did not respond; try again shortly"
        ) from exc

    seen: set[tuple[str, int]] = set()
    rows: list[tuple[dict[str, Any], int, Spec | None]] = []
    for r in hit.payload:
        k = (r["date"], r["release_id"])
        if k in seen:
            continue
        seen.add(k)
        if r["release_id"] in SKIP_RELEASES:
            continue
        importance, spec = classify(r["release_id"])
        if importance >= min_importance:
            rows.append((r, importance, spec))

    specs = {spec for _, _, spec in rows if spec}
    sem = asyncio.Semaphore(3)

    async def one(spec: Spec) -> tuple[Spec, Any]:
        async with sem:
            return spec, await _headline(http, engine, key, spec)

    headlines = dict(await asyncio.gather(*(one(s) for s in specs)))
    data = [
        EconomicRelease(
            date=r["date"],
            release_id=r["release_id"],
            name=r["name"],
            importance=importance,
            headline=headlines.get(spec) if spec else None,
        )
        for r, importance, spec in rows
    ]
    return EconomicCalendarEnvelope(
        data=data,
        meta=Meta(
            source=SOURCE,
            note="US releases. Importance is KUBER's rating; headline figures are the latest "
            "published reading, not a forecast.",
        ),
    )
