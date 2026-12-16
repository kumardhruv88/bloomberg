"""Trade partners and products from the UN Comtrade public preview API (keyless).

Two requests per year: partners (`cmdCode=TOTAL`, all partners) and HS chapters
(`cmdCode=AG2`, partner World), each for both flows (`flowCode=X,M`). The preview leaves
names null, so partners and chapters are named from kuber_core.comtrade. Shares and HHI
are fractions (0.25 = 25%); values are USD.
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from collections.abc import Iterable
from datetime import date, timedelta
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from kuber_core.comtrade import CHINA, EU27, HS_CHAPTERS, USA, partner, reporter_code
from kuber_core.db import countries
from kuber_core.geo import common_name
from sqlalchemy import select

from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.routers.countries import find_country
from kuber_api.routers.world import Pacer
from kuber_api.schemas import CountryTrade, CountryTradeEnvelope, Meta, TradeFlow

log = logging.getLogger(__name__)
router = APIRouter(tags=["trade"])

COMTRADE = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"
SOURCE = "UN Comtrade (public preview API)"
TTL = timedelta(days=30)
TOP_N = 15
YEARS_BACK = 5  # latest year with data: try last year, then up to 5 years earlier
PACE_SEC = 2.5  # the preview answers 429 at ~1 request/second
RETRIES = 3

pacer = Pacer(PACE_SEC)  # shared by all requests; tests swap it for Pacer(0)


class ComtradeError(RuntimeError):
    pass


async def _comtrade(http: httpx.AsyncClient, params: dict[str, str]) -> list[dict[str, Any]]:
    for attempt in range(RETRIES + 1):
        await pacer.wait()
        try:
            res = await http.get(COMTRADE, params=params)
        except httpx.TransportError as exc:
            if attempt == RETRIES:
                raise ComtradeError(f"Comtrade unreachable: {type(exc).__name__}") from None
            continue
        if res.status_code == 429 and attempt < RETRIES:
            await asyncio.sleep(5 * 2**attempt)
            continue
        if res.status_code != 200:
            raise ComtradeError(f"Comtrade HTTP {res.status_code}")
        body = res.json()
        if body.get("error"):
            raise ComtradeError(f"Comtrade: {body['error']}")
        rows: list[dict[str, Any]] = body.get("data") or []
        return rows
    raise ComtradeError("Comtrade rate limit")


def _plain(rows: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop breakdown rows (second partner, transport mode, customs regime) to avoid
    double counting; the preview's defaults are already the totals."""
    return [
        r
        for r in rows
        if (r.get("partner2Code") or 0) == 0
        and (r.get("motCode") or 0) == 0
        and (r.get("customsCode") or "C00") == "C00"
        and isinstance(r.get("primaryValue"), int | float)
    ]


def _hhi(shares: Iterable[float]) -> float | None:
    s = list(shares)
    return round(sum(x * x for x in s), 4) if s else None


def build_flow(
    partner_rows: list[dict[str, Any]],
    product_rows: list[dict[str, Any]],
    reporter_iso3: str | None = None,
) -> dict[str, Any] | None:
    """One flow (exports or imports) from its partner rows and HS-chapter rows."""
    world = [r["primaryValue"] for r in partner_rows if r.get("partnerCode") == 0]
    # Merge partner codes that map to one country (e.g. 840/842 USA, 250/251 France).
    by_partner: dict[Any, dict[str, Any]] = {}
    for r in partner_rows:
        code = r.get("partnerCode")
        if not isinstance(code, int) or code == 0:
            continue
        iso3, name = partner(code)
        k = iso3 or code
        p = by_partner.setdefault(
            k,
            {
                "code": code,
                "iso3": iso3,
                "name": common_name(iso3, name) if iso3 else name,
                "value": 0.0,
            },
        )
        p["value"] += float(r["primaryValue"])
    total = float(world[0]) if world else sum(p["value"] for p in by_partner.values())
    if total <= 0:
        return None
    products: dict[str, float] = defaultdict(float)
    for r in product_rows:
        cmd = str(r.get("cmdCode") or "")
        if len(cmd) == 2 and r.get("partnerCode", 0) == 0:
            products[cmd] += float(r["primaryValue"])
    partners = sorted(by_partner.values(), key=lambda p: -p["value"])
    for p in partners:
        p["share"] = round(p["value"] / total, 5)
    chapters: list[dict[str, Any]] = [
        {
            "code": c,
            "name": HS_CHAPTERS.get(c, f"HS {c}"),
            "value": v,
            "share": round(v / total, 5),
        }
        for c, v in sorted(products.items(), key=lambda kv: -kv[1])
        if v > 0
    ]

    def share(match: Any, self_match: bool = False) -> float | None:
        if not partners or self_match:
            return None  # no partners, or the reporter itself (e.g. the US's share of the US)
        matched: float = sum(float(p["value"]) for p in partners if match(p["iso3"]))
        return round(matched / total, 5)

    return {
        "total": total,
        "partners": partners[:TOP_N],
        "products": chapters[:TOP_N],
        "partner_hhi": _hhi(p["value"] / total for p in partners),
        "product_hhi": _hhi(c["value"] / total for c in chapters),
        "share_china": share(lambda iso3: iso3 == CHINA, reporter_iso3 == CHINA),
        "share_us": share(lambda iso3: iso3 == USA, reporter_iso3 == USA),
        "share_eu27": share(lambda iso3: iso3 in EU27),  # a member's own trade is not a partner
    }


