from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from kuber_core import AssetClass, Bar, DataMeta, Envelope, Market, Quote, Security
from pydantic import ValidationError


def test_security_valid_and_display() -> None:
    sec = Security(
        security_id="KUBAAAAAAAA2",
        ticker="AAPL",
        market=Market.US,
        asset_class=AssetClass.EQUITY,
        name="Apple Inc",
        currency="USD",
        figi="BBG000B9XRY4",
        isin="US0378331005",
    )
    assert sec.display == "AAPL US"


@pytest.mark.parametrize("bad_id", ["AAPL", "KUB123", "kubaaaaaaaa2", "KUBAAAAAAAA1"])
def test_security_rejects_bad_ids(bad_id: str) -> None:
    with pytest.raises(ValidationError):
        Security(
            security_id=bad_id,
            ticker="X",
            asset_class=AssetClass.EQUITY,
            name="X",
            currency="USD",
        )


def test_quote_change() -> None:
    q = Quote(
        security_id="KUBAAAAAAAA2",
        last=Decimal("110"),
        prev_close=Decimal("100"),
        ts=datetime.now(UTC),
    )
    assert q.change == Decimal("10")
    assert q.change_pct == Decimal("0.1")


def test_quote_change_without_prev_close() -> None:
    q = Quote(security_id="KUBAAAAAAAA2", last=Decimal("1"), ts=datetime.now(UTC))
    assert q.change is None
    assert q.change_pct is None


def _bar(**overrides: object) -> Bar:
    base: dict[str, object] = {
        "security_id": "KUBAAAAAAAA2",
        "ts": date(2026, 12, 15),
        "open": Decimal("10"),
        "high": Decimal("12"),
        "low": Decimal("9"),
        "close": Decimal("11"),
        "volume": 1000,
        "source": "test",
    }
    base.update(overrides)
    return Bar.model_validate(base)


def test_bar_valid() -> None:
    assert _bar().close == Decimal("11")


@pytest.mark.parametrize(
    "overrides",
    [
        {"high": Decimal("10.5")},  # high < close
        {"low": Decimal("10.5")},  # low > open
        {"volume": -1},
        {"open": Decimal("0")},
    ],
)
def test_bar_rejects_inconsistent(overrides: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        _bar(**overrides)


def test_envelope_generic() -> None:
    env = Envelope[int](data=5, meta=DataMeta(source="SEC EDGAR", as_of=datetime.now(UTC)))
    assert env.data == 5
    assert env.meta.delay_sec == 0
