from datetime import date

import pytest
from kuber_core.comtrade import EU27, HS_CHAPTERS, partner, reporter_code
from kuber_core.housing import BIS_ISO2, cagr, housing_stats, nominal_id, real_id, series_stats
from kuber_core.imf import is_forecast, to_iso3, vintage_label, vintage_year


def test_cagr() -> None:
    assert cagr(200.0, 100.0, 10) == pytest.approx(7.177, abs=1e-3)  # 2^(1/10) - 1
    assert cagr(100.0, 100.0, 5) == 0
    assert cagr(100.0, None, 5) is None
    assert cagr(100.0, 0.0, 5) is None


def test_series_stats_matches_same_quarter() -> None:
    dates = [
        date(2016, 4, 1),
        date(2021, 4, 1),
        date(2025, 4, 1),
        date(2026, 1, 1),
        date(2026, 4, 1),
    ]
    values: list[float | None] = [50.0, 80.0, 100.0, 105.0, 110.0]
    s = series_stats(dates, values)
    assert s["latest"] == 110.0 and s["date"] == "2026-04-01"
    assert s["yoy"] == pytest.approx(10.0)
    assert s["cagr_5y"] == pytest.approx(((110 / 80) ** 0.2 - 1) * 100, abs=1e-3)
    assert s["cagr_10y"] == pytest.approx(((110 / 50) ** 0.1 - 1) * 100, abs=1e-3)
    # A missing base quarter gives None, never a mismatched comparison.
    gap = series_stats([date(2025, 1, 1), date(2026, 4, 1)], [100.0, 110.0])
    assert gap["yoy"] is None and gap["cagr_5y"] is None
    assert series_stats([], [])["latest"] is None


def test_housing_stats_spark() -> None:
    dates = [date(2000 + i // 4, 1 + 3 * (i % 4), 1) for i in range(60)]
    nominal: list[float | None] = [100.0 + i for i in range(60)]
    real: list[float | None] = [None] * 60
    h = housing_stats(dates, nominal, real, spark_quarters=8)
    assert len(h["spark_dates"]) == 8 and h["spark_nominal"][-1] == 159.0
    assert h["real"] is None and h["real_yoy"] is None
    assert h["nominal_yoy"] == pytest.approx((159 / 155 - 1) * 100, abs=1e-3)


def test_bis_ids() -> None:
    assert nominal_id("in") == "QINN628BIS" and real_id("GB") == "QGBR628BIS"
    assert len(BIS_ISO2) == 58 and len(set(BIS_ISO2)) == 58


def test_imf_rules() -> None:
    assert vintage_label("World Economic Outlook (October 2026)") == "October 2026"
    assert vintage_label("WEO") is None and vintage_label(None) is None
    assert vintage_year("October 2026") == 2026 and vintage_year(None) is None
    assert is_forecast(2026, 2026, 2030) and not is_forecast(2025, 2026, 2030)
    assert is_forecast(2027, None, 2027) and not is_forecast(2026, None, 2027)
    assert to_iso3("UVK") == "XKX" and to_iso3("IND") == "IND"


def test_comtrade_codes() -> None:
    assert reporter_code("ind") == 699 and reporter_code("USA") == 842
    assert reporter_code("TWN") == 490 and reporter_code("XXX") is None
    assert partner(156) == ("CHN", "China") and partner(840)[0] == "USA"
    assert partner(899) == (None, "Areas, nes") and partner(12345) == (None, "Area 12345")
    assert len(EU27) == 27 and "GBR" not in EU27
    assert len(HS_CHAPTERS) == 97 and "77" not in HS_CHAPTERS
