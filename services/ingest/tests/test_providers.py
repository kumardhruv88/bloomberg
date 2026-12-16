import json
from pathlib import Path

import httpx
import pytest
import respx
from kuber_core.db import ingest_runs, make_engine, securities
from kuber_ingest.jobs import load_security_master
from kuber_ingest.providers import nse, reference, sec, twelvedata
from sqlalchemy import select

FIX = Path(__file__).parent / "fixtures"


def test_sec_parse_filters_otc_and_dedupes() -> None:
    rows = sec.parse(json.loads((FIX / "sec_tickers.json").read_text()))
    tickers = [r["ticker"] for r in rows]
    assert tickers == ["AAPL", "BRK.B", "JPM"]
    assert rows[0]["cik"] == 320193
    assert rows[1]["exchange"] == "NYSE"


def test_nse_parse_keeps_equity_series() -> None:
    rows = nse.parse((FIX / "nse_equity_l.csv").read_text())
    assert [r["ticker"] for r in rows] == ["RELIANCE", "M&M"]
    assert rows[0]["isin"] == "INE002A01018"
    assert rows[0]["currency"] == "INR"


def test_reference_rows_unique() -> None:
    rows = reference.rows()
    ids = [r["security_id"] for r in rows]
    assert len(ids) == len(set(ids))
    fx = next(r for r in rows if r["ticker"] == "USDINR")
    assert fx["name"] == "US Dollar / Indian Rupee"
    assert fx["currency"] == "INR"


@pytest.mark.asyncio
@respx.mock
async def test_load_security_master_isolates_failures(tmp_path: Path) -> None:
    respx.get(sec.URL).mock(
        return_value=httpx.Response(200, content=(FIX / "sec_tickers.json").read_bytes())
    )
    respx.get(nse.URL).mock(return_value=httpx.Response(403))  # NSE blocks us

    engine = make_engine(f"sqlite+aiosqlite:///{(tmp_path / 't.db').as_posix()}")
    results = await load_security_master(engine)

    assert results["sec"] == 3
    assert results["nse"] == -1
    assert results["reference"] == len(reference.rows())
    async with engine.connect() as conn:
        n = len((await conn.execute(select(securities.c.security_id))).all())
        runs = (await conn.execute(select(ingest_runs.c.provider, ingest_runs.c.status))).all()
    # Twelve Data instruments are registered too; AAPL/BRK.B/JPM reuse the SEC rows.
    assert results["twelvedata"] == len(twelvedata.instruments(twelvedata.SET_NAMES)) - 3
    assert n == 3 + len(reference.rows()) + results["twelvedata"]
    assert ("nse", "failed") in runs
    assert ("sec", "success") in runs
    await engine.dispose()


def test_nse_index_constituents_parse() -> None:
    from kuber_ingest.providers import nse_indices

    text = (
        "\ufeffCompany Name,Industry,Symbol,Series,ISIN Code\n"
        "ABB India Ltd.,Capital Goods,ABB,EQ,INE117A01022\n"
        ",,,,\n"
    )
    rows = nse_indices.parse(text, "NIFTY500")
    assert len(rows) == 1
    assert rows[0]["index_code"] == "NIFTY500" and rows[0]["industry"] == "Capital Goods"
