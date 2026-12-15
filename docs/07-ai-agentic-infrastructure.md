# 07 — AI & Agentic Infrastructure ("Ask KUBER")

## 1. Goals
1. Natural-language access to every KUBER dataset and function.
2. **Trustworthy:** numbers only from tools; claims cite sources; refuse when unsupported.
3. **Agentic:** multi-step tasks (research notes, digests, explanations) that run on schedules or events.
4. **$0:** free hosted LLM tiers plus local models, routed and budgeted.

## 2. Component overview

```
             ┌─────────────────────────── services/ai ───────────────────────────┐
 web (SSE) ──►  Chat API  ──► Supervisor graph (LangGraph)                        │
             │                 ├─ Intent router (small fast model)               │
             │                 ├─ Data Analyst agent ── tools: quote, bars,      │
             │                 │                        financials, ratios,      │
             │                 │                        screen, macro, compute   │
             │                 ├─ Research agent ──── tools: rag_search(filings, │
             │                 │                        news, transcripts),      │
             │                 │                        fetch_filing_section     │
             │                 ├─ Terminal-navigator ─ tool: open_function       │
             │                 ├─ Chart builder ────── tool: make_chart(spec)    │
             │                 └─ Synthesiser + Citation validator               │
             │                                                                   │
             │  Scheduled/Event agents: MorningNote, EarningsDigest,             │
             │                          AlertExplainer, ScreenToThesis           │
             │                                                                   │
             │  LLM Gateway (LiteLLM) → Groq | Gemini | OpenRouter free | Ollama │
             │  Memory: Postgres (threads, user prefs) · Qdrant (doc chunks)     │
             │  Observability: Langfuse · Evals: Ragas/DeepEval in CI            │
             └───────────────────────────────────────────────────────────────────┘
                     tools call services/api (+ services/ml), never third parties
```

## 3. LLM routing
| Task | Model class | Default provider → fallback |
|---|---|---|
| Intent routing, NER, query rewrite | Small fast (8B-class) | Groq → Ollama local |
| Tool-calling analyst | Mid/large with reliable function calling | Groq (70B-class / GPT-OSS) → Gemini Flash → OpenRouter free |
| Long-document synthesis (10-K, 200+ pages) | Long context | Gemini Flash (1M ctx) → chunked RAG with Groq |
| Agent notes (batch, overnight) | Large | Gemini → OpenRouter free → Ollama 14B |
| Embeddings | bge-m3 / nomic-embed (local) | — |
| Rerank | bge-reranker (local) | — |

LiteLLM config handles: fallbacks on 429/5xx, per-provider RPM/TPM budgets, cost tracking (should be $0), and request caching (semantic + exact) in Redis.

## 4. Tool registry (shared with MCP server)
All tools are typed (Pydantic), versioned and return `{data, source, as_of, citation_id}`.

| Tool | Description |
|---|---|
| `search_security(query)` | Resolve names/tickers to security IDs |
| `get_quote(ids)` | Latest quotes |
| `get_bars(id, interval, start, end)` | OHLCV |
| `get_financials(id, statement, period, years)` | IS/BS/CF lines |
| `get_ratios(id)` / `compute_metric(expr, ids)` | Ratios; safe expression engine (no `eval`) |
| `get_company_profile(id or lei)` | Company intelligence incl. hierarchy, regulators |
| `get_peers(id)` | Peers via sector + size + embedding similarity |
| `run_screen(filters)` | Screener |
| `get_macro(series_id, start, end)` / `search_macro(query)` | FRED / WB / IMF |
| `get_news(id or topic, since)` | Headlines + sentiment |
| `rag_search(query, filters)` | Hybrid (BM25 + vector) over filings, news snippets, transcripts, user uploads, reranked |
| `get_filing_section(accession, item)` | e.g. 10-K Item 1A Risk Factors |
| `get_portfolio(user)` / `portfolio_risk(user)` | User-scoped (auth-propagated) |
| `forecast(id, horizon)` / `detect_anomalies(id)` | ML service |
| `open_function(mnemonic, security, args)` | Emits a UI event to open a panel |
| `make_chart(spec)` | Returns an ECharts/Lightweight-Charts JSON spec rendered inline |

## 5. Grounding & citation contract
1. System prompt: *"You may only state a number if it appears in a tool result in this conversation. Cite it as [c:<citation_id>]."*
2. **Citation validator** (post-generation, deterministic):
   - Extract all numbers and percentages from the answer; each must fuzzy-match (with rounding tolerance) a value in a cited tool result.
   - Each `[c:id]` must exist in the run's citation table.
   - On failure: one auto-repair pass (*"These claims lack support: …"*); if it still fails, strip the claims and add a notice.
