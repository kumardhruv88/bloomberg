"""Industry scans and the analyst team, for a company or for any industry in any country.

The team's reading is cached for hours, because it uses scarce free model quota. The price signal
is not: it is recomputed on every request and combined with the cached reading, so a view never
rests on an old price.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from kuber_core.db import countries, securities
from kuber_core.geo import common_name
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from kuber_api.ai.gateway import get_gateway
from kuber_api.ai.tracing import get_trace_store, start_trace
from kuber_api.ask.llm import NOT_CONFIGURED
from kuber_api.ask.tools import InternalApi, ToolError
from kuber_api.cache import UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.routers.advisor import DONE, sse
from kuber_api.routers.ask import RateLimiter
from kuber_api.routers.countries import find_country
from kuber_api.routers.trading import DISCLAIMER, Cfg, Data, TradingEnvelope, _name, _security
from kuber_api.schemas import Meta
from kuber_api.settings import Settings
from kuber_api.trading.analyst import PROMPT_VERSION, Analyst, Emit, Subject, settle_view
from kuber_api.trading.industries import BY_KEY, INDUSTRIES, industry_of, scan
from kuber_api.trading.ledger import Call, record
from kuber_api.trading.service import TradingData, group_of

log = logging.getLogger(__name__)
router = APIRouter(prefix="/trading", tags=["trading"])

COMPANY_TTL = timedelta(hours=8)
INDUSTRY_TTL = timedelta(hours=24)
RANKED = {"USA": "us_stocks", "IND": "india_stocks"}
KINDS: dict[str, Literal["company", "fund", "coin", "currency"]] = {
    "equity": "company",
    "etf": "fund",
    "crypto": "coin",
    "fx": "currency",
}
# Parts of the signal the lead analyst reads; chart data would only waste its quota.
SIGNAL_KEYS = (
    "score", "view", "cautions", "ranked_against", "group_label", "price", "last_close_date",
    "raw", "rsi14", "volatility", "max_drawdown_1y", "sma50", "sma200",
)  # fmt: skip


@router.get("/industries", response_model=TradingEnvelope)
async def industries(
    conn: Conn, data: Data, cfg: Cfg, country: Annotated[str, Query(min_length=2, max_length=3)]
) -> TradingEnvelope:
    """Every industry for one country. Where KUBER holds company prices they are ranked too."""
    row = await find_country(conn, country)
    group = RANKED.get(row.iso3)
    ranked: list[dict[str, Any]] = []
    as_of = None
    if group:
        body = (await data.ranking(group)).payload
        ranked, as_of = scan(body["items"]), body["as_of"]
    covered = {r["key"] for r in ranked}
    fund = (
        await conn.execute(
            select(securities)
            .where(
                securities.c.asset_class == "etf",
                securities.c.market == "US",
                securities.c.country == row.iso2,
            )
            .order_by(securities.c.ticker)
        )
    ).first()
    note = "Where no companies are listed here, the analyst team studies the industry from "
    note += "economic data and cited web pages"
    if group == "india_stocks":
        note = f"Prices are at least {cfg.india_price_lag_days} days old. {note}"
    return TradingEnvelope(
        data={
            "country": row.iso3,
            "country_name": common_name(row.iso3, row.name),
            "fund": {"symbol": _name(fund), "name": fund.name} if fund else None,
            "ranked": ranked,
            "others": [
                {"key": i.key, "label": i.label, "drivers": i.drivers}
                for i in INDUSTRIES
                if i.key not in covered
            ],
        },
        meta=Meta(
            source="KUBER price store" if group else "KUBER",
            as_of=date.fromisoformat(as_of) if as_of else None,
            note=note,
        ),
    )


# ── The analyst team ─────────────────────────────────────────────────────────


@dataclass
class Job:
    """One analysis: what to study, its price signal if it has one, and its listed peers."""

    subject: Subject
    key: str
    ttl: timedelta
    signal: dict[str, Any] | None
    peers: list[dict[str, Any]]
    listed: list[dict[str, Any]] = field(default_factory=list)


class Thin(Exception):
    """Most desks failed: usable once, but not worth keeping for hours."""

    def __init__(self, dossier: dict[str, Any]) -> None:
        super().__init__("too few desks reported")
        self.dossier = dossier


async def _company_job(conn: Conn, api: InternalApi, data: TradingData, symbol: str) -> Job:
    sec = await _security(conn, symbol)
    kind = KINDS.get(sec.asset_class)
    if kind is None:
        raise HTTPException(404, f"The analysts do not cover {_name(sec)}")
    name = _name(sec)
    try:
        signal = (await api.get("/trading/signal", symbol=name))["data"]
    except ToolError:
        signal = None  # Too new to rank, but the business can still be studied.
    home = {"US": "US", "IN": "IN"}.get(sec.market or "") if kind == "company" else sec.country
    place = None
    if home:
        place = (await conn.execute(select(countries).where(countries.c.iso2 == home))).first()
    industry = industry_of(name, sec.sector) if kind == "company" else None
    peers: list[dict[str, Any]] = []
    group = group_of(sec.asset_class, sec.market)
    listed: list[dict[str, Any]] = []
    if kind == "company" and group:
        items = (await data.ranking(group)).payload["items"]
        listed = [
            {"symbol": i["symbol"], "name": i["name"], "return_1y": i["raw"]["trend_return"]}
            for i in items
            if i["symbol"] != name
        ]
        for row in scan(items, top=12) if industry else []:
            if industry and row["key"] == industry.key:
                peers = [
                    {k: c[k] for k in ("symbol", "name", "return_1y")} for c in row["companies"]
                ]
    subject = Subject(
        symbol=name,
        name=sec.name,
        country=place.iso3 if place else "",
        country_name=common_name(place.iso3, place.name) if place else "",
        industry=sec.sector or (industry.label if industry else None),
        is_us=sec.market == "US" and kind == "company",
        kind=kind,
        drivers=industry.drivers if industry else "",
    )
    key = f"trading:analysis:{PROMPT_VERSION}:{sec.security_id}"
    return Job(subject, key, COMPANY_TTL, signal, peers, listed)


async def _industry_job(conn: Conn, data: TradingData, country: str, key: str) -> Job:
    industry = BY_KEY.get(key)
    if industry is None:
        raise HTTPException(404, f"No industry '{key}'. Choose from {', '.join(BY_KEY)}")
    place = await find_country(conn, country)
    peers: list[dict[str, Any]] = []
    if group := RANKED.get(place.iso3):
        for row in scan((await data.ranking(group)).payload["items"], top=12):
            if row["key"] == key:
                peers = [
                    {k: c[k] for k in ("symbol", "name", "return_1y")} for c in row["companies"]
                ]
    where = common_name(place.iso3, place.name)
    subject = Subject(
        "", f"{industry.label} in {where}", place.iso3, where, industry.label, False, "industry",
        industry.drivers,
    )  # fmt: skip
    return Job(
        subject, f"trading:industry:{PROMPT_VERSION}:{place.iso3}:{key}", INDUSTRY_TTL, None, peers
    )


async def _job(
    conn: Conn,
    api: InternalApi,
    data: TradingData,
    symbol: str | None,
    country: str | None,
    industry: str | None,
) -> Job:
    if symbol:
        return await _company_job(conn, api, data, symbol)
    if country and industry:
        return await _industry_job(conn, data, country, industry)
    raise HTTPException(422, "Give a symbol, or a country and an industry")


async def _results_due(api: InternalApi, job: Job) -> date | None:
    if not job.subject.is_us or not job.signal:
        return None
    try:
        body = await api.get(f"/securities/{job.signal['security_id']}/earnings")
        return date.fromisoformat(body["data"]["next"]["date"])
    except (ToolError, KeyError, TypeError, ValueError):
        return None


def _combine(
    job: Job, dossier: dict[str, Any], studied_at: datetime, due: date | None, today: date
) -> dict[str, Any]:
    """The cached reading plus today's price signal."""
    signal = job.signal or {}
    out: dict[str, Any] = {
        "symbol": job.subject.symbol or None,
        "name": job.subject.name,
        "country": job.subject.country or None,
        "country_name": job.subject.country_name or None,
        "industry": job.subject.industry,
        "kind": job.subject.kind,
        **dossier,
        "studied_at": studied_at.isoformat(),
        "view": None,
        "price_view": None,
        "view_reason": None,
        "timing": None,
        "disclaimer": DISCLAIMER,
    }
    if signal.get("view"):
        out["price_view"] = signal["view"]
        out["view"], out["view_reason"] = settle_view(signal["view"], dossier["research_score"])
        timing = {k: list(v) for k, v in signal["timing"].items()}
        if due:
            timing["enter"].append(
                {
                    "text": f"No results due within a week (next: {due.isoformat()})",
                    "met": not 0 <= (due - today).days <= 7,
                    "level": None,
                }
            )
        out["timing"] = timing
        out["results_due"] = due.isoformat() if due else None
    elif job.subject.country == "IND" and job.subject.kind == "company":
        # Rating a named Indian share is regulated work (docs/26), and so is scoring it here.
        out["research_score"] = None
        out["desks"] = [{**d, "stance": None} for d in dossier["desks"]]
    return out


