"""Trading desk: market rules, ranked ideas, option pricing and simulated orders.

Nothing here places a real order. The simulated account lives in the visitor's browser: these
routes price what they are sent and store nothing about the person.
"""

from __future__ import annotations

from dataclasses import asdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from kuber_core.db import bars_1d, securities
from pydantic import BaseModel, Field
from sqlalchemy import select

from kuber_api.cache import UpstreamError
from kuber_api.db import Conn
from kuber_api.routers.markets import _resolve_symbols, parse_symbols
from kuber_api.schemas import Meta
from kuber_api.settings import Settings, get_settings
from kuber_api.trading import costs, ledger
from kuber_api.trading import indicators as ind
from kuber_api.trading import options as opt
from kuber_api.trading.markets import CHECKED_ON, INDEX_LOTS, MARKETS, MarketRules, market_for
from kuber_api.trading.service import GROUPS, History, TradingData, group_of
from kuber_api.trading.signals import (
    LABELS,
    WEIGHTS,
    Raw,
    Regime,
    position_plan,
    raw_factors,
    score_absolute,
    score_group,
    timing_rules,
    view_for,
)
from kuber_api.trading.volatility import forecast, har_vol
from kuber_api.trading.volatility import model as volatility_model

router = APIRouter(prefix="/trading", tags=["trading"])

Cfg = Annotated[Settings, Depends(get_settings)]
Group = Literal["us_stocks", "country_funds", "india_stocks", "crypto", "currencies"]
Kind = Literal["call", "put"]
YEAR_S = 365.0 * 86400

DISCLAIMER = (
    "Computed from past prices by fixed rules, the same for every visitor. It is not advice and "
    "it does not predict prices."
)

# Result of the ranking experiment in services/ml/report.json. Neither model beat the fixed rules
# after costs, so the fixed rules stay in use.
RANKING_TEST = {
    "in_use": "fixed rules",
    "months": 105,
    "funds": 38,
    "excess_per_year": {"fixed rules": 0.007, "ridge": -0.0022, "LightGBM": -0.0129},
}


class TradingEnvelope(BaseModel):
    data: Any
    meta: Meta


def _data(request: Request, cfg: Cfg) -> TradingData:
    return TradingData(request.app.state.engine, request.app.state.http, cfg)


Data = Annotated[TradingData, Depends(_data)]


async def _security(conn: Conn, symbol: str) -> Any:
    parsed = parse_symbols(symbol)
    found = await _resolve_symbols(conn, parsed[:1]) if parsed else []
    if not found:
        raise HTTPException(404, f"No security for '{symbol}'")
    return found[0]


def _name(sec: Any) -> str:
    return f"{sec.ticker} {sec.market}" if sec.market else str(sec.ticker)


def _is_india(sec: Any) -> bool:
    return sec.market == "IN" or sec.ticker in INDEX_LOTS


def _rules(sec: Any) -> MarketRules | None:
    return MARKETS["IN"] if sec.ticker in INDEX_LOTS else market_for(sec.asset_class, sec.market)


def _paper(rules: MarketRules, cfg: Settings) -> bool:
    return cfg.india_paper_trading if rules.code == "IN" else rules.paper


# ── Markets ──────────────────────────────────────────────────────────────────


@router.get("/markets", response_model=TradingEnvelope)
async def markets(cfg: Cfg) -> TradingEnvelope:
    """How each market works, and what KUBER simulates there."""
    data = []
    for m in MARKETS.values():
        row = asdict(m)
        row["paper"] = _paper(m, cfg)
        row["price_lag_days"] = cfg.india_price_lag_days if m.code == "IN" else 0
        row["sources"] = [{"name": n, "url": u} for n, u in m.sources]
        row["index_lots"] = INDEX_LOTS if m.code == "IN" else {}
        data.append(row)
    return TradingEnvelope(
        data=data,
        meta=Meta(source="Exchanges and regulators", as_of=CHECKED_ON, note="Rates change often"),
    )


# ── Ideas ────────────────────────────────────────────────────────────────────


def _view(item: dict[str, Any], regime: dict[str, bool] | None, rated: bool) -> dict[str, Any]:
    verdict = view_for(item["score"], Raw(**item["raw"]), Regime(**regime) if regime else None)
    return {**item, "view": verdict.view if rated else None, "cautions": verdict.cautions}


