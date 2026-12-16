"""Dividends per share from SEC XBRL (pure parsing) and the DVD endpoint (SEC mocked)."""

from datetime import date
from typing import Any

import httpx
import respx
from fastapi.testclient import TestClient
from kuber_api.edgar.dividends import dividend_history, growth_rate, streaks, trailing

from tests.conftest import AAPL_ID, SEED

TCS_ID = str(SEED[3]["security_id"])
SEC = "https://data.sec.gov"


def _f(start: str, end: str, val: float, filed: str, form: str = "10-K") -> dict[str, Any]:
    return {"start": start, "end": end, "val": val, "filed": filed, "form": form}


FACTS: dict[str, Any] = {
    "cik": 320193,
    "facts": {
        "us-gaap": {
            "CommonStockDividendsPerShareDeclared": {
                "units": {
                    "USD/shares": [
                        _f("2023-10-01", "2024-09-28", 0.96, "2024-11-01"),
                        _f("2024-09-29", "2025-09-27", 1.00, "2025-11-01"),
                        _f("2025-09-28", "2026-09-26", 1.04, "2026-11-01"),
                        _f("2025-09-28", "2025-12-27", 0.25, "2026-02-01", "10-Q"),
                        _f("2025-12-28", "2026-03-28", 0.26, "2026-05-01", "10-Q"),
                        _f("2026-03-29", "2026-06-27", 0.26, "2026-08-01", "10-Q"),
                        # Nine months year to date: not a quarter.
                        _f("2025-09-28", "2026-06-27", 0.77, "2026-08-01", "10-Q"),
                    ]
                }
            },
            "EarningsPerShareDiluted": {
                "units": {"USD/shares": [_f("2025-09-28", "2026-09-26", 4.16, "2026-11-01")]}
            },
            # Monetary facts so the reporting currency is USD.
            "NetIncomeLoss": {
                "units": {"USD": [_f("2025-09-28", "2026-09-26", 30.0, "2026-11-01")]}
            },
        }
    },
}


def test_history_by_year_and_quarter_with_derived_q4() -> None:
    h = dividend_history(FACTS)
    assert h["currency"] == "USD"
    assert [y["label"] for y in h["annual"]] == ["FY2026", "FY2025", "FY2024"]
    assert h["annual"][0]["dps"] == 1.04 and h["annual"][0]["eps"] == 4.16
    assert h["annual"][1]["eps"] is None
    # Q4 = 1.04 - (0.25 + 0.26 + 0.26)
    assert [q["label"] for q in h["quarterly"]] == ["Sep 2026", "Jun 2026", "Mar 2026", "Dec 2025"]
    assert round(h["quarterly"][0]["dps"], 4) == 0.27


def test_trailing_prefers_four_quarters_and_drops_stale_payers() -> None:
    h = dividend_history(FACTS)
    amount, basis = trailing(h, date(2026, 12, 16))
    assert amount is not None and round(amount, 4) == 1.04 and basis == "last four quarters"
    only_years = {**h, "quarterly": []}
    assert trailing(only_years, date(2026, 12, 16)) == (1.04, "fiscal year FY2026")
    assert trailing(h, date(2029, 1, 1)) == (None, None)


def test_growth_and_streaks() -> None:
    annual = [{"dps": d} for d in (1.21, 1.1, 1.0, 1.0, 1.2)]
    assert round(growth_rate(annual, 1) or 0, 4) == 0.1
    assert growth_rate(annual, 5) is None
    assert streaks(annual) == (2, 3)
    assert streaks([{"dps": 1.0}]) == (0, 0)


@respx.mock
def test_endpoint_reports_yield_payout_and_history(client: TestClient) -> None:
    respx.get(f"{SEC}/api/xbrl/companyfacts/CIK0000320193.json").mock(
        return_value=httpx.Response(200, json=FACTS)
    )
    res = client.get(f"/v1/securities/{AAPL_ID}/dividends")
    assert res.status_code == 200
    d = res.json()["data"]
    assert d["pays"] is True and d["currency"] == "USD"
    assert d["price"] == 105.0  # last seeded close
    assert round(d["yield"], 5) == round(1.04 / 105.0, 5)
    assert round(d["payout"], 4) == 0.25
    assert d["years_of_increases"] == 2 and d["years_without_cut"] == 2
    assert d["annual"][0]["payout"] == 0.25 and d["annual"][1]["payout"] is None
    assert len(d["quarterly"]) == 4


def test_endpoint_needs_an_sec_filer(client: TestClient) -> None:
    res = client.get(f"/v1/securities/{TCS_ID}/dividends")
    assert res.status_code == 404
    assert "No SEC filer" in res.json()["detail"]
