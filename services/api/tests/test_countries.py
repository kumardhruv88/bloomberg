from fastapi.testclient import TestClient


def test_list_countries_with_latest_values(client: TestClient) -> None:
    body = client.get("/v1/countries").json()
    names = [c["name"] for c in body["data"]]
    assert names == ["India", "Norway"]
    india = body["data"][0]
    assert india["latest"]["gdp_growth"] == {"value": 6.5, "year": 2024}
    assert "gdp" in {i["key"] for i in body["indicators"]}


def test_list_filters(client: TestClient) -> None:
    body = client.get("/v1/countries", params={"income": "High income"}).json()
    assert [c["iso3"] for c in body["data"]] == ["NOR"]
    body = client.get("/v1/countries", params={"q": "ind"}).json()
    assert [c["iso3"] for c in body["data"]] == ["IND"]


def test_country_detail_by_iso2_or_iso3(client: TestClient) -> None:
    for code in ("IN", "ind"):
        res = client.get(f"/v1/countries/{code}")
        assert res.status_code == 200
    d = client.get("/v1/countries/IND").json()["data"]
    growth = next(s for s in d["series"] if s["key"] == "gdp_growth")
    assert growth["years"] == [2023, 2024] and growth["values"] == [8.2, 6.5]
    assert d["securities_listed"] == 0  # test securities carry no country
    assert client.get("/v1/countries/XYZ").status_code == 404