@router.get("/ideas", response_model=TradingEnvelope)
async def ideas(
    data: Data,
    cfg: Cfg,
    group: Group = "us_stocks",
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
) -> TradingEnvelope:
    """A group ranked by the factor score, best first."""
    hit = await data.ranking(group)
    body = hit.payload
    india = group == "india_stocks"
    rated = not india or cfg.india_paper_trading
    market = GROUPS[group]["market"]
    items = [_view(i, body["regime"], rated) for i in body["items"][:limit]]
    note = DISCLAIMER
    if india:
        note = (
            f"Prices are at least {cfg.india_price_lag_days} days old, for education only. {note}"
        )
    return TradingEnvelope(
        data={
            "group": group,
            "label": GROUPS[group]["label"],
            "rated": rated,
            "weights": {"momentum": 1.0} if market in ("CRYPTO", "FX") else WEIGHTS[market],
            "factor_labels": LABELS,
            "regime": body["regime"],
            "count": len(body["items"]),
            "items": items,
        },
        meta=Meta(source="KUBER price store", as_of=_as_date(body["as_of"]), note=note),
    )


def _as_date(v: str | None) -> date | None:
    return date.fromisoformat(v) if v else None


@router.get("/backtest", response_model=TradingEnvelope)
async def backtest(
    data: Data, group: Literal["us_stocks", "country_funds"] = "us_stocks"
) -> TradingEnvelope:
    """How the ranking rules would have done, after costs, against owning the whole group."""
    hit = await data.backtest(group)
    if hit.payload is None:
        raise HTTPException(404, "Not enough price history to test this group")
    return TradingEnvelope(
        data={**hit.payload, "group": group, "label": GROUPS[group]["label"]},
        meta=Meta(
            source="KUBER price store",
            as_of=_as_date(hit.payload["dates"][-1]),
            note="Uses today's members of the group, so both lines look better than an investor "
            "at the time could have done. Price returns only; dividends are left out.",
        ),
    )


@router.get("/models", response_model=TradingEnvelope)
async def models() -> TradingEnvelope:
    """What the trained model is, and how it did on years it had not seen."""
    return TradingEnvelope(
        data={"volatility": volatility_model(), "ranking": RANKING_TEST},
        meta=Meta(source="KUBER, services/ml/train_risk.py", note="Tested walk-forward"),
    )


@router.get("/scorecard", response_model=TradingEnvelope)
async def scorecard(request: Request) -> TradingEnvelope:
    """How past views turned out against the average of their group. Losing calls stay in."""
    return TradingEnvelope(
        data=await ledger.scorecard(request.app.state.engine),
        meta=Meta(
            source="KUBER trading record",
            note="Views are written down when published and never edited. Price returns before "
            "costs, from the close after each view.",
        ),
    )


