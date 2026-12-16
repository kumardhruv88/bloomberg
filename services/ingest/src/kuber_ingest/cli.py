"""Command line: `kuber-ingest master` (or `python -m kuber_ingest master`)."""

import argparse
import asyncio
import logging
import sys

from kuber_ingest.jobs import PRICE_SOURCES, load_countries, load_prices, load_security_master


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
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    if args.command == "master":
        results = asyncio.run(load_security_master())
    elif args.command == "prices":
        sources = PRICE_SOURCES if args.source == "all" else (args.source,)
        results = asyncio.run(load_prices(args.days, sources))
    elif args.command == "countries":
        only = tuple(k.strip() for k in args.only.split(",") if k.strip())
        results = asyncio.run(load_countries(args.since, only))
    else:
        return 2
    for source, count in results.items():
        print(f"{source:<10} {'FAILED' if count < 0 else f'{count:>7} rows'}")
    return 1 if any(c < 0 for c in results.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
