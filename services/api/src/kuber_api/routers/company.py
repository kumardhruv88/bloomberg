"""Company data from Finnhub: news, earnings, insiders, peers, analyst trends and key metrics.

Finnhub's free tier allows ~60 calls a minute and covers US listings, so every upstream response
is cached in api_cache (the last good copy is served if Finnhub errors or rate-limits) and calls
are throttled to a few at a time. Percentages are returned as fractions (0.05 = 5%).
"""

from __future__ import annotations

import asyncio
import re
from collections import defaultdict
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from kuber_core.db import bars_1d, securities
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.cache import Cached, UpstreamError, cached_json
from kuber_api.db import Conn
from kuber_api.routers.news import parse_finnhub
from kuber_api.schemas import Article, ArticlesEnvelope, Meta
from kuber_api.schemas_company import (
    AnalystsEnvelope,
    AnalystsOut,
    CalendarEnvelope,
    CalendarOut,
    CalendarRow,
    EarningsEnvelope,
    EarningsEvent,
    EarningsOut,
    EarningsQuarter,
    EpsPoint,
    InsidersEnvelope,
    InsidersOut,
    InsiderTxn,
    IpoEnvelope,
    IpoOut,
    IpoRow,
    MetricGroup,
    MetricItem,
    MetricsEnvelope,
    MetricsOut,
    PeerRow,
    PeersEnvelope,
    PeersOut,
    RecommendationTrend,
)
from kuber_api.settings import Settings, get_settings

router = APIRouter(tags=["company"])

FINNHUB = "https://finnhub.io/api/v1"
SOURCE = "Finnhub"
COVERAGE = "Company data (Finnhub free tier) covers US-listed stocks and ETFs"
MAX_CONCURRENT = 4
TICKER_RE = re.compile(r"^[A-Z0-9][A-Z0-9.\-]{0,9}$")

TTL_NEWS = timedelta(minutes=15)
TTL_QUOTE = timedelta(minutes=10)
TTL_EARNINGS = timedelta(hours=6)
TTL_CALENDAR = timedelta(hours=1)
TTL_INSIDERS = timedelta(hours=6)
TTL_DAILY = timedelta(hours=12)
TTL_PEERS = timedelta(hours=24)

Cfg = Annotated[Settings, Depends(get_settings)]


# ── Plumbing ──────────────────────────────────────────────────────────────────


@dataclass
class Ctx:
    engine: AsyncEngine
    http: httpx.AsyncClient
    token: str
    sem: asyncio.Semaphore

    async def get(self, path: str, params: dict[str, str]) -> Any:
        res = await self.http.get(f"{FINNHUB}{path}", params={**params, "token": self.token})
        if res.status_code == 429:
            raise RuntimeError("Finnhub rate limit reached")
        if res.status_code != 200:
            raise RuntimeError(f"Finnhub HTTP {res.status_code}")
        return res.json()

    async def cached(self, key: str, ttl: timedelta, fetch: Callable[[], Awaitable[Any]]) -> Cached:
        async with self.sem:
            return await cached_json(self.engine, key, ttl, fetch)

    async def try_cached(
        self, key: str, ttl: timedelta, fetch: Callable[[], Awaitable[Any]]
    ) -> Cached | None:
        try:
            return await self.cached(key, ttl, fetch)
        except UpstreamError:
            return None


def get_ctx(request: Request, cfg: Cfg) -> Ctx:
    if not cfg.finnhub_api_key:
        raise HTTPException(503, "Company data is not configured: set FINNHUB_API_KEY in .env")
    state = request.app.state
    sem = getattr(state, "finnhub_sem", None)
    if sem is None:
        sem = state.finnhub_sem = asyncio.Semaphore(MAX_CONCURRENT)
    return Ctx(state.engine, state.http, cfg.finnhub_api_key, sem)


Fh = Annotated[Ctx, Depends(get_ctx)]


async def _symbol(conn: Conn, security_id: str) -> str:
    """Finnhub symbol for a security, or 404 when the security is unknown or not covered."""
    row = (
        await conn.execute(
            select(securities.c.ticker, securities.c.market, securities.c.asset_class).where(
                securities.c.security_id == security_id
            )
        )
    ).first()
    if row is None:
        raise HTTPException(404, f"Security '{security_id}' not found")
    if row.market != "US" or row.asset_class not in ("equity", "etf"):
        shown = f"{row.ticker} {row.market}" if row.market else row.ticker
        raise HTTPException(404, f"{shown} is not covered. {COVERAGE}.")
    return str(row.ticker)