@router.get("/signal", response_model=TradingEnvelope)
async def signal(
    conn: Conn,
    data: Data,
    cfg: Cfg,
    symbol: Annotated[str, Query(min_length=1, max_length=24)],
    account: Annotated[float, Query(gt=0, le=1e12)] = 100_000,
    risk: Literal["conservative", "moderate", "aggressive"] = "moderate",
) -> TradingEnvelope:
    """One security: factor scores, the view with its cautions, and a position-size calculation."""
    sec = await _security(conn, symbol)
    group = group_of(sec.asset_class, sec.market)
    if group is None:
        raise HTTPException(404, f"KUBER does not analyse {_name(sec)} here: try a stock or fund")
    past = await data.history(sec)
    closes = [b.close for b in past.bars]
    raw = raw_factors(closes)
    if raw is None:
        raise HTTPException(
            404, f"{_name(sec)} needs about a year of prices; KUBER has {len(closes)} sessions"
        )
    ranking = (await data.ranking(group)).payload
    market = GROUPS[group]["market"]
    peers = [i for i in ranking["items"] if i["security_id"] != sec.security_id]
    scored = (
        score_absolute(raw)
        if market in ("CRYPTO", "FX")
        else score_group([raw, *(Raw(**p["raw"]) for p in peers)], market)[0]
    )
    regime = Regime(**ranking["regime"]) if ranking["regime"] else None
    rsi, atr = ind.rsi(closes[-250:]), ind.atr(past.bars[-120:])
    verdict = view_for(scored.score, raw, regime, rsi)
    rated = group != "india_stocks" or cfg.india_paper_trading
    price = closes[-1]
    live = await data.quote(sec) if not past.lagged else None
    if live:
        price = live[0]
    vol, vol_method = forecast(past.bars, sec.market) or (raw.vol, "past year")
    plan = (
        position_plan(price, atr, vol, account, risk, fractional=market in ("CRYPTO", "FX"))
        if rated and atr
        else None
    )
    return TradingEnvelope(
        data={
            "symbol": _name(sec),
            "security_id": sec.security_id,
            "name": sec.name,
            "currency": sec.currency,
            "group": group,
            "group_label": GROUPS[group]["label"],
            "ranked_against": len(peers) if market in ("US", "IN") else 0,
            "score": scored.score,
            "view": verdict.view if rated else None,
            "cautions": verdict.cautions,
            "contributions": scored.contributions,
            "factor_labels": LABELS,
            "weights": {"momentum": 1.0} if market in ("CRYPTO", "FX") else WEIGHTS[market],
            "price": price,
            "price_is_live": live is not None,
            "last_close": closes[-1],
            "last_close_date": past.bars[-1].date,
            "lagged": past.lagged,
            "raw": asdict(raw),
            "rsi14": rsi,
            "atr14": atr,
            "volatility": vol,
            "volatility_method": vol_method,
            "max_drawdown_1y": ind.max_drawdown(closes[-252:]),
            "sma50": ind.sma(closes, 50),
            "sma200": ind.sma(closes, 200),
            "corporate_actions": [asdict(a) for a in past.actions],
            "plan": asdict(plan) if plan else None,
            "timing": asdict(timing_rules(past.bars, scored.score, raw)) if rated else None,
            "account": account,
            "risk": risk,
            "closes": closes[-252:],
            "dates": [b.date for b in past.bars[-252:]],
        },
        meta=Meta(source=past.source, as_of=past.bars[-1].date, note=DISCLAIMER),
    )


# ── Options ──────────────────────────────────────────────────────────────────

PRICE_NOTE = (
    "Theoretical prices from a pricing model and past volatility, not market quotes. Real options "
    "usually cost more than this, because sellers charge for risk."
)


class Underlying:
    """Everything needed to price options on one security."""

    def __init__(self, sec: Any, rules: MarketRules, past: History, spot: float, rate: float):
        assert rules.options is not None
        self.sec, self.rules, self.spec = sec, rules, rules.options
        self.past, self.spot, self.rate = past, spot, rate
        closes = [b.close for b in past.bars]
        self.vol = (
            (har_vol(past.bars) if rules.code == "US" else None)
            or ind.yang_zhang_vol(past.bars)
            or ind.close_vol(closes)
            or 0.3
        )
        self.multiplier = INDEX_LOTS.get(sec.ticker, self.spec.multiplier)
        # Lagged markets are priced as of their last visible session.
        self.now = (
            datetime.combine(past.bars[-1].date, time(16), UTC)
            if past.lagged
            else datetime.now(UTC)
        )

    def years(self, expiry: date) -> float:
        end = datetime.combine(expiry, time(21), UTC)
        return max(0.0, (end - self.now).total_seconds() / YEAR_S)

    def value(self, kind: Kind, strike: float, expiry: date, vol: float | None = None) -> float:
        args = (kind, self.spot, strike, self.years(expiry), self.rate, vol or self.vol)
        # With no dividends an American call is worth the same as a European one.
        if self.spec.style == "american" and kind == "put":
            return opt.american_price(*args)
        return opt.price(*args)


async def _rate(conn: Conn, rules: MarketRules) -> float:
    """The 3-month US Treasury yield for US options; a fixed assumption elsewhere."""
    assert rules.options is not None
    if rules.code == "US":
        last = await conn.scalar(
            select(bars_1d.c.close)
            .join(securities, securities.c.security_id == bars_1d.c.security_id)
            .where(securities.c.ticker == "US3M")
            .order_by(bars_1d.c.date.desc())
            .limit(1)
        )
        if last is not None and 0 <= last < 20:
            return float(last) / 100
    return rules.options.rate


async def _underlying(conn: Conn, data: TradingData, symbol: str) -> Underlying:
    sec = await _security(conn, symbol)
    rules = _rules(sec)
    if rules is None or rules.options is None:
        raise HTTPException(404, "Options are available for US stocks and funds, and Indian ones")
    past = await data.history(sec)
    if len(past.bars) < 40:
        raise HTTPException(404, f"Not enough price history to price options on {_name(sec)}")
    live = None if past.lagged else await data.quote(sec)
    spot = live[0] if live else past.bars[-1].close
    return Underlying(sec, rules, past, spot, await _rate(conn, rules))


