# 15 — Engineering Conventions

## 1. Repository layout
```
kuber/
├─ apps/
│  └─ web/                      Next.js (marketing + /terminal)
├─ services/
│  ├─ api/                      FastAPI REST
│  ├─ stream/                   WebSocket fan-out
│  ├─ ingest/                   provider adapters + flows
│  ├─ ai/                       LangGraph agents, LiteLLM config, MCP server
│  └─ ml/                       training notebooks, inference API, model cards
├─ packages/
│  ├─ ui/                       design system (tokens, components, 3D scenes)
│  └─ core-ts/                  generated API client, command parser, formatters
├─ py/
│  └─ kuber_core/               canonical Pydantic models, symbology, features
├─ scripts/                     one-off tools (copy SQLite to hosted Postgres)
├─ render.yaml                  API on Render (docs/25-deployment.md)
├─ docs/                        this planning set + ADRs (docs/adr/)
├─ .github/workflows/           ci.yml, deploy.yml, ingest-cron.yml, evals.yml
├─ .env.example
└─ README.md
```

## 2. Git workflow
- Trunk-based on `main`; short-lived feature branches optional; **every completed task is committed and pushed**.
- Conventional Commits: `feat(fa): add quarterly toggle`, `fix(ingest): handle EDGAR 429`, `docs: …`.
- Tags `v0.x` per milestone; GitHub Releases with changelog.

## 3. Code standards
| TS | strict mode, ESLint + Prettier (or Biome), no `any`, components < 200 lines, function modules self-contained |
| Python | 3.12, Ruff (lint + format), mypy strict on `kuber_core` and `api`, async I/O, Pydantic v2 at all boundaries |
| SQL | Alembic migrations only; no ad-hoc DDL in prod |
| Naming | Mnemonic folders lowercase (`functions/fa`), DB snake_case, API kebab paths |

## 4. Testing pyramid
- Unit: parser, formatters, adapters (recorded fixtures via respx/vcrpy), risk maths (property tests with hypothesis).
- Integration: API + Postgres via testcontainers.
- E2E: Playwright critical journeys J1–J5 (doc 02).
- AI evals: doc 07 §11, nightly and on prompt changes.
- Coverage gates: backend ≥ 70%, `kuber_core` ≥ 85%.

## 5. Observability
- OpenTelemetry traces across web → api → db; trace ID in logs.
- Structured JSON logs (structlog).
- Langfuse for every LLM call and agent run.
- Dashboards: request latency, error rate, ingest freshness, provider quota use, LLM latency, token usage.
- Alerts (free channels: email/Discord webhook): ingest job failed twice, API 5xx > 2%, data stale > 2× schedule.

## 6. Environment variables (`.env.example`)
```
DATABASE_URL= REDIS_URL= QDRANT_URL= QDRANT_API_KEY=
SUPABASE_URL= SUPABASE_ANON_KEY= SUPABASE_JWT_SECRET=
FINNHUB_API_KEY= TWELVEDATA_API_KEY= ALPHAVANTAGE_API_KEY= FMP_API_KEY= TIINGO_API_KEY= POLYGON_API_KEY=
FRED_API_KEY= EIA_API_KEY= BLS_API_KEY= OPENFIGI_API_KEY= COMPANIES_HOUSE_API_KEY=
SEC_USER_AGENT="KUBER Research <contact>"
GROQ_API_KEY= GEMINI_API_KEY= OPENROUTER_API_KEY= CEREBRAS_API_KEY= OLLAMA_BASE_URL=http://localhost:11434
LANGFUSE_PUBLIC_KEY= LANGFUSE_SECRET_KEY= LANGFUSE_HOST=
SENTRY_DSN= RESEND_API_KEY=
```
Never commit real values.

## 7. ADR template (`docs/adr/NNN-title.md`)
`Status · Context · Decision · Alternatives considered · Consequences`
