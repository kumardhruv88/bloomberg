# 25. Deployment on free services

KUBER runs at zero cost on four free tiers. The website goes on Vercel, as planned. The API does
not, for the reasons in section 2.

**Live now:**

| Part    | URL                                                                         |
| ------- | --------------------------------------------------------------------------- |
| Website | <https://kuber-gilt.vercel.app> (Vercel project `kuber`, root `apps/web`)    |
| API     | <https://kuber-api-eyk6.onrender.com/v1/health> (Render, Docker, Singapore) |
| Docs    | <https://kuber-api-eyk6.onrender.com/docs> (OpenAPI)                        |
| Data    | Neon Postgres, Singapore: 1.2 M daily bars, 251,740 indicator values, 10,355 securities |

```
 Browser ──► Vercel (Next.js site + /terminal)            free Hobby plan
    │
    ├──────► Render web service (FastAPI, Docker)          free instance, 512 MB
    │            │
    │            └──► Neon Postgres (prices, countries…)   free, 0.5 GB
    │            └──► Groq / Gemini / SEC / FRED / …       free keys
    │
    └──────► Gemini Live (voice, ephemeral token from API) free key

 GitHub Actions ──► daily price refresh into Neon, keep-warm ping to Render
```

## 1. What runs where

| Part                | Host           | Free-tier limits that matter                                       |
| ------------------- | -------------- | ------------------------------------------------------------------ |
| `apps/web`          | Vercel Hobby   | Non-commercial use; 100 GB bandwidth a month                       |
| `services/api`      | Render free    | Sleeps after 15 min idle (about 1 min to wake); 750 hours a month  |
| Database            | Neon free      | 0.5 GB storage; compute sleeps when idle and wakes in about 1 s    |
| `services/ingest`   | GitHub Actions | Free minutes on public repos; schedules pause after 60 idle days   |
| AI                  | Groq, Gemini   | Per-model tokens per minute; the gateway spreads load (docs/24)    |

The local database is about 193 MB in SQLite: 1.2 million daily bars from 2007, 250,000 country
indicator values and 10,000 securities. In Postgres it should take about 250–300 MB, which fits
under Neon's 0.5 GB. If it ever grows past that, delete bars older than ten years first.

## 2. Why the API is not on Vercel too

Vercel can run Python functions, but this API is a poor fit for them:

- **Long AI calls.** Ask KUBER and the advisor take 20–45 s and stream progress over SSE. Serverless
  functions bill and time out by duration. A long-lived container does not.
- **Shared state.** The LLM gateway keeps circuit breakers, token budgets and the response cache in
  memory, and the rate limiter counts per client. Every new serverless instance would start these
  from zero.
- **Monorepo packaging.** The API depends on the local `py/kuber_core` package. A Docker build
  installs it cleanly; Vercel's Python builder expects a single `requirements.txt` project.

Render's free instance sleeps when idle. The GitHub Actions ping (section 6) can keep it awake.
The 750 free hours a month are shared by every free service in a Render workspace, so the ping
only runs from 03:00 to 17:00 UTC (08:30 to 22:30 in India), and only once `API_URL` is set. Leave
`API_URL` unset if other free services share the workspace; the first visit after a quiet spell
then takes about a minute while the API wakes.

## 3. Database: Neon

1. Sign up at <https://neon.tech> (GitHub login works). Create a project named `kuber`. Pick the
   region nearest your Render region (Singapore for India).
2. Open **Connection details** and copy the connection string. It looks like
   `postgresql://user:password@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`.
   `kuber_core.db.async_url` accepts it exactly as Neon gives it.
3. From the repo root, copy your local data across. This is a one-off and takes 10–20 minutes:

   ```bash
   .venv/Scripts/activate            # Windows Git Bash; use source .venv/bin/activate elsewhere
   pip install "asyncpg>=0.30"
   python scripts/copy_sqlite_to_postgres.py "postgresql://…neon.tech/neondb?sslmode=require"
   ```

   The script creates the tables and upserts every row, so it is safe to run again. The two cache
   tables are skipped because the API refills them. The RAG tables (`rag_documents`, `rag_chunks`)
   are created by the API at startup and fill on demand. Keep the URL in `.env` as
   `DEPLOY_DATABASE_URL` so it is not mistaken for the local database.

