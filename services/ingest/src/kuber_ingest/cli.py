"""Command line: `kuber-ingest master` (or `python -m kuber_ingest master`)."""

import argparse
import asyncio
import logging
import sys

from kuber_ingest.jobs import (
    PRICE_SOURCES,
    TWELVEDATA_SETS,
    SymbolResult,
    load_countries,
    load_housing,
    load_imf,
    load_prices,
    load_security_master,
    load_twelvedata,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="kuber-ingest", description="KUBER data ingestion")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("master", help="Refresh the security master (SEC, NSE, reference)")
    prices = sub.add_parser("prices", help="Load daily bars from keyless providers")
    prices.add_argument("--days", type=int, default=365, help="Lookback window (default 365)")
    prices.add_argument(
        "--source", choices=[*PRICE_SOURCES, "all"], default="all", help="Provider group"
    )
    ctry = sub.add_parser("countries", help="Countries + indicators from the World Bank (slow)")
    ctry.add_argument("--since", type=int, default=2000, help="First year (default 2000)")
    ctry.add_argument("--only", default="", help="Comma-separated indicator keys to refresh")
    sub.add_parser("imf", help="IMF World Economic Outlook history + projections (DataMapper)")
    sub.add_parser("housing", help="BIS residential property prices via FRED (needs key)")
    td = sub.add_parser(
        "twelvedata", help="Daily bars from Twelve Data: country/US ETFs, US stocks, gold"
    )
    td.add_argument("--set", choices=[*TWELVEDATA_SETS, "all"], default="all", help="Symbol set")
    td.add_argument("--full", action="store_true", help="Re-download full history (~5000 bars)")
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    logging.getLogger("httpx").setLevel(logging.WARNING)  # request lines are noise
    if args.command == "master":
        results = asyncio.run(load_security_master())
    elif args.command == "prices":
        sources = PRICE_SOURCES if args.source == "all" else (args.source,)
        results = asyncio.run(load_prices(args.days, sources))
    elif args.command == "countries":
        only = tuple(k.strip() for k in args.only.split(",") if k.strip())
        results = asyncio.run(load_countries(args.since, only))
    elif args.command == "imf":
        results = asyncio.run(load_imf())
    elif args.command == "housing":
        results = asyncio.run(load_housing())
        if not results:
            print("housing skipped: FRED_API_KEY is not set")
            return 1
    elif args.command == "twelvedata":
        sets = TWELVEDATA_SETS if args.set == "all" else (args.set,)
        symbols, ok = asyncio.run(load_twelvedata(sets, full=args.full))
        _print_symbols(symbols)
        return 0 if ok else 1
    else:
        return 2
    for source, count in results.items():
        print(f"{source:<10} {'FAILED' if count < 0 else f'{count:>7} rows'}")
    return 1 if any(c < 0 for c in results.values()) else 0


def _print_symbols(results: list[SymbolResult]) -> None:
    print(f"{'symbol':<8} {'bars':>6}  {'first':<10}  {'last':<10}  error")
    for r in results:
        first, last = r.first or "", r.last or ""
        print(f"{r.symbol:<8} {r.bars:>6}  {first!s:<10}  {last!s:<10}  {r.error or ''}")
    failed = sum(1 for r in results if r.error)
    print(f"{len(results)} symbols, {sum(r.bars for r in results)} bars, {failed} failed")


if __name__ == "__main__":
    sys.exit(main())
