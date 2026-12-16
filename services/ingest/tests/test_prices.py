from datetime import date

from kuber_core import AssetClass, Market
from kuber_core.symbology import make_security_id
from kuber_ingest.jobs import valid_bar
from kuber_ingest.providers import binance, ecb, nse_prices, treasury

BHAV = (
    "TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,XpryDt,"
    "FininstrmActlXpryDt,StrkPric,OptnTp,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,LastPric,"
    "PrvsClsgPric,UndrlygPric,SttlmPric,OpnIntrst,ChngInOpnIntrst,TtlTradgVol,TtlTrfVal\n"
    "2026-12-15,2026-12-15,CM,NSE,STK,2885,INE002A01018,RELIANCE,EQ,,,,,RELIANCE INDUSTRIES LTD,"
    "1285.60,1289.90,1270.30,1271.00,1271.00,1283.70,,1271.01,,,15662739,19990484290.40\n"
    "2026-12-15,2026-12-15,CM,NSE,STK,1,INE0000,SOMEGSEC,GS,,,,,SOME GSEC,"
    "100,100,100,100,100,100,,100,,,10,1000\n"
)

INDICES = (
    "Index Name,Index Date,Open Index Value,High Index Value,Low Index Value,Closing Index Value,"
    "Points Change,Change(%),Volume\n"
    "Nifty 50,15-12-2026,26017.2,26050.2,25815.25,25900.6,-30.9,-.12,267881859\n"
    "Nifty IT,15-12-2026,1,1,1,1,0,0,0\n"
)

ECB = (
    "Date,USD,JPY,GBP,INR,\n2026-12-15,1.0733,173.92,0.83685,91.20,\n2026-01-01,1.0,1.0,1.0,N/A,\n"
)

TREASURY = 'Date,"1 Mo","2 Yr","5 Yr","10 Yr","30 Yr"\n12/15/2026,4.30,4.67,4.66,4.84,5.24\n'


def test_bhavcopy_keeps_equity_series() -> None:
    rows = nse_prices.parse_bhavcopy(BHAV)
    assert len(rows) == 1
    r = rows[0]
    assert r["security_id"] == make_security_id("RELIANCE", AssetClass.EQUITY, Market.IN)
    assert (r["open"], r["close"], r["volume"]) == (1285.60, 1271.00, 15662739.0)
    assert r["date"] == date(2026, 12, 15)


def test_index_file_maps_known_indices() -> None:
    rows = nse_prices.parse_indices(INDICES)
    assert len(rows) == 1
    assert rows[0]["security_id"] == make_security_id("NIFTY", AssetClass.INDEX)
    assert rows[0]["close"] == 25900.6


def test_ecb_derives_crosses_and_skips_missing() -> None:
    rows = ecb.parse(ECB, ["EURUSD", "USDJPY", "USDINR", "GBPUSD"], since=date(2026, 6, 1))
    by = {r["security_id"]: r["close"] for r in rows}
    assert by[make_security_id("EURUSD", AssetClass.FX)] == 1.0733
    assert abs(by[make_security_id("USDINR", AssetClass.FX)] - 91.20 / 1.0733) < 1e-9
    assert abs(by[make_security_id("GBPUSD", AssetClass.FX)] - 1.0733 / 0.83685) < 1e-9
    assert len(rows) == 4  # Jan row excluded by `since`


def test_treasury_tenors() -> None:
    rows = treasury.parse(TREASURY)
    assert {r["close"] for r in rows} == {4.30, 4.67, 4.66, 4.84, 5.24}


def test_binance_skips_forming_candle() -> None:
    closed = [1797292800000, "1", "2", "0.5", "1.5", "10", 1797379199999]
    forming = [4102444800000, "1", "2", "0.5", "1.5", "10", 4102531199999]  # year 2100
    rows = binance.parse("BTCUSD", [closed, forming])
    assert len(rows) == 1
    assert rows[0]["close"] == 1.5


def test_valid_bar() -> None:
    ok = {"open": 10.0, "high": 12.0, "low": 9.0, "close": 11.0}
    assert valid_bar(ok)
    assert not valid_bar({**ok, "high": 10.5})
    assert not valid_bar({**ok, "low": 0.0})
