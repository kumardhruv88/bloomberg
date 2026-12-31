from datetime import date

import pytest
from kuber_api.trading import costs
from kuber_api.trading.markets import MARKETS, market_for

D26, D27 = date(2026, 12, 31), date(2027, 1, 4)


def total(*args: object, **kw: object) -> float:
    return sum(f.amount for f in costs.fees(*args, **kw))  # type: ignore[arg-type]


def test_indian_delivery_round_trip() -> None:
    buy = {f.name: f.amount for f in costs.fees("IN", "buy", "delivery", 100, 1000, D26)}
    assert buy["Securities transaction tax"] == pytest.approx(100)
    assert buy["Stamp duty"] == pytest.approx(15)
    assert buy["GST"] == pytest.approx(0.18 * (3.07 + 0.1))
    assert "Brokerage" not in buy
    sell = {f.name for f in costs.fees("IN", "sell", "delivery", 100, 1000, D26)}
    assert "Depository charge" in sell and "Stamp duty" not in sell


def test_indian_option_tax_is_on_sales_only() -> None:
    names = {f.name for f in costs.fees("IN", "buy", "option", 65, 100, D26)}
    assert "Securities transaction tax" not in names
    sale = {f.name: f.amount for f in costs.fees("IN", "sell", "option", 65, 100, D26)}
    assert sale["Securities transaction tax"] == pytest.approx(9.75)


def test_us_fees_change_on_new_year() -> None:
    assert total("US", "buy", "delivery", 100, 200, D26) == 0
    assert total("US", "sell", "delivery", 100, 200, D26) == pytest.approx(0.42)
    assert total("US", "sell", "delivery", 100, 200, D27) == pytest.approx(0.44)
    # The FINRA fee is capped on very large orders.
    big = {f.name: f.amount for f in costs.fees("US", "sell", "delivery", 1e6, 1, D27)}
    assert big["FINRA fee"] == 9.79


def test_slippage_grows_with_order_size() -> None:
    small = costs.slippage("US", 100, 1e6, 0.02)
    large = costs.slippage("US", 40_000, 1e6, 0.02)
    assert 0.0002 < small < large == pytest.approx(0.0002 + 0.1 * 0.02 * 0.2)


def test_market_lookup() -> None:
    assert market_for("etf", "US") is MARKETS["US"]
    assert market_for("crypto", None) is MARKETS["CRYPTO"]
    assert market_for("equity", "LN") is None
    assert not MARKETS["IN"].paper  # off unless the site owner turns it on