## 4. API: Render

1. Sign up at <https://render.com> with GitHub and allow access to the `bloomberg` repository.
2. **New → Blueprint**, then pick the repository. Render reads `render.yaml`: one free Docker web
   service named `kuber-api`, built from `services/api/Dockerfile`.
3. Render asks for each secret. Paste the values from your local `.env`:

   | Variable                  | Value                                                         |
   | ------------------------- | ------------------------------------------------------------- |
   | `DATABASE_URL`            | The Neon connection string                                    |
   | `KUBER_CORS_ORIGINS`      | `["https://YOUR-PROJECT.vercel.app"]` (fill in after step 5)  |
   | `KUBER_CORS_ORIGIN_REGEX` | Optional: `https://YOUR-PROJECT-[a-z0-9-]+\.vercel\.app`       |
   | `SEC_USER_AGENT`          | `KUBER/0.1 your-email@example.com` (SEC requires a contact)   |
   | `GROQ_API_KEY`, `GEMINI_API_KEY`, `FRED_API_KEY`, `FINNHUB_API_KEY`, `NEWSDATA_API_KEY`, `TWELVEDATA_API_KEY` | From `.env` |
   | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Optional, recommended: a third free model provider (below) |
   | `TAVILY_API_KEY`          | Optional, recommended: 1,000 free web searches a month (app.tavily.com) |
   | `KUBER_INDIA_PAPER_TRADING`, `KUBER_INDIA_PRICE_LAG_DAYS` | Leave unset. Read [docs/26, section 12](26-trading-research.md#12-legal-limits) and take legal advice first |
   | `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | Optional: AI traces in Langfuse (free project at cloud.langfuse.com → Settings → API keys) |
   | `KUBER_ADMIN_TOKEN`       | Optional: a long random string; unlocks question text in `/v1/ai/traces` |

4. Wait for the first deploy, then open `https://<your-service>.onrender.com/v1/health` (ours is
   `kuber-api-eyk6`). It should return JSON with `"status": "ok"`. Interactive API docs are at
   `/docs`.

### A free Cloudflare key

1. Sign up at <https://dash.cloudflare.com>. No card is needed.
2. Open **Workers AI**, then **Use REST API**.
3. Choose **Create a Workers AI API Token**, create it, and copy the token. It is shown once.
4. Copy the **Account ID** from the same page.
5. Put both in `.env` and on Render: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The gateway
   adds the models by itself after a restart; check `/v1/ai/status`.

The free allowance is 10,000 "neurons" a day and resets at 00:00 UTC.

## 5. Website: Vercel

1. Sign up at <https://vercel.com> with GitHub. **Add New → Project**, then import `bloomberg`.
2. Set **Root Directory** to `apps/web`. Vercel detects Next.js and the npm workspace, and installs
   from the root lockfile so `@kuber/core` and `@kuber/ui` build with the app. Leave the build and
   install commands at their defaults.
3. Add one environment variable for Production and Preview:
   `NEXT_PUBLIC_API_URL = https://kuber-api-eyk6.onrender.com/v1`.
4. Deploy. Copy the production URL back into `KUBER_CORS_ORIGINS` on Render (step 4.3). Render
   redeploys on its own.

Every push to `main` now redeploys both: Vercel builds the site, and Render rebuilds the API when
`services/api` or `py/kuber_core` changed.

## 6. Scheduled jobs: GitHub Actions

`.github/workflows/data.yml` holds three schedules:

- **Daily, Tuesday to Saturday, 01:30 UTC.** `kuber-ingest prices --days 7` and `twelvedata`.
- **Weekly, Sunday, 03:00 UTC.** The security master, IMF outlook and house prices.
- **Every 14 minutes, 03:00 to 17:00 UTC.** A health ping that keeps the Render instance awake.

To turn them on, open the repo's **Settings → Secrets and variables → Actions** on GitHub:

- **Secrets:** `DATABASE_URL`, `SEC_USER_AGENT`, `TWELVEDATA_API_KEY`, `FRED_API_KEY`.
- **Variables:** `API_URL = https://kuber-api-eyk6.onrender.com`.

Without them, each job logs that it skipped and exits cleanly. Run a job by hand from the
**Actions** tab with **Run workflow**. NSE sometimes blocks cloud IP addresses. If the Indian part
of the daily job fails, run `kuber-ingest prices --source nse` from your own machine against the
Neon URL.

`.github/workflows/evals.yml` grades Ask KUBER on the golden question set every **Monday at
04:30 UTC** against the public API, and on demand from **Run workflow** (pick another API URL or a
few categories). It needs no secrets; add `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` as
secrets to attach each case's pass or fail to its trace in Langfuse. A run keeps the free Render
instance awake for about ten minutes and spends a few dozen free model calls.

## 7. Check the deployment

1. `GET /v1/health` on Render returns OK.
2. The site's status bar no longer says sample data.
3. `/terminal`: run `AAPL US Equity DES`, `NIFTY Index GP`, `IND WEO`, `ASK what moved markets?`.
4. `GET /v1/ai/status` lists the models and their circuit-breaker state.
5. The browser console shows no CORS errors. If it does, the site's exact origin is missing from
   `KUBER_CORS_ORIGINS`, or does not match `KUBER_CORS_ORIGIN_REGEX`.
6. `/ask`: a typed question answers with sources; **Advisor** mode streams the team's progress and
   a report; **Talk** mode connects (needs a microphone and `GEMINI_API_KEY`).
7. `GET /v1/rag/status` counts indexed filings and news. The first question about a US company
   indexes its latest 10-K and 10-Q in a few seconds.

## 8. What the repository holds

The repository is limited to what builds, tests or deploys KUBER, plus the design docs:

- **Source:** `apps/web`, `packages/*`, `py/kuber_core`, `services/api`, `services/ingest`.
- **Deploy:** `services/api/Dockerfile`, `.dockerignore`, `render.yaml`, `.github/workflows/*`,
  `scripts/copy_sqlite_to_postgres.py`.
- **Config:** root `package.json` and lockfile, `turbo.json`, `tsconfig.base.json`, `pyproject.toml`,
  `.env.example`, `.nvmrc`, `.editorconfig`, the Prettier files.
- **Docs:** `docs/00–25` and `docs/adr`.

These never reach the repository: `.env`, `var/kuber.db`, `node_modules`, `.next`, `.turbo`,
`.venv` and the tool caches. All are in `.gitignore`, and CI runs gitleaks on every push. The
unused Docker Compose stack in `infra/` (TimescaleDB, Valkey, Qdrant, Meilisearch) has been
removed; the deploy files above replace it.

## 9. Troubleshooting

| Symptom                                   | Cause and fix                                                     |
| ----------------------------------------- | ----------------------------------------------------------------- |
| First request takes about a minute        | Render was asleep. Set `API_URL` so the keep-warm ping runs.      |
| CORS error in the console                 | Add the exact site origin to `KUBER_CORS_ORIGINS`, no trailing `/` |
| `ssl` or `sslmode` error at API startup   | Use the Neon string as given; `async_url` converts it             |
| Ask KUBER says it is not set up           | `GROQ_API_KEY` or `GEMINI_API_KEY` is missing on Render           |
| Document search says "keyword search"     | Embeddings unavailable: no `GEMINI_API_KEY`, or the free per-minute quota is spent (recovers in a minute) |
| "The AI providers did not answer"         | Free quotas are spent. Wait a minute, or add the Cloudflare key   |
| Trading rankings stay on an old date      | The `DATABASE_URL` secret is missing on GitHub, so the refresh skips |
| Voice call will not start                 | Browser blocked the microphone, or `GEMINI_API_KEY` is missing    |
| Prices stop updating                      | GitHub pauses schedules after 60 days with no commits; re-enable  |
| Vercel build cannot find `@kuber/core`    | Root Directory must be `apps/web`, with the install at repo root  |
