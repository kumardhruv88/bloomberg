"""EDGAR parsing (pure) and the fundamentals endpoints (SEC mocked with respx)."""

from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from kuber_api.edgar.filings import form_group, parse_filings, parse_profile
from kuber_api.edgar.financials import build_statements, fiscal_label, latest_shares

from tests.conftest import AAPL_ID, SEED

TCS_ID = str(SEED[3]["security_id"])


def _f(start: str | None, end: str, val: float, filed: str, form: str = "10-K") -> dict[str, Any]:
    row: dict[str, Any] = {"end": end, "val": val, "filed": filed, "form": form}
    if start:
        row["start"] = start
    return row


FACTS: dict[str, Any] = {
    "cik": 320193,
    "facts": {
        "dei": {
            "EntityCommonStockSharesOutstanding": {
                "units": {"shares": [_f(None, "2026-10-20", 1000.0, "2026-11-01")]}
            }
        },
        "us-gaap": {
            # Revenue moves concept in FY2025; the old concept still covers FY2024.
            "Revenues": {"units": {"USD": [_f("2023-10-01", "2024-09-28", 80.0, "2024-11-01")]}},
            "RevenueFromContractWithCustomerExcludingAssessedTax": {
                "units": {
                    "USD": [
                        _f("2024-09-29", "2025-09-27", 100.0, "2025-11-01"),
                        # Restated in the next 10-K: the later filing wins.
                        _f("2024-09-29", "2025-09-27", 101.0, "2026-11-01"),
                        _f("2025-09-28", "2026-09-26", 120.0, "2026-11-01"),
                        _f("2025-09-28", "2025-12-27", 25.0, "2026-02-01", "10-Q"),
                        _f("2025-12-28", "2026-03-28", 30.0, "2026-05-01", "10-Q"),
                        _f("2026-03-29", "2026-06-27", 28.0, "2026-08-01", "10-Q"),
                        # Year-to-date (9 months) must not be mistaken for a quarter.
                        _f("2025-09-28", "2026-06-27", 83.0, "2026-08-01", "10-Q"),
                    ]
                }
            },
            "NetIncomeLoss": {
                "units": {
                    "USD": [
                        _f("2024-09-29", "2025-09-27", 20.0, "2025-11-01"),
                        _f("2025-09-28", "2026-09-26", 30.0, "2026-11-01"),
                    ]
                }
            },
            "StockholdersEquity": {
                "units": {
                    "USD": [
                        _f(None, "2025-09-27", 50.0, "2025-11-01"),
                        _f(None, "2026-09-26", 60.0, "2026-11-01"),
                    ]
                }
            },
            "EarningsPerShareDiluted": {
                "units": {"USD/shares": [_f("2025-09-28", "2026-09-26", 3.0, "2026-11-01")]}
            },
        },
    },
}


def test_annual_statements_pick_latest_filing_and_fallback_concepts() -> None:
    st = build_statements(FACTS, "annual")
    assert [c["label"] for c in st["columns"]] == ["FY2026", "FY2025", "FY2024"]
    income = {line["key"]: line["values"] for line in st["statements"]["income"]}
    assert income["revenue"] == [120.0, 101.0, 80.0]
    assert income["net_income"] == [30.0, 20.0, None]
    assert income["eps_diluted"] == [3.0, None, None]
    equity = next(x for x in st["statements"]["balance"] if x["key"] == "equity")
    assert equity["values"] == [60.0, 50.0, None]
    ratios = {r["key"]: r["values"] for r in st["statements"]["ratios"]}
    assert ratios["net_margin"][0] == pytest.approx(0.25)
    assert ratios["revenue_growth"][0] == pytest.approx(120 / 101 - 1)
    assert ratios["roe"][0] == pytest.approx(0.5)


def test_quarterly_derives_q4_and_ignores_year_to_date() -> None:
    st = build_statements(FACTS, "quarterly")
    revenue = st["statements"]["income"][0]
    by_label = dict(zip([c["label"] for c in st["columns"]], revenue["values"], strict=True))
    assert by_label["Sep 2026"] == pytest.approx(120 - (25 + 30 + 28))
    assert by_label["Jun 2026"] == 28.0
    assert 83.0 not in revenue["values"]


