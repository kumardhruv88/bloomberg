"""The record of past views, and how they turned out.

Each view is written down the first time it is published and never edited, then graded in code
once enough sessions have passed: did it beat the average member of its group? A backtest can be
tuned until it looks good; a record made in advance cannot (docs/27).
"""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Any

from kuber_core.db import bars_1d, trading_calls, upsert
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncEngine

from kuber_api.trading import indicators as ind
from kuber_api.trading.signals import VIEW_ORDER, rank_z

HORIZONS = (21, 63)  # sessions: about one and three months
# Below this many graded days the figures are mostly noise, and the page says so.
ENOUGH_DAYS = 24


@dataclass(frozen=True)
class Call:
    source: str
    made_on: date
    security_id: str
    group: str
    view: str
    score: float


async def record(engine: AsyncEngine, calls: Sequence[Call]) -> int:
    """Write calls not already on record; an earlier entry always stands."""
    if not calls:
        return 0
    t = trading_calls
    async with engine.begin() as conn:
        have = {
            (r.source, r.made_on, r.security_id)
            for r in (
                await conn.execute(
                    select(t.c.source, t.c.made_on, t.c.security_id).where(
                        t.c.source.in_({c.source for c in calls}),
                        t.c.made_on.in_({c.made_on for c in calls}),
                    )
                )
            ).all()
        }
        rows = [
            {
                "source": c.source,
                "made_on": c.made_on,
                "security_id": c.security_id,
                "group_code": c.group,
                "view": c.view,
                "score": c.score,
            }
            for c in calls
            if (c.source, c.made_on, c.security_id) not in have
        ]
        return await upsert(conn, t, rows)


def rank_correlation(a: Sequence[float], b: Sequence[float]) -> float | None:
    """Spearman's rank correlation: 1 when the higher score always did better."""
    if len(a) < 3 or len(set(a)) < 2 or len(set(b)) < 2:
        return None
    za, zb = rank_z(a), rank_z(b)
    return sum(x * y for x, y in zip(za, zb, strict=True)) / (len(a) - 1)


def grade(
    calls: Sequence[Call], prices: dict[str, list[tuple[date, float]]], horizon: int
) -> dict[str, Any]:
    """Results at one horizon. A call is entered at the close after it was made.

    `prices` holds each security's closes in date order. The yardstick is the average return of
    every member the rules ranked on the same day, so a rising market flatters nobody.
    """
    where = {sid: {d: i for i, (d, _) in enumerate(rows)} for sid, rows in prices.items()}

    def forward(sid: str, made_on: date) -> float | None:
        at = where.get(sid, {}).get(made_on)
        rows = prices.get(sid, [])
        if at is None or at + 1 + horizon >= len(rows) or rows[at + 1][1] <= 0:
            return None
        return rows[at + 1 + horizon][1] / rows[at + 1][1] - 1

    yard: dict[tuple[str, date], list[float]] = defaultdict(list)
    done: list[tuple[Call, float]] = []
    for c in calls:
        r = forward(c.security_id, c.made_on)
        if r is None:
            continue
        done.append((c, r))
        if c.source == "rules":
            yard[(c.group, c.made_on)].append(r)

    out: dict[str, Any] = {"horizon": horizon, "waiting": len(calls) - len(done), "sources": {}}
    for source in ("rules", "analysts"):
        mine = [
            (c, r - ind.mean(yard[(c.group, c.made_on)]))
            for c, r in done
            if c.source == source and len(yard[(c.group, c.made_on)]) >= 5
        ]
        days: dict[tuple[str, date], list[tuple[float, float]]] = defaultdict(list)
        for c, excess in mine:
            days[(c.group, c.made_on)].append((c.score, excess))
        daily = [
            ic
            for pairs in days.values()
            if (ic := rank_correlation([p[0] for p in pairs], [p[1] for p in pairs])) is not None
        ]
        views = {}
        for view in reversed(VIEW_ORDER):
            got = [e for c, e in mine if c.view == view]
            if got:
                views[view] = {
                    "count": len(got),
                    "beat_group": sum(e > 0 for e in got) / len(got),
                    "average_excess": ind.mean(got),
                }
        out["sources"][source] = {
            "graded": len(mine),
            "days": len({c.made_on for c, _ in mine}),
            "rank_correlation": ind.mean(daily) if daily else None,
            "views": views,
        }
    # Neighbouring days share most of their holding period, so count separate periods, not days.
    dates = sorted({c.made_on for c, _ in done})
    span = (dates[-1] - dates[0]).days if dates else 0
    out["separate_periods"] = math.floor(span / (horizon * 7 / 5)) + 1 if dates else 0
    out["enough"] = len(dates) >= ENOUGH_DAYS and out["separate_periods"] >= 6
    return out


async def scorecard(engine: AsyncEngine) -> dict[str, Any]:
    async with engine.connect() as conn:
        rows = (await conn.execute(select(trading_calls))).all()
        calls = [
            Call(r.source, r.made_on, r.security_id, r.group_code, r.view, r.score) for r in rows
        ]
        prices: dict[str, list[tuple[date, float]]] = defaultdict(list)
        if calls:
            found = await conn.execute(
                select(bars_1d.c.security_id, bars_1d.c.date, bars_1d.c.close)
                .where(
                    and_(
                        bars_1d.c.security_id.in_({c.security_id for c in calls}),
                        bars_1d.c.date >= min(c.made_on for c in calls),
                    )
                )
                .order_by(bars_1d.c.date)
            )
            for r in found.all():
                prices[r.security_id].append((r.date, r.close))
    return {
        "calls": len(calls),
        "since": min(c.made_on for c in calls).isoformat() if calls else None,
        "horizons": [grade(calls, prices, h) for h in HORIZONS],
    }
