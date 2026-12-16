"""Officers, directors and large holders from SEC ownership filings (Forms 3, 4 and 5).

Every insider files these under the company's CIK, and each one states the filer's
relationship to the company: officer (with title), director or 10% owner. Collecting the
recent ones gives a current roster from official, keyless data. It lists insiders who file,
which covers the executive officers and the board, but not every manager.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from datetime import date
from typing import Any

OWNERSHIP_FORMS = {"3", "4", "5", "3/A", "4/A", "5/A"}
XSL_SEGMENT = re.compile(r"/xsl[^/]+/")

# Order officers by how senior a title reads; earlier patterns rank first.
TITLE_RANK: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.I)
    for p in (
        r"\b(chief executive|ceo)\b",
        r"(?<!vice )\bpresident\b",
        r"\b(chief financial|cfo)\b",
        r"\b(chief operating|coo)\b",
        r"\bchief\b|\bc[a-z]o\b",
        r"\b(executive|senior) vice president|\bevp\b|\bsvp\b",
        r"\bvice president|\bvp\b",
        r"\b(general counsel|secretary|treasurer|controller|accounting officer)\b",
    )
)


def xml_url(document_url: str) -> str:
    """The raw XML of an ownership filing: EDGAR's primary document is an XSL-rendered view."""
    return XSL_SEGMENT.sub("/", document_url, count=1)


def _text(el: ET.Element | None, path: str) -> str | None:
    found = el.find(path) if el is not None else None
    value = (found.text or "").strip() if found is not None else ""
    return value or None


def _flag(el: ET.Element | None, path: str) -> bool:
    return (_text(el, path) or "").lower() in ("1", "true")


def parse_ownership(xml: str) -> dict[str, Any] | None:
    """Reporting owners and the period of one Form 3/4/5. None when the XML is unusable."""
    # Ownership XML never declares a DTD; refusing one rules out entity tricks.
    if "<!DOCTYPE" in xml[:2000] or "<!ENTITY" in xml[:2000]:
        return None
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return None
    owners = []
    for ro in root.findall("reportingOwner"):
        cik = _text(ro, "reportingOwnerId/rptOwnerCik")
        name = _text(ro, "reportingOwnerId/rptOwnerName")
        rel = ro.find("reportingOwnerRelationship")
        if not cik or not name or rel is None:
            continue
        owners.append(
            {
                "cik": cik.lstrip("0") or "0",
                "name": name,
                "director": _flag(rel, "isDirector"),
                "officer": _flag(rel, "isOfficer"),
                "ten_percent": _flag(rel, "isTenPercentOwner"),
                "title": _text(rel, "officerTitle"),
                "other": _text(rel, "otherText"),
            }
        )
    return {"period": _text(root, "periodOfReport"), "owners": owners}


def display_name(name: str) -> str:
    """SEC files names as 'COOK TIMOTHY D'; show 'Timothy D Cook'. Entities stay as filed."""
    if re.search(
        r"\b(inc|llc|lp|ltd|corp|trust|fund|holdings|group|plc|n\.?v|s\.?a)\b", name, re.I
    ):
        return name
    parts = [_cap(p) for p in name.replace(",", " ").split()]
    return " ".join([*parts[1:], parts[0]]) if len(parts) > 1 else (parts[0] if parts else name)


def _cap(word: str) -> str:
    """'O'BRIEN' -> "O'Brien", 'SMITH-JONES' -> 'Smith-Jones'; mixed case is kept as filed."""
    if not (word.isupper() or word.islower()):
        return word
    return re.sub(r"[A-Za-z]+", lambda m: m.group(0).capitalize(), word)


def _rank(person: dict[str, Any]) -> tuple[int, int, str]:
    if person["officer"]:
        title = person["title"] or ""
        tier = next((i for i, p in enumerate(TITLE_RANK) if p.search(title)), len(TITLE_RANK))
        return (0, tier, person["name"])
    if person["director"]:
        return (1, 0, person["name"])
    return (2, 0, person["name"])


def build_roster(filings: list[tuple[str, dict[str, Any]]], today: date) -> list[dict[str, Any]]:
    """One row per person from (filing date, parsed filing) pairs, latest relationship wins.

    People whose last filing is over two years old are dropped: they have most likely left.
    """
    people: dict[str, dict[str, Any]] = {}
    for filed, parsed in sorted(filings, key=lambda f: f[0]):
        for o in parsed["owners"]:
            prev = people.get(o["cik"])
            people[o["cik"]] = {
                **o,
                "name": display_name(o["name"]),
                "title": o["title"] or (prev or {}).get("title"),
                "last_filed": filed,
                "filings": (prev or {}).get("filings", 0) + 1,
            }
    cutoff = date(today.year - 2, today.month, min(today.day, 28)).isoformat()
    roster = [p for p in people.values() if p["last_filed"] >= cutoff]
    return sorted(roster, key=_rank)