def test_fiscal_label_and_shares() -> None:
    from datetime import date

    assert fiscal_label(date(2026, 9, 26), "annual") == "FY2026"
    assert fiscal_label(date(2026, 1, 25), "annual") == "FY2026"  # Jan year end
    assert latest_shares(FACTS) == (1000.0, "2026-10-20")


SUBMISSIONS: dict[str, Any] = {
    "cik": "320193",
    "name": "Apple Inc.",
    "sic": "3571",
    "sicDescription": "Electronic Computers",
    "category": "Large accelerated filer",
    "fiscalYearEnd": "0926",
    "stateOfIncorporation": "CA",
    "phone": "(408) 996-1010",
    "exchanges": ["Nasdaq"],
    "tickers": ["AAPL"],
    "addresses": {
        "business": {
            "street1": "ONE APPLE PARK WAY",
            "city": "CUPERTINO",
            "stateOrCountryDescription": "CA",
            "zipCode": "95014",
        }
    },
    "formerNames": [{"name": "APPLE COMPUTER INC", "to": "2007-01-04T05:00:00.000Z"}],
    "filings": {
        "recent": {
            "accessionNumber": ["0000320193-26-000026", "0001140361-26-047716"],
            "filingDate": ["2026-11-03", "2026-12-10"],
            "reportDate": ["2026-09-26", "2026-12-08"],
            "form": ["10-K", "4"],
            "primaryDocument": ["aapl-20260926.htm", "xslF345X06/form4.xml"],
            "primaryDocDescription": ["10-K", "FORM 4"],
            "items": ["", ""],
            "size": [1000, 200],
        }
    },
}


def test_parse_profile_and_filings() -> None:
    profile = parse_profile(SUBMISSIONS)
    assert profile["fiscal_year_end"] == "Sep 26"
    assert profile["business_address"] == "One Apple Park Way, Cupertino, CA 95014"
    assert profile["former_names"] == [{"name": "APPLE COMPUTER INC", "until": "2007-01-04"}]

    filings = parse_filings(SUBMISSIONS)
    assert [f["form"] for f in filings] == ["4", "10-K"]  # newest first
    tenk = filings[1]
    assert tenk["group"] == "periodic"
    assert tenk["url"] == (
        "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm"
    )
    assert form_group("10-K/A") == "periodic" and form_group("SC 13G") == "ownership"


SEC = "https://data.sec.gov"


@respx.mock
def test_fundamentals_endpoints_fetch_once_then_cache(client: TestClient) -> None:
    sub_route = respx.get(f"{SEC}/submissions/CIK0000320193.json").mock(
        return_value=httpx.Response(200, json=SUBMISSIONS)
    )
    facts_route = respx.get(f"{SEC}/api/xbrl/companyfacts/CIK0000320193.json").mock(
        return_value=httpx.Response(200, json=FACTS)
    )

    fin = client.get(f"/v1/securities/{AAPL_ID}/financials", params={"limit": 2})
    assert fin.status_code == 200
    body = fin.json()["data"]
    assert [c["label"] for c in body["columns"]] == ["FY2026", "FY2025"]
    assert body["statements"]["income"][0]["values"] == [120.0, 101.0]

    prof = client.get(f"/v1/securities/{AAPL_ID}/profile").json()["data"]
    assert prof["industry"] == "Electronic Computers" and prof["shares_outstanding"] == 1000.0

    fil = client.get(f"/v1/securities/{AAPL_ID}/filings", params={"group": "periodic"})
    data = fil.json()["data"]
    assert data["total"] == 1 and data["groups"] == {"periodic": 1, "ownership": 1}

    client.get(f"/v1/securities/{AAPL_ID}/financials", params={"period": "quarterly"})
    assert sub_route.call_count == 1 and facts_route.call_count == 1  # served from cache


def test_fundamentals_need_a_cik(client: TestClient) -> None:
    res = client.get(f"/v1/securities/{TCS_ID}/financials")
    assert res.status_code == 404
    assert "No SEC filer" in res.json()["detail"]


@respx.mock
def test_sec_outage_is_a_502(client: TestClient) -> None:
    respx.get(f"{SEC}/api/xbrl/companyfacts/CIK0000320193.json").mock(
        return_value=httpx.Response(503)
    )
    assert client.get(f"/v1/securities/{AAPL_ID}/financials").status_code == 502