async def run_job(
    request: Request, cfg: Settings, api: InternalApi, job: Job, emit: Emit
) -> dict[str, Any]:
    today = datetime.now(UTC).date()
    gateway = get_gateway(request.app, cfg)

    async def fetch() -> dict[str, Any]:
        analyst = Analyst(
            gateway,
            api,
            fast_models=cfg.advisor_models,
            lead_models=cfg.advisor_lead_models,
            today=today,
        )
        seen = {k: job.signal[k] for k in SIGNAL_KEYS if k in job.signal} if job.signal else None
        dossier = await analyst.run(job.subject, seen, job.peers, emit, job.listed)
        if len(dossier["desks"]) < 3:
            raise Thin(dossier)
        return dossier

    due = _results_due(api, job)
    try:
        hit = await cached_json(request.app.state.engine, job.key, job.ttl, fetch)
        dossier, at = hit.payload, hit.fetched_at
    except UpstreamError as exc:
        if not isinstance(exc.__cause__, Thin):
            due.close()
            raise
        dossier, at = exc.__cause__.dossier, datetime.now(UTC)
    out = _combine(job, dossier, at, await due, today)
    if job.signal and out["view"] and out["research_score"] is not None:
        call = Call(
            "analysts",
            date.fromisoformat(job.signal["last_close_date"]),
            job.signal["security_id"],
            job.signal["group"],
            out["view"],
            out["research_score"],
        )
        try:
            await record(request.app.state.engine, [call])
        except SQLAlchemyError:
            log.exception("Could not record the view on %s", job.subject.symbol)
    return out