def _meta(hits: Iterable[Cached | None], note: str) -> Meta:
    got = [h for h in hits if h is not None]
    if any(h.stale for h in got):
        note += " · Finnhub unavailable, showing last good copy"
    as_of = min((h.fetched_at for h in got), default=None)
    return Meta(source=SOURCE, as_of=as_of, note=note)


def _today() -> date:
    return datetime.now(UTC).date()


def _num(v: Any) -> float | None:
    if isinstance(v, bool) or not isinstance(v, int | float):
        return None
    return float(v)


def _pct(v: Any) -> float | None:
    """Finnhub percent (12.5) → fraction (0.125)."""
    n = _num(v)
    return None if n is None else n / 100


def _date(v: Any) -> date | None:
    if not isinstance(v, str) or not v:
        return None
    try:
        return date.fromisoformat(v[:10])
    except ValueError:
        return None


def _surprise(actual: float | None, estimate: float | None) -> float | None:
    if actual is None or estimate is None or estimate == 0:
        return None
    return (actual - estimate) / abs(estimate)


def _upstream(what: str) -> HTTPException:
    return HTTPException(502, f"{what} unavailable from Finnhub; try again shortly")


# Shared per-symbol fetchers (metrics feed /metrics, /peers and the EPS trend in /earnings).


async def _metric(ctx: Ctx, sym: str) -> Cached | None:
    async def fetch() -> dict[str, Any]:
        body = await ctx.get("/stock/metric", {"symbol": sym, "metric": "all"})
        metric = body.get("metric") if isinstance(body, dict) else None
        if not isinstance(metric, dict):
            raise RuntimeError("Finnhub returned no metrics")
        series = (body.get("series") or {}).get("quarterly") or {}
        eps = [
            {"period": p["period"], "v": p["v"]}
            for p in (series.get("eps") or [])[:16]
            if isinstance(p, dict) and _date(p.get("period")) and _num(p.get("v")) is not None
        ]
        return {
            "metric": {k: v for k, v in metric.items() if isinstance(v, int | float | str)},
            "eps": eps,
        }

    return await ctx.try_cached(f"finnhub:metric:{sym}", TTL_DAILY, fetch)


async def _quote(ctx: Ctx, sym: str) -> Cached | None:
    async def fetch() -> dict[str, Any]:
        body = await ctx.get("/quote", {"symbol": sym})
        if not isinstance(body, dict):
            raise RuntimeError("Finnhub returned an unexpected quote")
        return {k: body.get(k) for k in ("c", "d", "dp", "pc", "t")}

    return await ctx.try_cached(f"finnhub:quote:{sym}", TTL_QUOTE, fetch)


# ── News ──────────────────────────────────────────────────────────────────────


@router.get("/securities/{security_id}/news", response_model=ArticlesEnvelope)
async def company_news(
    conn: Conn,
    ctx: Fh,
    security_id: str,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
) -> ArticlesEnvelope:
    """Company headlines over the last `days` days (Finnhub company news), newest first."""
    sym = await _symbol(conn, security_id)
    end = _today()
    start = end - timedelta(days=days)

    async def fetch() -> list[dict[str, Any]]:
        rows = await ctx.get(
            "/company-news", {"symbol": sym, "from": start.isoformat(), "to": end.isoformat()}
        )
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return parse_finnhub(rows)[:300]

    try:
        hit = await ctx.cached(f"finnhub:cnews:{sym}:{days}", TTL_NEWS, fetch)
    except UpstreamError as exc:
        raise _upstream("Company news") from exc
    return ArticlesEnvelope(
        data=[Article.model_validate(a) for a in hit.payload],
        meta=_meta([hit], f"Last {days} days · refreshed every 15 min"),
    )


# ── Earnings ──────────────────────────────────────────────────────────────────


def parse_event(r: dict[str, Any]) -> dict[str, Any] | None:
    d = _date(r.get("date"))
    sym = r.get("symbol")
    if d is None or not isinstance(sym, str) or not sym:
        return None
    eps_e, eps_a = _num(r.get("epsEstimate")), _num(r.get("epsActual"))
    rev_e, rev_a = _num(r.get("revenueEstimate")), _num(r.get("revenueActual"))
    hour = r.get("hour")
    return {
        "symbol": sym,
        "date": d.isoformat(),
        "hour": hour if isinstance(hour, str) and hour else None,
        "year": r.get("year") if isinstance(r.get("year"), int) else None,
        "quarter": r.get("quarter") if isinstance(r.get("quarter"), int) else None,
        "eps_estimate": eps_e,
        "eps_actual": eps_a,
        "eps_surprise_pct": _surprise(eps_a, eps_e),
        "revenue_estimate": rev_e,
        "revenue_actual": rev_a,
        "revenue_surprise_pct": _surprise(rev_a, rev_e),
    }