@router.get("/options/chain", response_model=TradingEnvelope)
async def option_chain(
    conn: Conn,
    data: Data,
    symbol: Annotated[str, Query(min_length=1, max_length=24)],
    expiry: date | None = None,
    vol: Annotated[float | None, Query(gt=0.01, le=3)] = None,
    strikes: Annotated[int, Query(ge=3, le=15)] = 8,
) -> TradingEnvelope:
    """Calls and puts around the money for one monthly expiry."""
    u = await _underlying(conn, data, symbol)
    expiries = opt.monthly_expiries(u.now.date(), u.spec.expiry_rule, 6)
    chosen = expiry or expiries[0]
    if chosen not in expiries:
        raise HTTPException(422, "Pick one of the listed expiries")
    sigma = vol or u.vol
    t = u.years(chosen)

    def side(kind: Kind, k: float) -> dict[str, float]:
        value = u.value(kind, k, chosen, sigma)
        half = costs.option_half_spread(value)
        g = opt.greeks(kind, u.spot, k, t, u.rate, sigma)
        return {
            "price": value,
            "bid": max(0.0, value - half),
            "ask": value + half,
            "delta": g.delta,
            "gamma": g.gamma,
            "theta": g.theta,
            "vega": g.vega,
            "prob_itm": opt.prob_above(u.spot, k, t, u.rate, sigma)
            if kind == "call"
            else 1 - opt.prob_above(u.spot, k, t, u.rate, sigma),
        }

    rows = [
        {"strike": k, "call": side("call", k), "put": side("put", k)}
        for k in opt.strikes_around(u.spot, strikes)
    ]
    return TradingEnvelope(
        data={
            "symbol": _name(u.sec),
            "name": u.sec.name,
            "currency": u.sec.currency,
            "spot": u.spot,
            "expiry": chosen,
            "expiries": expiries,
            "days": round(t * 365, 1),
            "volatility": sigma,
            "historical_volatility": u.vol,
            "rate": u.rate,
            "multiplier": u.multiplier,
            "style": u.spec.style,
            "settlement": u.spec.settlement,
            "paper": _paper(u.rules, data.cfg),
            "lagged": u.past.lagged,
            "rows": rows,
        },
        meta=Meta(source="KUBER pricing model", as_of=u.past.bars[-1].date, note=PRICE_NOTE),
    )


class LegIn(BaseModel):
    kind: Literal["call", "put", "stock"]
    side: Literal["buy", "sell"]
    strike: float = Field(default=0, ge=0, le=1e9)
    contracts: int = Field(default=1, ge=1, le=1000)


class StrategyIn(BaseModel):
    symbol: str = Field(min_length=1, max_length=24)
    expiry: date
    legs: list[LegIn] = Field(min_length=1, max_length=6)
    vol: float | None = Field(default=None, gt=0.01, le=3)