@asynccontextmanager
async def _internal(request: Request) -> AsyncIterator[InternalApi]:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=request.app),
        base_url="http://kuber.internal",
        timeout=100.0,
    ) as client:
        yield InternalApi(client)


def _guard(request: Request, cfg: Settings) -> None:
    limiter = getattr(request.app.state, "analysis_limiter", None)
    if limiter is None:
        limiter = request.app.state.analysis_limiter = RateLimiter(cfg.analyses_per_minute)
    if not limiter.allow(request.client.host if request.client else "unknown"):
        raise HTTPException(429, "Too many analyses in a minute. Wait a moment.")
    if not get_gateway(request.app, cfg).models:
        raise HTTPException(503, NOT_CONFIGURED)


async def _quiet(_event: str, _data: dict[str, Any]) -> None:
    return None


BUSY = "The analysts could not finish: the free AI models are busy. Try again in a minute."

Symbol = Annotated[str | None, Query(min_length=1, max_length=24)]
Country = Annotated[str | None, Query(min_length=2, max_length=3)]
IndustryKey = Annotated[str | None, Query(max_length=20)]


@router.get("/analysis", response_model=TradingEnvelope)
async def analysis(
    request: Request,
    conn: Conn,
    data: Data,
    cfg: Cfg,
    symbol: Symbol = None,
    country: Country = None,
    industry: IndustryKey = None,
) -> TradingEnvelope:
    """The full analysis in one reply. Up to a minute when it is not cached; agents use this."""
    _guard(request, cfg)
    async with _internal(request) as api:
        job = await _job(conn, api, data, symbol, country, industry)
        try:
            out = await run_job(request, cfg, api, job, _quiet)
        except UpstreamError as exc:
            log.warning("Analysis failed: %s", exc)
            raise HTTPException(503, BUSY) from exc
    return TradingEnvelope(data=out, meta=Meta(source="KUBER analyst team", note=DISCLAIMER))


@router.get("/analysis/stream")
async def analysis_stream(
    request: Request,
    conn: Conn,
    data: Data,
    cfg: Cfg,
    symbol: Symbol = None,
    country: Country = None,
    industry: IndustryKey = None,
) -> StreamingResponse:
    """The same analysis as server-sent events: progress, then result or error, then done."""
    _guard(request, cfg)
    async with _internal(request) as api:
        job = await _job(conn, api, data, symbol, country, industry)
    queue: asyncio.Queue[Any] = asyncio.Queue()

    async def emit(event: str, payload: dict[str, Any]) -> None:
        await queue.put(sse(event, payload))

    async def work() -> None:
        with start_trace(
            get_trace_store(request.app), "analyst", job.subject.name, tags=["trading"]
        ) as trace:
            try:
                async with _internal(request) as api:
                    out = await run_job(request, cfg, api, job, emit)
                trace.output = out["headline"]
                await emit("result", out)
            except UpstreamError as exc:
                log.warning("Analysis failed: %s", exc)
                trace.status = "error"
                await emit("error", {"message": BUSY})
            except Exception:
                log.exception("Analysis failed")
                trace.status = "error"
                await emit("error", {"message": "The analysis hit an unexpected error. Try again."})
        await emit("done", {})
        await queue.put(DONE)

    return StreamingResponse(
        _drain(queue, work),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


async def _drain(
    queue: asyncio.Queue[Any], work: Callable[[], Awaitable[None]]
) -> AsyncIterator[str]:
    task = asyncio.ensure_future(work())
    try:
        while (item := await queue.get()) is not DONE:
            yield item
    finally:
        # The reader left: stop spending model quota.
        if not task.done():
            task.cancel()
