from fastapi.testclient import TestClient
from kuber_api.main import create_app

client = TestClient(create_app(), raise_server_exceptions=False)


def test_health_ok() -> None:
    res = client.get("/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["version"] == "0.1.0"


def test_not_found_is_problem_json() -> None:
    res = client.get("/v1/does-not-exist")
    assert res.status_code == 404
    assert res.headers["content-type"].startswith("application/problem+json")
    assert res.json()["status"] == 404


def test_openapi_served() -> None:
    res = client.get("/v1/openapi.json")
    assert res.status_code == 200
    assert res.json()["info"]["title"] == "KUBER API"


def test_cors_allows_local_web() -> None:
    res = client.options(
        "/v1/health",
        headers={"Origin": "http://localhost:8732", "Access-Control-Request-Method": "GET"},
    )
    assert res.headers.get("access-control-allow-origin") == "http://localhost:8732"
