"""MGMT: insiders from SEC Forms 3/4/5 (pure parsing) and the endpoint (SEC mocked)."""

from datetime import date
from typing import Any

import httpx
import respx
from fastapi.testclient import TestClient
from kuber_api.edgar.management import build_roster, display_name, parse_ownership, xml_url

from tests.conftest import AAPL_ID
from tests.test_edgar import SUBMISSIONS


def _form(owners: str, period: str = "2026-12-08") -> str:
    return (
        '<?xml version="1.0"?><ownershipDocument>'
        f"<periodOfReport>{period}</periodOfReport>{owners}</ownershipDocument>"
    )


def _owner(cik: str, name: str, rel: str) -> str:
    return (
        f"<reportingOwner><reportingOwnerId><rptOwnerCik>{cik}</rptOwnerCik>"
        f"<rptOwnerName>{name}</rptOwnerName></reportingOwnerId>"
        f"<reportingOwnerRelationship>{rel}</reportingOwnerRelationship></reportingOwner>"
    )


CEO = _owner(
    "0001214156",
    "COOK TIMOTHY D",
    "<isDirector>1</isDirector><isOfficer>1</isOfficer>"
    "<officerTitle>Chief Executive Officer</officerTitle>",
)
SVP = _owner(
    "0001",
    "O'BRIEN DEIRDRE",
    "<isOfficer>true</isOfficer><officerTitle>Senior Vice President</officerTitle>",
)
CFO = _owner(
    "0002", "PAREKH KEVAN", "<isOfficer>1</isOfficer><officerTitle>SVP, CFO</officerTitle>"
)
DIRECTOR = _owner("0003", "LEVINSON ARTHUR D", "<isDirector>1</isDirector>")
FUND = _owner("0004", "Vanguard Group Inc", "<isTenPercentOwner>1</isTenPercentOwner>")


def test_xml_url_drops_the_rendering_folder() -> None:
    url = "https://www.sec.gov/Archives/edgar/data/320193/000114036126047716/xslF345X06/form4.xml"
    assert xml_url(url).endswith("/000114036126047716/form4.xml")


def test_parse_ownership_reads_owners_and_rejects_dtds() -> None:
    parsed = parse_ownership(_form(CEO + DIRECTOR))
    assert parsed is not None and parsed["period"] == "2026-12-08"
    ceo = parsed["owners"][0]
    assert ceo["cik"] == "1214156" and ceo["officer"] and ceo["director"]
    assert ceo["title"] == "Chief Executive Officer"
    assert parse_ownership("<!DOCTYPE x [<!ENTITY a 'b'>]><x/>") is None
    assert parse_ownership("not xml") is None


def test_names_read_naturally() -> None:
    assert display_name("COOK TIMOTHY D") == "Timothy D Cook"
    assert display_name("O'BRIEN DEIRDRE") == "Deirdre O'Brien"
    assert display_name("Vanguard Group Inc") == "Vanguard Group Inc"


def test_roster_ranks_officers_and_drops_people_who_left() -> None:
    filings: list[tuple[str, dict[str, Any]]] = [
        ("2026-12-10", parse_ownership(_form(SVP + CFO + DIRECTOR + FUND)) or {}),
        ("2026-11-01", parse_ownership(_form(CEO)) or {}),
        ("2026-12-01", parse_ownership(_form(CEO)) or {}),
        (
            "2023-01-05",
            parse_ownership(_form(_owner("0009", "GONE ALEX", "<isDirector>1</isDirector>"))) or {},
        ),
    ]
    roster = build_roster(filings, date(2026, 12, 16))
    names = [p["name"] for p in roster]
    assert names == [
        "Timothy D Cook",  # CEO
        "Kevan Parekh",  # CFO ranks above a senior vice president
        "Deirdre O'Brien",
        "Arthur D Levinson",
        "Vanguard Group Inc",
    ]
    assert roster[0]["filings"] == 2 and roster[0]["last_filed"] == "2026-12-01"


SEC = "https://data.sec.gov"


@respx.mock
def test_management_endpoint(client: TestClient) -> None:
    sub = {**SUBMISSIONS, "filings": {"recent": {**SUBMISSIONS["filings"]["recent"]}}}
    recent = sub["filings"]["recent"]
    recent["form"] = ["DEF 14A", "4"]
    recent["primaryDocument"] = ["proxy.htm", "xslF345X06/form4.xml"]
    respx.get(f"{SEC}/submissions/CIK0000320193.json").mock(
        return_value=httpx.Response(200, json=sub)
    )
    form = respx.get(
        "https://www.sec.gov/Archives/edgar/data/320193/000114036126047716/form4.xml"
    ).mock(return_value=httpx.Response(200, text=_form(CEO + DIRECTOR + FUND)))

    res = client.get(f"/v1/securities/{AAPL_ID}/management")
    assert res.status_code == 200
    d = res.json()["data"]
    assert [p["name"] for p in d["officers"]] == ["Timothy D Cook"]
    assert [p["name"] for p in d["directors"]] == ["Arthur D Levinson"]
    assert [p["name"] for p in d["owners"]] == ["Vanguard Group Inc"]
    assert d["filings_read"] == 1 and d["proxy_url"].endswith("/proxy.htm")
    client.get(f"/v1/securities/{AAPL_ID}/management")
    assert form.call_count == 1  # roster cached
