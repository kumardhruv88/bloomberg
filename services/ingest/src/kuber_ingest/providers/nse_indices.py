"""NSE index constituents (niftyindices.com, keyless) → index membership + industry.

Each list carries the company's NSE industry classification, which becomes `sector` for
Indian equities (used by the screener, sector board and heatmap).
"""

import csv
import io
from typing import Any

import httpx
from kuber_core import AssetClass, Market
from kuber_core.symbology import make_security_id

from kuber_ingest.http import get_with_retry

URL = "https://niftyindices.com/IndexConstituent/{file}.csv"
# index code → constituent file (broadest last, so it fills any gaps in industry).
INDICES = {
    "NIFTY50": "ind_nifty50list",
    "NIFTY100": "ind_nifty100list",
    "NIFTY500": "ind_nifty500list",
    "NIFTYTOTAL": "ind_niftytotalmarket_list",
}
HEADERS = {"User-Agent": "Mozilla/5.0 (KUBER-Research; open-source terminal)"}


def parse(text: str, index: str) -> list[dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    reader.fieldnames = [f.strip() for f in reader.fieldnames or []]
    out: list[dict[str, Any]] = []
    for rec in reader:
        symbol = (rec.get("Symbol") or "").strip().upper()
        if not symbol:
            continue
        out.append(
            {
                "index_code": index,
                "security_id": make_security_id(symbol, AssetClass.EQUITY, Market.IN),
                "industry": (rec.get("Industry") or "").strip() or None,
            }
        )
    return out


async def fetch(client: httpx.AsyncClient) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {}
    for code, file in INDICES.items():
        res = await get_with_retry(client, URL.format(file=file), headers=HEADERS)
        out[code] = parse(res.text, code)
    return out
