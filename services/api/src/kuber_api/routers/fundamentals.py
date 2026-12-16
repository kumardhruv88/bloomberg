"""Company fundamentals from SEC EDGAR: profile, financial statements, filings."""

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from kuber_core.db import bars_1d, securities
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.edgar import client as edgar
from kuber_api.edgar.dividends import growth_rate, streaks, trailing
from kuber_api.edgar.management import OWNERSHIP_FORMS, build_roster, parse_ownership, xml_url
from kuber_api.schemas import (
    DividendQuarter,
    DividendsEnvelope,
    DividendsOut,
    DividendYear,
    FilingOut,
    FilingsEnvelope,
    FilingsOut,
    FinancialsEnvelope,
    FinancialsOut,
    InsiderPerson,
    ManagementEnvelope,
    ManagementOut,
    Meta,
    ProfileEnvelope,
    ProfileOut,
    StatementLine,
)

router = APIRouter(prefix="/securities/{security_id}", tags=["fundamentals"])

SOURCE = "SEC EDGAR"
COVERAGE = (
    "Fundamentals currently cover SEC-registered companies (US listings and foreign filers). "
    "Indian company financials are on the roadmap."
)


async def _cik(conn: Conn, security_id: str) -> int:
    row = (
        await conn.execute(
            select(securities.c.cik, securities.c.ticker).where(
                securities.c.security_id == security_id
            )
        )
    ).first()
    if row is None:
        raise HTTPException(404, f"Security '{security_id}' not found")
    if row.cik is None:
        raise HTTPException(404, f"No SEC filer for {row.ticker}. {COVERAGE}")
    return int(row.cik)


def _deps(request: Request) -> tuple[AsyncEngine, httpx.AsyncClient]:
    return request.app.state.engine, request.app.state.http


async def _load(kind: str, request: Request, cik: int) -> tuple[dict[str, Any], Any]:
    engine, http = _deps(request)
    fetch = edgar.submissions if kind == "submissions" else edgar.company_facts
    try:
        return await fetch(engine, http, cik)
    except edgar.NotFiled as exc:
        what = "filing history" if kind == "submissions" else "XBRL financial statements"
        raise HTTPException(404, f"SEC has no {what} for CIK {cik}") from exc
    except edgar.EdgarError as exc:
        raise HTTPException(502, str(exc)) from exc


@router.get("/profile", response_model=ProfileEnvelope)
async def profile(conn: Conn, request: Request, security_id: str) -> ProfileEnvelope:
    cik = await _cik(conn, security_id)
    sub, fetched = await _load("submissions", request, cik)
    extra: dict[str, Any] = {}
    try:
        facts, _ = await _load("facts", request, cik)
        extra = {
            k: facts.get(k)
            for k in ("shares_outstanding", "shares_as_of", "public_float", "public_float_as_of")
        }
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
    return ProfileEnvelope(
        data=ProfileOut(security_id=security_id, **sub["profile"], **extra),
        meta=Meta(source=SOURCE, as_of=fetched),
    )


@router.get("/financials", response_model=FinancialsEnvelope)
async def financials(
    conn: Conn,
    request: Request,
    security_id: str,
    period: Literal["annual", "quarterly"] = "annual",
    limit: Annotated[int, Query(ge=1, le=40)] = 10,
) -> FinancialsEnvelope:
    cik = await _cik(conn, security_id)
    facts, fetched = await _load("facts", request, cik)
    data = facts[period]
    n = min(limit, len(data["columns"]))
    statements = {
        name: [
            StatementLine(**{**line, "values": line["values"][:n]})
            for line in lines
            if any(v is not None for v in line["values"][:n])
        ]
        for name, lines in data["statements"].items()
    }
    note = (
        "As reported in 10-K/10-Q XBRL; Q4 derived as FY minus Q1-Q3"
        if period == "quarterly"
        else "As reported in annual XBRL filings"
    )
    return FinancialsEnvelope(
        data=FinancialsOut(
            security_id=security_id,
            period=period,
            currency=data["currency"],
            columns=data["columns"][:n],
            statements=statements,
        ),
        meta=Meta(source=SOURCE, as_of=fetched, note=note),
    )


@router.get("/filings", response_model=FilingsEnvelope)
async def filings(
    conn: Conn,
    request: Request,
    security_id: str,
    group: Annotated[
        str | None,
        Query(description="periodic | current | ownership | proxy | registration | other"),
    ] = None,
    form: Annotated[str | None, Query(description="Exact form type, e.g. 10-K")] = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
) -> FilingsEnvelope:
    cik = await _cik(conn, security_id)
    sub, fetched = await _load("submissions", request, cik)
    all_filings: list[dict[str, Any]] = sub["filings"]
    groups: dict[str, int] = {}
    for f in all_filings:
        groups[f["group"]] = groups.get(f["group"], 0) + 1
    selected = [
        f
        for f in all_filings
        if (group is None or f["group"] == group)
        and (form is None or f["form"].upper() == form.upper())
    ]
    return FilingsEnvelope(
        data=FilingsOut(
            security_id=security_id,
            total=len(selected),
            groups=groups,
            filings=[FilingOut(**f) for f in selected[:limit]],
        ),
        meta=Meta(source=SOURCE, as_of=fetched, note="Most recent ~1,000 filings"),
    )


