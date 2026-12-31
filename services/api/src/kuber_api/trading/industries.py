"""Industries: one shared list for every country, and a scan of the listed companies in each.

India uses NSE's own sector for each company. The store has no sector for US companies, so the
large ones it ranks are placed by hand below. Elsewhere KUBER has no company prices; those
industries are studied from economic data and cited web pages (trading/analyst.py).
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from statistics import median
from typing import Any


@dataclass(frozen=True)
class Industry:
    key: str
    label: str
    # What to look for when reading about it: demand, output and policy differ by trade.
    drivers: str
    nse: tuple[str, ...] = ()
    us: tuple[str, ...] = ()


INDUSTRIES: tuple[Industry, ...] = (
    Industry(
        "banks",
        "Banks and finance",
        "loan growth, bad loans, interest rates and central bank rules",
        ("Financial Services",),
        ("JPM", "BAC", "V", "MA", "BRK.B"),
    ),
    Industry(
        "technology",
        "Technology",
        "cloud and AI spending, chip supply, export controls and competition policy",
        ("Information Technology",),
        ("AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "ADBE"),
    ),
    Industry(
        "telecom",
        "Telecom, media and internet",
        "subscribers, revenue per user, spectrum costs, advertising and regulation",
        ("Telecommunication", "Media Entertainment & Publication"),
        ("GOOGL", "META"),
    ),
    Industry(
        "energy",
        "Oil, gas and coal",
        "crude prices, refining margins, output, taxes and sanctions",
        ("Oil Gas & Consumable Fuels",),
        ("XOM",),
    ),
    Industry(
        "power",
        "Power and utilities",
        "electricity demand, tariffs, new capacity and renewable targets",
        ("Power", "Utilities"),
    ),
    Industry(
        "healthcare",
        "Healthcare and medicines",
        "drug approvals, patents, pricing rules and export demand",
        ("Healthcare",),
        ("LLY", "JNJ", "UNH"),
    ),
    Industry(
        "autos",
        "Cars and parts",
        "vehicle sales, production, electric models, tariffs and fuel rules",
        ("Automobile and Auto Components",),
        ("TSLA",),
    ),
    Industry(
        "staples",
        "Food and household goods",
        "volumes, input costs, rural and urban demand and food prices",
        ("Fast Moving Consumer Goods",),
        ("KO", "PG", "PEP"),
    ),
    Industry(
        "retail",
        "Retail, travel and leisure",
        "consumer spending, store growth, online sales and wages",
        ("Consumer Services", "Consumer Durables", "Textiles"),
        ("AMZN", "WMT", "COST", "HD"),
    ),
    Industry(
        "metals",
        "Metals and mining",
        "metal prices, output, Chinese demand, duties and mining rules",
        ("Metals & Mining",),
    ),
    Industry(
        "industrials",
        "Machinery, defence and transport",
        "order books, factory output, government and defence spending",
        ("Capital Goods", "Services", "Diversified"),
    ),
    Industry(
        "construction",
        "Property and construction",
        "home sales, interest rates, public works and cement prices",
        ("Realty", "Construction", "Construction Materials"),
    ),
    Industry(
        "chemicals",
        "Chemicals and farming inputs",
        "input costs, Chinese supply, monsoon or harvests and export demand",
        ("Chemicals", "Forest Materials"),
    ),
)
BY_KEY = {i.key: i for i in INDUSTRIES}
_BY_NSE = {s: i for i in INDUSTRIES for s in i.nse}
_BY_US = {t: i for i in INDUSTRIES for t in i.us}


def leading(items: list[dict[str, Any]], key: str, top: int = 12) -> list[dict[str, Any]]:
    """The biggest companies of one industry: Nifty 50 members, then the most traded."""
    members: list[dict[str, Any]] = next(
        (r["companies"] for r in scan(items, None) if r["key"] == key), []
    )
    ordered = sorted(members, key=lambda c: ("NIFTY50" not in c["indices"], -(c["traded"] or 0)))
    return [{k: c[k] for k in ("symbol", "name", "return_1y")} for c in ordered[:top]]


def industry_of(symbol: str, sector: str | None) -> Industry | None:
    ticker, _, market = symbol.rpartition(" ")
    if market == "US":
        return _BY_US.get(ticker)
    return _BY_NSE.get(sector or "")


# The 30 Sensex shares from 21 Dec 2026, when Shriram Finance replaced Trent. BSE publishes no open
# list, so this is kept by hand; BSE reviews it every June and December.
SENSEX = frozenset(
    [
        "ADANIPORTS",
        "ASIANPAINT",
        "AXISBANK",
        "BAJAJFINSV",
        "BAJFINANCE",
        "BEL",
        "BHARTIARTL",
        "ETERNAL",
        "HCLTECH",
        "HDFCBANK",
        "HINDUNILVR",
        "ICICIBANK",
        "INDIGO",
        "INFY",
        "ITC",
        "KOTAKBANK",
        "LT",
        "M&M",
        "MARUTI",
        "NTPC",
        "POWERGRID",
        "RELIANCE",
        "SBIN",
        "SHRIRAMFIN",
        "SUNPHARMA",
        "TATASTEEL",
        "TCS",
        "TECHM",
        "TITAN",
        "ULTRACEMCO",
    ]
)

# Foreign companies with large businesses in India whose shares trade in the US, not in India.
GLOBAL_IN_INDIA: dict[str, tuple[tuple[str, str], ...]] = {
    "banks": (("V", "Visa"), ("MA", "Mastercard"), ("AXP", "American Express"), ("HSBC", "HSBC"),
              ("C", "Citigroup"), ("GS", "Goldman Sachs")),
    "technology": (("ACN", "Accenture"), ("CTSH", "Cognizant"), ("IBM", "IBM"),
                   ("MSFT", "Microsoft"), ("ORCL", "Oracle"), ("SAP", "SAP"), ("EPAM", "EPAM")),
    "telecom": (("GOOGL", "Google"), ("META", "Meta"), ("NFLX", "Netflix"), ("SONY", "Sony")),
    "energy": (("SHEL", "Shell"), ("BP", "BP")),
    "power": (("GEV", "GE Vernova"),),
    "healthcare": (("PFE", "Pfizer"), ("ABT", "Abbott"), ("GSK", "GSK"), ("AZN", "AstraZeneca"),
                   ("NVO", "Novo Nordisk")),
    "autos": (("TM", "Toyota"), ("HMC", "Honda")),
    "staples": (("PEP", "PepsiCo"), ("KO", "Coca-Cola"), ("PG", "Procter & Gamble"),
                ("UL", "Unilever"), ("CL", "Colgate-Palmolive"), ("DEO", "Diageo")),
    "retail": (("AMZN", "Amazon"), ("WMT", "Walmart (Flipkart)"), ("MCD", "McDonald's"),
               ("SBUX", "Starbucks"), ("YUM", "Yum (KFC, Pizza Hut)"), ("UBER", "Uber")),
    "industrials": (("HON", "Honeywell"), ("CMI", "Cummins"), ("CAT", "Caterpillar"),
                    ("GE", "GE Aerospace"), ("BA", "Boeing")),
    "chemicals": (("LIN", "Linde"), ("CTVA", "Corteva"), ("DD", "DuPont")),
}  # fmt: skip


def scan(items: list[dict[str, Any]], top: int | None = 5) -> list[dict[str, Any]]:
    """Ranked companies grouped by industry, the strongest industry first.

    `items` come from TradingData.ranking. Medians, so one runaway share does not carry a group.
    """
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in items:
        if found := industry_of(item["symbol"], item["sector"]):
            groups[found.key].append(item)
    rows = []
    for key, members in groups.items():
        returns = [m["raw"]["trend_return"] for m in members]
        members.sort(key=lambda m: -m["score"])
        rows.append(
            {
                "key": key,
                "label": BY_KEY[key].label,
                "drivers": BY_KEY[key].drivers,
                "count": len(members),
                "median_score": round(median(m["score"] for m in members), 1),
                "median_return_1y": median(returns),
                "share_rising": sum(r > 0 for r in returns) / len(returns),
                "companies": [
                    {k: m[k] for k in ("symbol", "name", "score", "last", "currency")}
                    | {
                        "return_1y": m["raw"]["trend_return"],
                        "traded": m.get("traded"),
                        "indices": m.get("indices", []),
                    }
                    for m in members[:top]
                ],
            }
        )
    rows.sort(key=lambda r: (-r["median_score"], r["label"]))
    return rows