def parse_history(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for r in rows:
        period = _date(r.get("period"))
        if period is None:
            continue
        est, act = _num(r.get("estimate")), _num(r.get("actual"))
        pct = _pct(r.get("surprisePercent"))
        out.append(
            {
                "period": period.isoformat(),
                "year": r.get("year") if isinstance(r.get("year"), int) else None,
                "quarter": r.get("quarter") if isinstance(r.get("quarter"), int) else None,
                "eps_estimate": est,
                "eps_actual": act,
                "surprise": _num(r.get("surprise")),
                "surprise_pct": pct if pct is not None else _surprise(act, est),
            }
        )
    out.sort(key=lambda q: q["period"], reverse=True)
    return out


def beat_rate(history: list[dict[str, Any]]) -> float | None:
    both = [
        q for q in history if q.get("eps_actual") is not None and q.get("eps_estimate") is not None
    ]
    if not both:
        return None
    return sum(1 for q in both if q["eps_actual"] > q["eps_estimate"]) / len(both)


@router.get("/securities/{security_id}/earnings", response_model=EarningsEnvelope)
async def earnings(conn: Conn, ctx: Fh, security_id: str) -> EarningsEnvelope:
    """Reported quarters (EPS surprise), recent and upcoming report dates, and the EPS trend."""
    sym = await _symbol(conn, security_id)
    today = _today()

    async def fetch_history() -> list[dict[str, Any]]:
        rows = await ctx.get("/stock/earnings", {"symbol": sym})
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return parse_history(rows)

    async def fetch_events() -> list[dict[str, Any]]:
        body = await ctx.get(
            "/calendar/earnings",
            {
                "symbol": sym,
                "from": (today - timedelta(days=400)).isoformat(),
                "to": (today + timedelta(days=200)).isoformat(),
            },
        )
        rows = body.get("earningsCalendar") if isinstance(body, dict) else None
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return [e for e in (parse_event(r) for r in rows) if e is not None]

    hist, cal, metric = await asyncio.gather(
        ctx.try_cached(f"finnhub:earn:{sym}", TTL_EARNINGS, fetch_history),
        ctx.try_cached(f"finnhub:ecal:{sym}", TTL_EARNINGS, fetch_events),
        _metric(ctx, sym),
    )
    if hist is None and cal is None:
        raise _upstream("Earnings")
    history = hist.payload if hist else []
    events = sorted(cal.payload if cal else [], key=lambda e: e["date"], reverse=True)
    upcoming = [e for e in events if e["date"] >= today.isoformat()]
    trend = sorted(metric.payload["eps"], key=lambda p: p["period"])[-12:] if metric else []
    return EarningsEnvelope(
        data=EarningsOut(
            security_id=security_id,
            symbol=sym,
            history=[EarningsQuarter.model_validate(q) for q in history],
            events=[EarningsEvent.model_validate(e) for e in events],
            next=EarningsEvent.model_validate(upcoming[-1]) if upcoming else None,
            eps_trend=[EpsPoint(period=p["period"], eps=p["v"]) for p in trend],
            beat_rate=beat_rate(history),
        ),
        meta=_meta([hist, cal, metric], "Consensus estimates and reported EPS"),
    )


HOUR_ORDER = {"bmo": 0, "dmh": 1, "amc": 2}
LARGE_REVENUE = 1e9  # quarterly revenue estimate, a proxy for large caps (~S&P 500 size)


@router.get("/calendar/earnings", response_model=CalendarEnvelope)
async def earnings_calendar(
    conn: Conn,
    ctx: Fh,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
    universe: Literal["all", "covered", "large"] = "all",
) -> CalendarEnvelope:
    """Market-wide earnings calendar. `covered` = names with KUBER price history;
    `large` = quarterly revenue estimate of $1B or more (a proxy for S&P 500-sized companies)."""
    start = start or _today()
    end = end or start + timedelta(days=6)
    if end < start:
        raise HTTPException(422, "'to' must be on or after 'from'")
    if (end - start).days > 41:
        raise HTTPException(422, "The calendar range is limited to 6 weeks")

    async def fetch() -> list[dict[str, Any]]:
        body = await ctx.get(
            "/calendar/earnings", {"from": start.isoformat(), "to": end.isoformat()}
        )
        rows = body.get("earningsCalendar") if isinstance(body, dict) else None
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return [e for e in (parse_event(r) for r in rows) if e is not None]

    try:
        hit = await ctx.cached(f"finnhub:ecal:all:{start}:{end}", TTL_CALENDAR, fetch)
    except UpstreamError as exc:
        raise _upstream("The earnings calendar") from exc

    events: list[dict[str, Any]] = hit.payload
    tickers = sorted({e["symbol"] for e in events})
    known: dict[str, Any] = {}
    covered: set[str] = set()
    if tickers:
        rows = (
            await conn.execute(
                select(securities.c.security_id, securities.c.ticker, securities.c.name).where(
                    and_(securities.c.market == "US", securities.c.ticker.in_(tickers))
                )
            )
        ).all()
        known = {r.ticker: r for r in rows}
        ids = [r.security_id for r in rows]
        if ids:
            covered = set(
                (
                    await conn.execute(
                        select(bars_1d.c.security_id)
                        .where(bars_1d.c.security_id.in_(ids))
                        .group_by(bars_1d.c.security_id)
                    )
                )
                .scalars()
                .all()
            )

    out: list[CalendarRow] = []
    for e in events:
        sec = known.get(e["symbol"])
        is_covered = sec is not None and sec.security_id in covered
        size = max(e["revenue_estimate"] or 0, e["revenue_actual"] or 0)
        if universe == "covered" and not is_covered:
            continue
        if universe == "large" and size < LARGE_REVENUE:
            continue
        out.append(
            CalendarRow(
                **e,
                name=sec.name if sec else None,
                security_id=sec.security_id if sec else None,
                covered=is_covered,
            )
        )
    out.sort(key=lambda r: (r.date, HOUR_ORDER.get(r.hour or "", 3), -(r.revenue_estimate or 0)))
    return CalendarEnvelope(
        data=CalendarOut(start=start, end=end, universe=universe, total=len(events), rows=out),
        meta=_meta([hit], "Report dates and consensus · refreshed hourly"),
    )


# ── Insiders ──────────────────────────────────────────────────────────────────

INSIDER_CODES = {
    "P": "Open-market purchase",
    "S": "Open-market sale",
    "A": "Grant or award",
    "M": "Option exercise",
    "X": "Option exercise",
    "C": "Conversion",
    "F": "Tax withholding",
    "G": "Gift",
    "D": "Disposition to issuer",
    "J": "Other",
    "W": "Inheritance",
}
SUMMARY_MONTHS = 6
CHART_MONTHS = 12


def _months_back(today: date, n: int) -> list[str]:
    y, m = today.year, today.month
    out = []
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return out[::-1]


def parse_insiders(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for r in rows:
        name = (r.get("name") or "").strip()
        change = _num(r.get("change"))
        if not name or change is None or change == 0:
            continue
        code = str(r.get("transactionCode") or "").upper()
        price = _num(r.get("transactionPrice"))
        price = price if price and price > 0 else None
        shares = abs(change)
        kind = "buy" if code == "P" else "sell" if code == "S" else "other"
        out.append(
            {
                "name": name,
                "code": code,
                "kind": kind,
                "label": INSIDER_CODES.get(code, f"Code {code}" if code else "Unknown"),
                "shares": shares,
                "held_after": _num(r.get("share")),
                "price": price,
                "value": shares * price if price else None,
                "transaction_date": (_date(r.get("transactionDate")) or _date(r.get("filingDate"))),
                "filing_date": _date(r.get("filingDate")),
                "derivative": bool(r.get("isDerivative")),
            }
        )
    out.sort(key=lambda t: t["transaction_date"] or date.min, reverse=True)
    for t in out:
        for k in ("transaction_date", "filing_date"):
            t[k] = t[k].isoformat() if t[k] else None
    return out


def aggregate_insiders(txns: list[dict[str, Any]], today: date) -> dict[str, Any]:
    """Net open-market activity (codes P and S, non-derivative) by month and by insider."""
    months = _months_back(today, CHART_MONTHS)
    summary_from = months[-SUMMARY_MONTHS]
    monthly: dict[str, dict[str, Any]] = {
        m: {
            "month": m,
            "buy_shares": 0.0,
            "sell_shares": 0.0,
            "net_shares": 0.0,
            "buy_value": 0.0,
            "sell_value": 0.0,
            "net_value": 0.0,
            "transactions": 0,
        }
        for m in months
    }
    summary: dict[str, Any] = {
        "window_months": SUMMARY_MONTHS,
        "buys": 0,
        "sells": 0,
        "buy_value": 0.0,
        "sell_value": 0.0,
        "net_value": 0.0,
        "net_shares": 0.0,
        "insiders": 0,
    }
    holders: dict[str, dict[str, Any]] = {}
    active: set[str] = set()
    for t in txns:  # newest first
        h = holders.setdefault(
            t["name"],
            {
                "name": t["name"],
                "net_shares": 0.0,
                "net_value": 0.0,
                "buys": 0,
                "sells": 0,
                "transactions": 0,
                "held_after": t["held_after"],
                "last_date": t["transaction_date"],
            },
        )
        h["transactions"] += 1
        if t["kind"] == "other" or t["derivative"]:
            continue
        sign = 1 if t["kind"] == "buy" else -1
        value = t["value"] or 0.0
        h["net_shares"] += sign * t["shares"]
        h["net_value"] += sign * value
        h["buys" if sign > 0 else "sells"] += 1
        month = (t["transaction_date"] or "")[:7]
        if month in monthly:
            b = monthly[month]
            side = "buy" if sign > 0 else "sell"
            b[f"{side}_shares"] += t["shares"]
            b[f"{side}_value"] += value
            b["net_shares"] += sign * t["shares"]
            b["net_value"] += sign * value
            b["transactions"] += 1
        if month >= summary_from:
            summary["buys" if sign > 0 else "sells"] += 1
            summary["buy_value" if sign > 0 else "sell_value"] += value
            summary["net_value"] += sign * value
            summary["net_shares"] += sign * t["shares"]
            active.add(t["name"])
    summary["insiders"] = len(active)
    ranked = sorted(holders.values(), key=lambda h: (-abs(h["net_value"]), -h["transactions"]))
    return {"summary": summary, "monthly": list(monthly.values()), "holders": ranked[:20]}


@router.get("/securities/{security_id}/insiders", response_model=InsidersEnvelope)
async def insiders(conn: Conn, ctx: Fh, security_id: str) -> InsidersEnvelope:
    """Insider transactions (SEC Form 4 via Finnhub) for the last 12 months, with net activity."""
    sym = await _symbol(conn, security_id)
    today = _today()

    async def fetch() -> list[dict[str, Any]]:
        body = await ctx.get(
            "/stock/insider-transactions",
            {"symbol": sym, "from": (today - timedelta(days=366)).isoformat()},
        )
        rows = body.get("data") if isinstance(body, dict) else None
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return parse_insiders(rows)

    try:
        hit = await ctx.cached(f"finnhub:insiders:{sym}", TTL_INSIDERS, fetch)
    except UpstreamError as exc:
        raise _upstream("Insider transactions") from exc
    txns: list[dict[str, Any]] = hit.payload
    agg = aggregate_insiders(txns, today)
    return InsidersEnvelope(
        data=InsidersOut(
            security_id=security_id,
            symbol=sym,
            transactions=[InsiderTxn.model_validate(t) for t in txns[:250]],
            **agg,
        ),
        meta=_meta([hit], "SEC Form 4 filings · net = open-market buys (P) minus sales (S)"),
    )


# ── Analysts ──────────────────────────────────────────────────────────────────


def consensus_label(score: float | None) -> str | None:
    if score is None:
        return None
    for limit, label in ((1.5, "Strong buy"), (2.5, "Buy"), (3.5, "Hold"), (4.5, "Sell")):
        if score <= limit:
            return label
    return "Strong sell"


def parse_trends(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    keys = ("strongBuy", "buy", "hold", "sell", "strongSell")
    for r in rows:
        period = _date(r.get("period"))
        if period is None:
            continue
        counts = [int(_num(r.get(k)) or 0) for k in keys]
        total = sum(counts)
        score = sum((i + 1) * c for i, c in enumerate(counts)) / total if total else None
        out.append(
            {
                "period": period.isoformat(),
                "strong_buy": counts[0],
                "buy": counts[1],
                "hold": counts[2],
                "sell": counts[3],
                "strong_sell": counts[4],
                "total": total,
                "score": score,
            }
        )
    out.sort(key=lambda t: t["period"], reverse=True)
    return out


@router.get("/securities/{security_id}/analysts", response_model=AnalystsEnvelope)
async def analysts(conn: Conn, ctx: Fh, security_id: str) -> AnalystsEnvelope:
    """Monthly analyst recommendation counts and the consensus (1 = strong buy, 5 = strong sell)."""
    sym = await _symbol(conn, security_id)

    async def fetch() -> list[dict[str, Any]]:
        rows = await ctx.get("/stock/recommendation", {"symbol": sym})
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return parse_trends(rows)

    try:
        hit = await ctx.cached(f"finnhub:reco:{sym}", TTL_DAILY, fetch)
    except UpstreamError as exc:
        raise _upstream("Analyst recommendations") from exc
    trends = [RecommendationTrend.model_validate(t) for t in hit.payload]
    latest = trends[0] if trends else None
    return AnalystsEnvelope(
        data=AnalystsOut(
            security_id=security_id,
            symbol=sym,
            consensus=consensus_label(latest.score if latest else None),
            latest=latest,
            trends=trends,
        ),
        meta=_meta([hit], "Sell-side recommendation counts by month"),
    )


# ── Key metrics ───────────────────────────────────────────────────────────────

# (Finnhub key, label, unit, scale). Finnhub reports percentages as 12.5 and money in millions.
MILLION, PCT = 1e6, 0.01
METRIC_GROUPS: list[tuple[str, str, list[tuple[str, str, str, float]]]] = [
    (
        "valuation",
        "Valuation",
        [
            ("marketCapitalization", "Market cap", "usd", MILLION),
            ("enterpriseValue", "Enterprise value", "usd", MILLION),
            ("peTTM", "P/E (TTM)", "x", 1),
            ("forwardPE", "P/E (forward)", "x", 1),
            ("pegTTM", "PEG (TTM)", "x", 1),
            ("psTTM", "Price / sales", "x", 1),
            ("pb", "Price / book", "x", 1),
            ("evEbitdaTTM", "EV / EBITDA", "x", 1),
            ("evRevenueTTM", "EV / revenue", "x", 1),
            ("pfcfShareTTM", "Price / FCF", "x", 1),
        ],
    ),
    (
        "profitability",
        "Profitability",
        [
            ("grossMarginTTM", "Gross margin", "pct", PCT),
            ("operatingMarginTTM", "Operating margin", "pct", PCT),
            ("netProfitMarginTTM", "Net margin", "pct", PCT),
            ("roeTTM", "Return on equity", "pct", PCT),
            ("roaTTM", "Return on assets", "pct", PCT),
            ("roiTTM", "Return on investment", "pct", PCT),
        ],
    ),
    (
        "growth",
        "Growth",
        [
            ("revenueGrowthTTMYoy", "Revenue (TTM YoY)", "pct", PCT),
            ("revenueGrowthQuarterlyYoy", "Revenue (qtr YoY)", "pct", PCT),
            ("revenueGrowth5Y", "Revenue (5Y CAGR)", "pct", PCT),
            ("epsGrowthTTMYoy", "EPS (TTM YoY)", "pct", PCT),
            ("epsGrowthQuarterlyYoy", "EPS (qtr YoY)", "pct", PCT),
            ("epsGrowth5Y", "EPS (5Y CAGR)", "pct", PCT),
        ],
    ),
    (
        "per_share",
        "Per share & dividends",
        [
            ("epsTTM", "EPS (TTM)", "num", 1),
            ("bookValuePerShareQuarterly", "Book value / share", "num", 1),
            ("dividendPerShareTTM", "Dividend / share (TTM)", "num", 1),
            ("currentDividendYieldTTM", "Dividend yield", "pct", PCT),
            ("payoutRatioTTM", "Payout ratio", "pct", PCT),
        ],
    ),
    (
        "balance",
        "Balance sheet",
        [
            ("currentRatioQuarterly", "Current ratio", "x", 1),
            ("quickRatioQuarterly", "Quick ratio", "x", 1),
            ("totalDebt/totalEquityQuarterly", "Debt / equity", "x", 1),
            ("longTermDebt/equityQuarterly", "LT debt / equity", "x", 1),
            ("netInterestCoverageTTM", "Interest coverage", "x", 1),
        ],
    ),
    (
        "trading",
        "Price & risk",
        [
            ("52WeekHigh", "52W high", "num", 1),
            ("52WeekHighDate", "52W high date", "date", 1),
            ("52WeekLow", "52W low", "num", 1),
            ("52WeekLowDate", "52W low date", "date", 1),
            ("52WeekPriceReturnDaily", "52W return", "pct", PCT),
            ("yearToDatePriceReturnDaily", "YTD return", "pct", PCT),
            ("13WeekPriceReturnDaily", "13W return", "pct", PCT),
            ("priceRelativeToS&P50052Week", "52W vs S&P 500", "pct", PCT),
            ("beta", "Beta", "num", 1),
            ("3MonthAverageTradingVolume", "Avg volume (3M)", "num", MILLION),
        ],
    ),
]


def curate_metrics(metric: dict[str, Any]) -> list[dict[str, Any]]:
    groups = []
    for key, label, spec in METRIC_GROUPS:
        items = []
        for fkey, flabel, unit, scale in spec:
            raw = metric.get(fkey)
            value: float | str | None
            if unit == "date":
                d = _date(raw)
                value = d.isoformat() if d else None
            else:
                n = _num(raw)
                value = None if n is None else n * scale
            if value is not None:
                items.append({"key": fkey, "label": flabel, "value": value, "unit": unit})
        if items:
            groups.append({"key": key, "label": label, "items": items})
    return groups


@router.get("/securities/{security_id}/metrics", response_model=MetricsEnvelope)
async def metrics(conn: Conn, ctx: Fh, security_id: str) -> MetricsEnvelope:
    """Curated key metrics: valuation, profitability, growth, dividends, balance sheet, risk."""
    sym = await _symbol(conn, security_id)
    hit = await _metric(ctx, sym)
    if hit is None:
        raise _upstream("Key metrics")
    groups = curate_metrics(hit.payload["metric"])
    return MetricsEnvelope(
        data=MetricsOut(
            security_id=security_id,
            symbol=sym,
            groups=[
                MetricGroup(
                    key=g["key"],
                    label=g["label"],
                    items=[MetricItem.model_validate(i) for i in g["items"]],
                )
                for g in groups
            ],
        ),
        meta=_meta([hit], "Trailing twelve months unless stated · refreshed twice a day"),
    )


# ── Peers ─────────────────────────────────────────────────────────────────────


def peer_metrics(metric: dict[str, Any]) -> dict[str, float | None]:
    m = metric.get
    mcap = _num(m("marketCapitalization"))
    return {
        "market_cap": mcap * MILLION if mcap is not None else None,
        "pe": _num(m("peTTM")) if m("peTTM") is not None else _num(m("peBasicExclExtraTTM")),
        "forward_pe": _num(m("forwardPE")),
        "ev_ebitda": _num(m("evEbitdaTTM")),
        "ps": _num(m("psTTM")),
        "pb": _num(m("pb")),
        "gross_margin": _pct(m("grossMarginTTM")),
        "operating_margin": _pct(m("operatingMarginTTM")),
        "net_margin": _pct(m("netProfitMarginTTM")),
        "revenue_growth": _pct(m("revenueGrowthTTMYoy")),
        "eps_growth": _pct(m("epsGrowthTTMYoy")),
        "roe": _pct(m("roeTTM")),
        "dividend_yield": _pct(m("currentDividendYieldTTM")),
        "beta": _num(m("beta")),
        "return_52w": _pct(m("52WeekPriceReturnDaily")),
    }


async def _db_prices(conn: Conn, ids: list[str]) -> dict[str, tuple[float, float | None]]:
    """Last close and previous close per security from the KUBER price store."""
    if not ids:
        return {}
    latest = await conn.scalar(
        select(func.max(bars_1d.c.date)).where(bars_1d.c.security_id.in_(ids))
    )
    if latest is None:
        return {}
    rows = (
        await conn.execute(
            select(bars_1d.c.security_id, bars_1d.c.close)
            .where(
                and_(
                    bars_1d.c.security_id.in_(ids),
                    bars_1d.c.date >= latest - timedelta(days=14),
                )
            )
            .order_by(bars_1d.c.security_id, bars_1d.c.date)
        )
    ).all()
    by_id: dict[str, list[float]] = defaultdict(list)
    for r in rows:
        by_id[r.security_id].append(r.close)
    return {sid: (c[-1], c[-2] if len(c) > 1 else None) for sid, c in by_id.items()}


@router.get("/securities/{security_id}/peers", response_model=PeersEnvelope)
async def peers(
    conn: Conn,
    ctx: Fh,
    security_id: str,
    limit: Annotated[int, Query(ge=1, le=15)] = 10,
) -> PeersEnvelope:
    """Peer comparison: Finnhub peers with live quotes (KUBER close as fallback) and TTM metrics."""
    sym = await _symbol(conn, security_id)

    async def fetch() -> list[str]:
        rows = await ctx.get("/stock/peers", {"symbol": sym})
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return [s for s in rows if isinstance(s, str)]

    try:
        hit = await ctx.cached(f"finnhub:peers:{sym}", TTL_PEERS, fetch)
    except UpstreamError as exc:
        raise _upstream("Peers") from exc
    symbols = [sym]
    for s in hit.payload:
        s = s.strip().upper()
        if TICKER_RE.match(s) and s not in symbols:
            symbols.append(s)
    symbols = symbols[: limit + 1]

    secs = {
        r.ticker: r
        for r in (
            await conn.execute(
                select(securities.c.security_id, securities.c.ticker, securities.c.name).where(
                    and_(securities.c.market == "US", securities.c.ticker.in_(symbols))
                )
            )
        ).all()
    }
    db_prices = await _db_prices(conn, [s.security_id for s in secs.values()])
    metric_hits = await asyncio.gather(*[_metric(ctx, s) for s in symbols])
    quote_hits = await asyncio.gather(*[_quote(ctx, s) for s in symbols])

    rows: list[PeerRow] = []
    for s, mh, qh in zip(symbols, metric_hits, quote_hits, strict=True):
        sec = secs.get(s)
        price = change = change_pct = None
        price_source = None
        q = qh.payload if qh else None
        if q and (_num(q.get("c")) or 0) > 0:
            price, change, change_pct = _num(q["c"]), _num(q.get("d")), _pct(q.get("dp"))
            price_source = SOURCE
        elif sec is not None and sec.security_id in db_prices:
            price, prev = db_prices[sec.security_id]
            if prev:
                change, change_pct = price - prev, price / prev - 1
            price_source = "KUBER EOD"
        values = peer_metrics(mh.payload["metric"]) if mh else peer_metrics({})
        rows.append(
            PeerRow(
                symbol=s,
                security_id=sec.security_id if sec else None,
                name=sec.name if sec else None,
                is_subject=s == sym,
                price=price,
                change=change,
                change_pct=change_pct,
                price_source=price_source,
                **values,
            )
        )
    return PeersEnvelope(
        data=PeersOut(security_id=security_id, symbol=sym, rows=rows),
        meta=_meta(
            [hit, *metric_hits, *quote_hits],
            "Quotes delayed ~15 min where available · metrics TTM",
        ),
    )


# ── IPO calendar ──────────────────────────────────────────────────────────────

TTL_IPO = timedelta(hours=6)
IPO_STATUSES = {"expected", "priced", "filed", "withdrawn"}
SPAC_RE = re.compile(r"\b(acquisition|merger|capital) (corp|co|company|inc|ltd)\b|\bSPAC\b", re.I)


def parse_ipo(r: dict[str, Any]) -> dict[str, Any] | None:
    """A Finnhub IPO row. Price is '10.00' or a range '17.00-19.00'; blank until set."""
    name = (r.get("name") or "").strip()
    status = (r.get("status") or "").strip().lower()
    try:
        day = date.fromisoformat(str(r.get("date")))
    except ValueError:
        return None
    if not name or status not in IPO_STATUSES:
        return None
    low = high = None
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", str(r.get("price") or ""))]
    if nums:
        low, high = min(nums), max(nums)
    return {
        "date": day.isoformat(),
        "symbol": (r.get("symbol") or "").strip() or None,
        "name": name,
        "exchange": (r.get("exchange") or "").strip() or None,
        "status": status,
        "price_low": low,
        "price_high": high,
        "shares": _num(r.get("numberOfShares")),
        "value": _num(r.get("totalSharesValue")),
        "spac": bool(SPAC_RE.search(name)),
    }


@router.get("/calendar/ipo", response_model=IpoEnvelope)
async def ipo_calendar(
    ctx: Fh,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
) -> IpoEnvelope:
    """US IPOs: expected, priced, filed and withdrawn, newest first."""
    today = _today()
    start = start or today - timedelta(days=30)
    end = end or today + timedelta(days=30)
    if end < start:
        raise HTTPException(422, "'to' must be on or after 'from'")
    if (end - start).days > 120:
        raise HTTPException(422, "The IPO calendar range is limited to 120 days")

    async def fetch() -> list[dict[str, Any]]:
        body = await ctx.get("/calendar/ipo", {"from": start.isoformat(), "to": end.isoformat()})
        rows = body.get("ipoCalendar") if isinstance(body, dict) else None
        if not isinstance(rows, list):
            raise RuntimeError("Finnhub returned an unexpected payload")
        return [x for x in (parse_ipo(r) for r in rows) if x is not None]

    try:
        hit = await ctx.cached(f"finnhub:ipo:{start}:{end}", TTL_IPO, fetch)
    except UpstreamError as exc:
        raise _upstream("The IPO calendar") from exc
    rows = sorted(hit.payload, key=lambda x: (x["date"], x["name"]), reverse=True)
    return IpoEnvelope(
        data=IpoOut(
            start=start,
            end=end,
            total=len(rows),
            rows=[IpoRow.model_validate(x) for x in rows],
        ),
        meta=_meta([hit], "US listings; SPACs flagged by name"),
    )