@router.get("/dividends", response_model=DividendsEnvelope)
async def dividends(conn: Conn, request: Request, security_id: str) -> DividendsEnvelope:
    """Dividends per share by fiscal year and quarter, with yield, payout, growth and streaks."""
    cik = await _cik(conn, security_id)
    facts, fetched = await _load("facts", request, cik)
    hist = facts.get("dividends") or {"currency": "USD", "annual": [], "quarterly": []}
    sec = (
        await conn.execute(
            select(securities.c.currency).where(securities.c.security_id == security_id)
        )
    ).first()
    last = (
        await conn.execute(
            select(bars_1d.c.date, bars_1d.c.close)
            .where(bars_1d.c.security_id == security_id)
            .order_by(bars_1d.c.date.desc())
            .limit(1)
        )
    ).first()

    annual = hist["annual"]
    ttm, basis = trailing(hist, datetime.now(UTC).date())
    # Yield only when the dividend and the share price are in the same currency (foreign filers
    # often report in their home currency while the US listing trades in dollars).
    same_ccy = sec is not None and sec.currency == hist["currency"]
    price = float(last.close) if last is not None else None
    latest_eps = annual[0]["eps"] if annual else None
    rises, held = streaks(annual)
    return DividendsEnvelope(
        data=DividendsOut(
            security_id=security_id,
            currency=hist["currency"],
            pays=ttm is not None and ttm > 0,
            trailing_dps=ttm,
            trailing_basis=basis,
            price=price,
            price_date=last.date if last is not None else None,
            yield_=ttm / price if ttm and price and same_ccy else None,
            payout=annual[0]["dps"] / latest_eps
            if annual and latest_eps and latest_eps > 0
            else None,
            growth_1y=growth_rate(annual, 1),
            growth_5y=growth_rate(annual, 5),
            growth_10y=growth_rate(annual, 10),
            years_of_increases=rises,
            years_without_cut=held,
            annual=[
                DividendYear(**y, payout=y["dps"] / y["eps"] if y["eps"] and y["eps"] > 0 else None)
                for y in annual
            ],
            quarterly=[DividendQuarter(**q) for q in hist["quarterly"]],
        ),
        meta=Meta(
            source=SOURCE,
            as_of=fetched,
            note="Declared per share as tagged in 10-K/10-Q XBRL, by fiscal period",
        ),
    )


MGMT_FILINGS = 50  # most recent Forms 3/4/5 read per company
MGMT_YEARS = 3
MGMT_CONCURRENCY = 4  # SEC fair access: stay far below 10 requests a second
FILING_TTL = timedelta(days=90)  # a filed form never changes
ROSTER_TTL = timedelta(hours=24)


@router.get("/management", response_model=ManagementEnvelope)
async def management(conn: Conn, request: Request, security_id: str) -> ManagementEnvelope:
    """Officers, directors and 10% owners from recent SEC Forms 3, 4 and 5."""
    cik = await _cik(conn, security_id)
    sub, _ = await _load("submissions", request, cik)
    engine, http = _deps(request)
    today = datetime.now(UTC).date()
    since = today.replace(year=today.year - MGMT_YEARS).isoformat()
    recent = [
        f
        for f in sub["filings"]
        if f["form"] in OWNERSHIP_FORMS and (f["filing_date"] or "") >= since
    ][:MGMT_FILINGS]
    proxy = next((f["url"] for f in sub["filings"] if f["form"] == "DEF 14A"), None)
    sem = asyncio.Semaphore(MGMT_CONCURRENCY)

    async def read(filing: dict[str, Any]) -> tuple[str, dict[str, Any]] | None:
        async def fetch() -> dict[str, Any]:
            res = await http.get(xml_url(filing["url"]))
            if res.status_code != 200:
                raise RuntimeError(f"SEC EDGAR returned HTTP {res.status_code}")
            return parse_ownership(res.text) or {"period": None, "owners": []}

        async with sem:
            try:
                hit = await cached_json(engine, f"sec:own:{filing['accession']}", FILING_TTL, fetch)
            except UpstreamError:
                return None
        return filing["filing_date"] or "", hit.payload

    async def build() -> dict[str, Any]:
        parsed = [p for p in await asyncio.gather(*(read(f) for f in recent)) if p is not None]
        if recent and not parsed:
            raise RuntimeError("SEC EDGAR did not return any ownership filings")
        return {"people": build_roster(parsed, today), "read": len(parsed)}

    try:
        hit = await cached_json(engine, f"sec:mgmt:v2:{cik}:{len(recent)}", ROSTER_TTL, build)
    except UpstreamError as exc:
        raise HTTPException(502, "SEC EDGAR is unavailable; try again shortly") from exc

    people = [InsiderPerson.model_validate(p) for p in hit.payload["people"]]
    return ManagementEnvelope(
        data=ManagementOut(
            security_id=security_id,
            officers=[p for p in people if p.officer],
            directors=[p for p in people if p.director and not p.officer],
            owners=[p for p in people if p.ten_percent and not (p.officer or p.director)],
            filings_read=hit.payload["read"],
            proxy_url=proxy,
        ),
        meta=Meta(
            source=SOURCE,
            as_of=hit.fetched_at,
            note="Insiders who filed Forms 3, 4 or 5 in the last two years",
        ),
    )
