# Contributing to KUBER

Thanks for looking. Bug reports, data fixes, new terminal functions and documentation all help.

## Set up

Follow [Run it locally](README.md#run-it-locally). The terminal also runs without the API or any keys: it
falls back to built-in sample data, which is enough for most interface work.

## Good places to start

- **A terminal function.** Add a row to `packages/core-ts/src/functions.ts`, a view in
  `apps/web/features/terminal/functions/`, then register it in `function-view.tsx` and `available.ts`.
  Tests check that the three agree.
- **A market.** Hours, taxes and settlement rules live in the API's `trading` package. Link an official source.
- **A gap in the [terminal audit](docs/23-terminal-audit.md).**

For anything large, open an issue first so we can agree on the approach.

## Before you open a pull request

```bash
npm run format:check
npx turbo run typecheck test build
ruff format --check py services scripts && ruff check py services scripts
mypy py/kuber_core/src services/api/src services/ingest/src
pytest -q py services
```

## Rules that keep KUBER trustworthy

- Every number shows its source and date. If data is missing, say so; never fill the gap with a guess.
- Trading views are computed in code. The AI may explain or lower a view, never raise one.
- Data must be free to use. Check the licence and note it in [docs/06](docs/06-data-sources.md).
- Never commit keys. `.env` is ignored, and CI scans for secrets.

## Security

Please do not open a public issue for a vulnerability. Use **Security → Report a vulnerability**
on GitHub. If you do not see that option, open an issue that asks for a private contact, without details.
