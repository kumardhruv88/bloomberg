from kuber_core.indicators import BY_KEY, INDICATORS
from kuber_ingest.providers import worldbank

COUNTRIES = [
    {"page": 1, "pages": 1},
    [
        {
            "id": "IND",
            "iso2Code": "IN",
            "name": "India",
            "region": {"id": "SAS", "value": "South Asia "},
            "incomeLevel": {"value": "Lower middle income"},
            "lendingType": {"value": "IBRD"},
            "capitalCity": "New Delhi",
            "longitude": "77.225",
            "latitude": "28.6353",
        },
        {
            "id": "WLD",
            "iso2Code": "1W",
            "name": "World",
            "region": {"id": "NA", "value": "Aggregates"},
        },
    ],
]


def test_parse_countries_skips_aggregates() -> None:
    rows = worldbank.parse_countries(COUNTRIES)
    assert [r["iso3"] for r in rows] == ["IND"]
    assert rows[0]["region"] == "South Asia" and rows[0]["latitude"] == 28.6353


def test_parse_indicator_keeps_known_countries_with_values() -> None:
    payload = [
        {"page": 1},
        [
            {"countryiso3code": "IND", "date": "2024", "value": 6.5},
            {"countryiso3code": "IND", "date": "2025", "value": None},
            {"countryiso3code": "WLD", "date": "2024", "value": 2.8},
        ],
    ]
    rows = worldbank.parse_indicator(payload, BY_KEY["gdp_growth"], {"IND"})
    assert rows == [{"iso3": "IND", "indicator": "gdp_growth", "year": 2024, "value": 6.5}]


def test_catalog_keys_unique() -> None:
    assert len({i.key for i in INDICATORS}) == len(INDICATORS)
    assert BY_KEY["rule_of_law"].source == 3