@router.post("/options/strategy", response_model=TradingEnvelope)
async def option_strategy(conn: Conn, data: Data, body: StrategyIn) -> TradingEnvelope:
    """Profit and loss of a position across prices, at expiry and today, with its limits."""
    u = await _underlying(conn, data, body.symbol)
    if any(g.kind != "stock" and g.strike <= 0 for g in body.legs):
        raise HTTPException(422, "Every option leg needs a strike")
    if not timedelta(0) < body.expiry - u.now.date() <= timedelta(days=1100):
        raise HTTPException(422, "The expiry must be in the future")
    sigma, t = body.vol or u.vol, u.years(body.expiry)
    legs: list[opt.Leg] = []
    greeks = dict.fromkeys(("delta", "gamma", "theta", "vega"), 0.0)
    for g in body.legs:
        sign = 1 if g.side == "buy" else -1
        size = g.contracts * u.multiplier
        if g.kind == "stock":
            legs.append(opt.Leg("stock", sign, 0, u.spot, size))
            greeks["delta"] += sign * size
            continue
        value = u.value(g.kind, g.strike, body.expiry, sigma)
        half = costs.option_half_spread(value)
        legs.append(opt.Leg(g.kind, sign, g.strike, max(0.0, value + sign * half), size))
        each = opt.greeks(g.kind, u.spot, g.strike, t, u.rate, sigma)
        for key in greeks:
            greeks[key] += sign * size * getattr(each, key)
    summary = opt.payoff(legs)
    width = max(0.15, 3 * sigma * t**0.5)
    points = [u.spot * (1 - width + 2 * width * i / 80) for i in range(81)]
    points = sorted({p for p in [*points, *(g.strike for g in legs if g.kind != "stock")] if p > 0})

    def today(s: float) -> float:
        return sum(
            g.side
            * g.quantity
            * (
                (s if g.kind == "stock" else opt.price(g.kind, s, g.strike, t, u.rate, sigma))
                - g.premium
            )
            for g in legs
        )

    return TradingEnvelope(
        data={
            "symbol": _name(u.sec),
            "currency": u.sec.currency,
            "spot": u.spot,
            "volatility": sigma,
            "multiplier": u.multiplier,
            "legs": [
                {**g.model_dump(), "premium": leg.premium}
                for g, leg in zip(body.legs, legs, strict=True)
            ],
            "max_profit": summary.max_profit,
            "max_loss": summary.max_loss,
            "breakevens": summary.breakevens,
            "net_premium": summary.net_premium,
            "prob_of_profit": opt.prob_of_profit(legs, u.spot, t, u.rate, sigma),
            "greeks": greeks,
            "prices": points,
            "at_expiry": [sum(g.pnl(p) for g in legs) for p in points],
            "today": [today(p) for p in points],
        },
        meta=Meta(source="KUBER pricing model", as_of=u.past.bars[-1].date, note=PRICE_NOTE),
    )


# ── Simulated orders ─────────────────────────────────────────────────────────


class Contract(BaseModel):
    kind: Kind
    strike: float = Field(gt=0, le=1e9)
    expiry: date


class OrderIn(BaseModel):
    symbol: str = Field(min_length=1, max_length=24)
    side: Literal["buy", "sell"]
    quantity: float = Field(gt=0, le=1e9)  # shares, coins or contracts
    order_type: Literal["market", "limit", "stop"] = "market"
    trigger: float | None = Field(default=None, gt=0, le=1e12)  # limit or stop price
    option: Contract | None = None
    # The caller's own simulated balance and holding, so the reply can say what is allowed.
    cash: float = Field(ge=0, le=1e15)
    held: float = Field(default=0, ge=0, le=1e12)


def _reply(status: str, reason: str | None = None, **data: Any) -> dict[str, Any]:
    return {"status": status, "reason": reason, **data}


def triggered(side: str, order_type: str, trigger: float | None, price: float) -> bool:
    """Whether an order would trade at this price now."""
    if order_type == "market":
        return True
    assert trigger is not None
    below = price <= trigger
    if order_type == "limit":
        return below if side == "buy" else price >= trigger
    return below if side == "sell" else price >= trigger  # stop