def build_trade(
    partner_rows: list[dict[str, Any]],
    product_rows: list[dict[str, Any]],
    reporter_iso3: str | None = None,
) -> dict[str, Any]:
    partner_rows, product_rows = _plain(partner_rows), _plain(product_rows)
    flows: dict[str, dict[str, Any] | None] = {}
    for flow, name in (("X", "exports"), ("M", "imports")):
        flows[name] = build_flow(
            [r for r in partner_rows if r.get("flowCode") == flow],
            [r for r in product_rows if r.get("flowCode") == flow],
            reporter_iso3,
        )
    x, m = flows["exports"], flows["imports"]
    return {**flows, "balance": x["total"] - m["total"] if x and m else None}


async def fetch_trade(
    http: httpx.AsyncClient, reporter: int, year: int | None, iso3: str | None = None
) -> dict[str, Any]:
    """Latest year with partner data (or the given year), parsed; raises if none."""
    base = {"reporterCode": str(reporter), "flowCode": "X,M"}
    years = [year] if year else [date.today().year - 1 - i for i in range(YEARS_BACK + 1)]
    for y in years:
        partners = await _comtrade(http, {**base, "period": str(y), "cmdCode": "TOTAL"})
        if not _plain(partners):
            continue
        products = await _comtrade(
            http, {**base, "period": str(y), "cmdCode": "AG2", "partnerCode": "0"}
        )
        return {"year": y, **build_trade(partners, products, iso3)}
    raise LookupError(f"no Comtrade data for reporter {reporter} in {years[-1]}-{years[0]}")


async def _name_partners(conn: Conn, payload: dict[str, Any]) -> None:
    """Use KUBER's country names for partners we know (Comtrade's are terse, e.g. "USA")."""
    flows = [f for f in (payload.get("exports"), payload.get("imports")) if f]
    wanted = {p["iso3"] for f in flows for p in f["partners"] if p.get("iso3")}
    if not wanted:
        return
    rows = (
        await conn.execute(
            select(countries.c.iso3, countries.c.name).where(countries.c.iso3.in_(wanted))
        )
    ).all()
    names = {r.iso3: common_name(r.iso3, r.name) for r in rows}
    for f in flows:
        for p in f["partners"]:
            if p.get("iso3") in names:
                p["name"] = names[p["iso3"]]


@router.get("/countries/{code}/trade", response_model=CountryTradeEnvelope)
async def country_trade(
    conn: Conn,
    request: Request,
    code: str,
    year: Annotated[int | None, Query(ge=1990, le=2100)] = None,
) -> CountryTradeEnvelope:
    """Exports and imports: totals, top 15 partners and HS chapters, HHI and China/US/EU-27
    dependence. Latest year with data unless `year` is given. Cached 30 days."""
    row = await find_country(conn, code)
    reporter = reporter_code(row.iso3)
    if reporter is None:
        raise HTTPException(404, f"{row.iso3} does not report to UN Comtrade")
    http = request.app.state.http

    async def fetch() -> dict[str, Any]:
        try:
            return await fetch_trade(http, reporter, year, row.iso3)
        except LookupError as exc:
            log.info("trade %s: %s", row.iso3, exc)
            # Cache the miss too, so a non-reporting country does not re-query for 30 days.
            return {"year": None}

    try:
        hit = await cached_json(
            request.app.state.engine,
            f"comtrade:trade:{row.iso3}:{year or 'latest'}",
            TTL,
            fetch,
        )
    except UpstreamError as exc:
        log.warning("trade %s: %s", row.iso3, exc)
        raise HTTPException(502, "UN Comtrade unavailable") from exc
    p = hit.payload
    if p.get("year") is None:
        span = f"in {year}" if year else "in the last few years"
        raise HTTPException(404, f"No UN Comtrade data for {row.iso3} {span}")
    await _name_partners(conn, p)
    note = "Values in USD; shares and HHI are fractions; partners and HS chapters top 15"
    if hit.stale:
        note += " · Comtrade unavailable, showing last good copy"
    return CountryTradeEnvelope(
        data=CountryTrade(
            iso3=row.iso3,
            name=common_name(row.iso3, row.name),
            year=p["year"],
            reporter_code=reporter,
            exports=TradeFlow.model_validate(p["exports"]) if p.get("exports") else None,
            imports=TradeFlow.model_validate(p["imports"]) if p.get("imports") else None,
            balance=p.get("balance"),
        ),
        meta=Meta(source=SOURCE, as_of=hit.fetched_at, note=note),
    )
