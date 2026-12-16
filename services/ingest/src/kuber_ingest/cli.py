"""Command line: `kuber-ingest master` (or `python -m kuber_ingest master`)."""

import argparse
import asyncio
import logging
import sys

from kuber_ingest.jobs import load_security_master


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="kuber-ingest", description="KUBER data ingestion")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("master", help="Refresh the security master (SEC, NSE, reference)")
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    if args.command == "master":
        results = asyncio.run(load_security_master())
        for source, count in results.items():
            print(f"{source:<10} {'FAILED' if count < 0 else f'{count:>6} rows'}")
        return 1 if any(c < 0 for c in results.values()) else 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
