"""Company profile and filing index from SEC submissions JSON (pure, no I/O)."""

from __future__ import annotations

from typing import Any

ARCHIVES = "https://www.sec.gov/Archives/edgar/data"

# Filing groups shown as CF tabs. Amendments (/A) belong to their base form's group.
FORM_GROUPS: dict[str, tuple[str, ...]] = {
    "periodic": ("10-K", "10-Q", "20-F", "40-F", "6-K", "10-KT", "11-K"),
    "current": ("8-K",),
    "ownership": ("3", "4", "5", "144", "SC 13D", "SC 13G", "SCHEDULE 13D", "SCHEDULE 13G"),
    "proxy": ("DEF 14A", "DEFA14A", "PRE 14A", "DEFM14A"),
    "registration": ("S-1", "S-3", "S-4", "S-8", "F-1", "F-3", "424B2", "424B3", "424B5", "FWP"),
}


def form_group(form: str) -> str:
    base = form.removesuffix("/A")
    for group, forms in FORM_GROUPS.items():
        if base in forms:
            return group
    return "other"


def filing_url(cik: int, accession: str, document: str) -> str:
    folder = f"{ARCHIVES}/{cik}/{accession.replace('-', '')}"
    return f"{folder}/{document}" if document else f"{folder}/{accession}-index.htm"


def parse_filings(sub: dict[str, Any]) -> list[dict[str, Any]]:
    """Recent filings (newest first) from the submissions 'recent' block (≈ last 1,000)."""
    cik = int(sub["cik"])
    recent: dict[str, list[Any]] = sub.get("filings", {}).get("recent", {})
    forms = recent.get("form", [])
    out: list[dict[str, Any]] = []
    for i, form in enumerate(forms):

        def get(key: str, i: int = i) -> Any:
            col = recent.get(key, [])
            return col[i] if i < len(col) else None

        accession = get("accessionNumber") or ""
        document = get("primaryDocument") or ""
        out.append(
            {
                "form": form,
                "group": form_group(form),
                "filing_date": get("filingDate"),
                "report_date": get("reportDate") or None,
                "accession": accession,
                "description": get("primaryDocDescription") or form,
                "items": get("items") or None,
                "size": get("size"),
                "url": filing_url(cik, accession, document),
                "index_url": filing_url(cik, accession, ""),
            }
        )
    out.sort(key=lambda f: (f["filing_date"] or "", f["accession"]), reverse=True)
    return out


def _address(a: dict[str, Any] | None) -> str | None:
    if not a:
        return None

    def tidy(p: str | None) -> str | None:
        return p.strip().title() if p and p.isupper() else p

    region = " ".join(p for p in (a.get("stateOrCountryDescription"), a.get("zipCode")) if p)
    parts = [tidy(a.get("street1")), tidy(a.get("street2")), tidy(a.get("city")), region]
    text = ", ".join(p for p in parts if p)
    return text or None


def parse_profile(sub: dict[str, Any]) -> dict[str, Any]:
    fye = sub.get("fiscalYearEnd") or ""
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    fiscal_year_end = f"{months[int(fye[:2]) - 1]} {int(fye[2:])}" if len(fye) == 4 else None
    return {
        "cik": int(sub["cik"]),
        "legal_name": sub.get("name"),
        "sic": sub.get("sic") or None,
        "industry": sub.get("sicDescription") or None,
        "category": sub.get("category") or None,
        "fiscal_year_end": fiscal_year_end,
        "state_of_incorporation": sub.get("stateOfIncorporationDescription")
        or sub.get("stateOfIncorporation")
        or None,
        "ein": sub.get("ein") or None,
        "phone": sub.get("phone") or None,
        "website": sub.get("website") or None,
        "business_address": _address(sub.get("addresses", {}).get("business")),
        "exchanges": [e for e in sub.get("exchanges", []) if e],
        "tickers": [t for t in sub.get("tickers", []) if t],
        "former_names": [
            {"name": f.get("name"), "until": (f.get("to") or "")[:10] or None}
            for f in sub.get("formerNames", [])
        ],
    }
