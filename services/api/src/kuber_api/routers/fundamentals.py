"""Company fundamentals from SEC EDGAR: profile, financial statements, filings."""

from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from kuber_core.db import securities
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.db import Conn
from kuber_api.edgar import client as edgar
from kuber_api.schemas import (
    FilingOut,
    FilingsEnvelope,
    FilingsOut,
    FinancialsEnvelope,
    FinancialsOut,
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