3. UI renders citations as amber chips. Hover shows the source, timestamp and value; click opens the function or document at the exact location.
4. Calculations happen in `compute_metric`, never in the model's head.

## 6. RAG pipeline
| Stage | Detail |
|---|---|
| Sources | 10-K/10-Q/8-K/20-F/DEF 14A (EDGAR), Indian annual reports (PDF), central bank statements, news snippets, user uploads |
| Parsing | `edgartools` item-level split for SEC docs; Docling for PDFs (tables preserved as markdown) |
| Chunking | Structure-aware: by item/section → ~800 tokens with 100 overlap; tables kept whole |
| Metadata | `security_id, cik, form, fiscal_period, filed_at, section, page, url` |
| Index | Qdrant (dense bge-m3) + Postgres FTS (sparse) → reciprocal rank fusion → bge-reranker top-8 |
| Freshness | Indexed on ingestion event; filters prefer latest filing unless asked |
| Scope | Index only Tier A/B companies' recent 3 years at first, to fit free vector storage |

## 7. Agents
Each agent is a LangGraph graph with typed state, checkpointing (Postgres), max-step limits and a token budget.

### 7.1 Morning Note (scheduled)
```
trigger: cron per user (tz aware)
nodes: gather_markets → gather_headlines(top 20, dedupe, cluster) → gather_calendar(today)
     → gather_holdings_moves(>|2%|) → explain_moves(news + sector + macro per mover)
     → draft_note(template) → validate_citations → publish(NOTE inbox, email)
output: markdown note with sections: Markets · Top Stories · Today's Calendar · Your Holdings · What to Watch
```

### 7.2 Earnings Digest (event: new 10-Q/10-K/8-K item 2.02 or Indian results)
`fetch filing → extract KPIs (XBRL facts) → compare vs prior period/YoY → extract guidance + management tone (FinBERT + LLM) → risks changed (diff of Item 1A vs prior) → digest`

### 7.3 Alert Explainer (event: alert fired)
`collect: news last 24h, sector ETF move, index move, macro releases, unusual volume → rank candidate drivers → explain with confidence label (Likely / Possible / Unclear)`

### 7.4 Screen-to-Thesis (on demand)
`for top N results (parallel fan-out): profile + ratios + news sentiment + risks → bull/bear points → table + paragraph`

### 7.5 Agent safety
- Read-only tools only. No trading, no outbound messages except to the owner.
- Budget caps: steps ≤ 15, tokens ≤ 60k per run, wall time ≤ 120s.
- Every run is stored with its trace (Langfuse link) and visible in `AGNT`.

## 8. Memory
- **Thread memory:** last N turns + running summary.
- **User memory:** preferences (markets, holdings, style) from settings; never inferred sensitive data.
- **Workspace context:** focused panel's security and function are injected into each request.

## 9. Guardrails
- Not investment advice: classifier for "should I buy/sell X" → educational framing + disclaimer.
- Prompt-injection defence: retrieved text wrapped as data with an instruction-isolation preamble; tools are allow-listed; no URL fetching of arbitrary user links in v1.
- PII: none stored in prompts beyond user ID.
- Output moderation: provider safety + simple regex filters.

## 10. MCP server
`services/ai/mcp` exposes the same tool registry over the **Model Context Protocol** (streamable HTTP + stdio). Any MCP client (Claude Desktop, IDEs) can then query KUBER data. This is a strong portfolio talking point.

## 11. Evaluation
| Eval set | Size | Metrics | Gate |
|---|---|---|---|
| Numeric QA (financials, quotes, macro) | 200 | Exact-match within tolerance, citation precision/recall | ≥ 90% / ≥ 90% |
| Document QA (risk factors, guidance) | 100 | Ragas faithfulness, answer relevancy, context precision | faithfulness ≥ 0.85 |
| Navigation ("open X for Y") | 50 | Correct function + args | ≥ 95% |
| Refusal/advice | 40 | Correct refusal/framing | 100% |
| Agent outputs | 20 golden runs | LLM-as-judge rubric + citation validator pass | ≥ 4/5 avg |

Evals run nightly and on prompt changes (promptfoo/DeepEval in GitHub Actions), with results posted to Langfuse datasets.

## 12. Latency targets
Router < 300ms · first token < 1.5s · simple numeric answer < 4s · doc QA < 8s · agent runs < 2 min.