@router.post("/order", response_model=TradingEnvelope)
async def simulate_order(conn: Conn, data: Data, cfg: Cfg, body: OrderIn) -> TradingEnvelope:
    """What a simulated order would do now: fill, wait, or be rejected, with every cost listed."""
    sec = await _security(conn, body.symbol)
    rules = _rules(sec)
    if rules is None:
        raise HTTPException(404, f"KUBER does not simulate orders in {_name(sec)}")
    if not _paper(rules, cfg):
        raise HTTPException(403, f"Simulated orders are switched off for {rules.name}")
    if body.order_type != "market" and body.trigger is None:
        raise HTTPException(422, "Limit and stop orders need a price")
    if sec.asset_class == "index":
        raise HTTPException(422, "An index cannot be bought directly; choose a fund that tracks it")
    whole = body.option is not None or rules.code in ("US", "IN")
    if whole and body.quantity != int(body.quantity):
        raise HTTPException(422, "Use a whole number")

    today = datetime.now(UTC).date()
    contracts = body.quantity if body.option else 0.0
    if body.option:
        u = await _underlying(conn, data, body.symbol)
        past, units = u.past, body.quantity * u.multiplier
        if body.option.expiry <= u.now.date():
            raise HTTPException(422, "That contract has expired")
        price = u.value(body.option.kind, body.option.strike, body.option.expiry)
        half = costs.option_half_spread(price)
        fill = price + half if body.side == "buy" else max(0.0, price - half)
        live, source = True, "KUBER pricing model"
        product: costs.Product = "option"
        volume = None
    else:
        past = await data.history(sec, 120)
        if not past.bars:
            raise HTTPException(404, f"KUBER has no price for {_name(sec)}")
        quote = None if past.lagged else await data.quote(sec)
        price, live = (quote[0], True) if quote else (past.bars[-1].close, False)
        source, units, product = past.source, body.quantity, "delivery"
        recent = past.bars[-20:]
        volume = ind.mean([b.volume for b in recent]) or None
        rets = ind.returns([b.close for b in past.bars[-64:]])
        slip = costs.slippage(rules.code, units, volume, ind.stdev(rets) if rets else None)
        fill = price * (1 + slip if body.side == "buy" else 1 - slip)
    if body.order_type == "limit" and body.trigger is not None:
        # A limit order never trades at a worse price than its limit.
        fill = min(fill, body.trigger) if body.side == "buy" else max(fill, body.trigger)

    fees = costs.fees(rules.code, body.side, product, units, fill, today, contracts)
    fee_total = sum(f.amount for f in fees)
    gross = units * fill
    cash_change = -(gross + fee_total) if body.side == "buy" else gross - fee_total
    details = {
        "symbol": _name(sec),
        "name": sec.name,
        "currency": sec.currency,
        "price": price,
        "price_is_live": live,
        "price_date": today if live and not past.lagged else past.bars[-1].date,
        "fill_price": fill,
        "units": units,
        "gross": gross,
        "fees": [asdict(f) for f in fees],
        "fee_total": fee_total,
        "slippage_cost": abs(fill - price) * units,
        "cash_change": cash_change,
    }
    if body.side == "sell" and body.quantity > body.held + 1e-9:
        out = _reply(
            "rejected",
            "You can only sell what you own. This simulator does not cover short selling, where "
            "losses have no limit.",
            **details,
        )
    elif volume and units > costs.MAX_PARTICIPATION * volume:
        out = _reply(
            "rejected",
            "That is more than 5% of what trades in a normal day, so it could not fill near this "
            "price. Try a smaller order.",
            **details,
        )
    elif body.side == "buy" and -cash_change > body.cash + 1e-9:
        out = _reply("rejected", "There is not enough simulated cash for this order.", **details)
    elif not triggered(body.side, body.order_type, body.trigger, price):
        out = _reply("waiting", "The price has not reached your level yet.", **details)
    else:
        out = _reply("filled", None, **details)
    return TradingEnvelope(
        data=out,
        meta=Meta(source=source, as_of=past.bars[-1].date, note="Simulated. No real order."),
    )


class PositionIn(BaseModel):
    symbol: str = Field(min_length=1, max_length=24)
    option: Contract | None = None


class MarkIn(BaseModel):
    positions: list[PositionIn] = Field(min_length=1, max_length=40)


@router.post("/mark", response_model=TradingEnvelope)
async def mark(conn: Conn, data: Data, body: MarkIn) -> TradingEnvelope:
    """Current prices for simulated positions. Expired options come back at their final value."""
    out: list[dict[str, Any]] = []
    for p in body.positions:
        try:
            if p.option is None:
                sec = await _security(conn, p.symbol)
                past = await data.history(sec, 30)
                live = None if past.lagged else await data.quote(sec)
                price = live[0] if live else past.bars[-1].close if past.bars else None
                prev = past.bars[-1].close if live and past.bars else None
                if not live and len(past.bars) > 1:
                    prev = past.bars[-2].close
                out.append(
                    {"price": price, "previous": prev, "currency": sec.currency, "expired": False}
                )
                continue
            u = await _underlying(conn, data, p.symbol)
            expired = p.option.expiry < u.now.date()
            if expired:
                settle = [b.close for b in u.past.bars if b.date <= p.option.expiry]
                final = settle[-1] if settle else u.spot
                price = opt.intrinsic(p.option.kind, final, p.option.strike)
            else:
                price = u.value(p.option.kind, p.option.strike, p.option.expiry)
            out.append(
                {
                    "price": price,
                    "previous": None,
                    "currency": u.sec.currency,
                    "expired": expired,
                    "multiplier": u.multiplier,
                }
            )
        except (HTTPException, UpstreamError):
            out.append({"price": None, "previous": None, "currency": None, "expired": False})
    return TradingEnvelope(data=out, meta=Meta(source="KUBER", note="Simulated positions"))
