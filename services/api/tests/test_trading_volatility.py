import json
import math
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from kuber_api.routers.trading import RANKING_TEST
from kuber_api.trading.bars import Bar
from kuber_api.trading.volatility import forecast, har_vol, model

REPORT = Path(__file__).resolve().parents[2] / "ml" / "report.json"


def _bars(step: float, n: int = 120) -> list[Bar]:
    out, price = [], 100.0
    for i in range(n):
        close = price * math.exp(step if i % 2 else -step)
        # Real sessions range beyond their open and close.
        hi, lo = max(price, close) * (1 + step), min(price, close) * (1 - step)
        out.append(Bar(date(2026, 1, 1) + timedelta(days=i), price, hi, lo, close, 1.0))
        price = close
    return out


def test_forecast_rises_with_recent_volatility_and_stays_sane() -> None:
    calm, wild = har_vol(_bars(0.005)), har_vol(_bars(0.03))
    assert calm and wild and 0.02 < calm < 0.25 < wild < 1.0
    jump = _bars(0.005) + _bars(0.05, 5)
    assert (har_vol(jump) or 0) > calm


def test_the_model_is_used_only_where_it_was_tested() -> None:
    bars = _bars(0.01)
    assert (forecast(bars, "US") or (0, ""))[1] == "trained model"
    assert (forecast(bars, "IN") or (0, ""))[1] == "moving average"
    assert har_vol(bars[:40]) is None and forecast(bars[:5], "US") is None


def test_published_results_match_the_training_report(client: TestClient) -> None:
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    assert model()["tested"]["funds"] == report["volatility"]["funds"]
    assert not report["ranking"]["ships"]
    for name, key in (("fixed rules", "fixed"), ("ridge", "ridge"), ("LightGBM", "lightgbm")):
        published = RANKING_TEST["excess_per_year"][name]  # type: ignore[index]
        assert published == pytest.approx(report["ranking"][key]["excess_per_year"])
    assert client.get("/v1/trading/models").json()["data"]["volatility"]["horizon"] == 21
