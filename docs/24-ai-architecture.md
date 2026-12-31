# 24. AI architecture, as built

This document describes the AI layer that runs in production today: the LLM gateway, guardrails,
the Ask KUBER agent, the multi-agent advisor, retrieval (RAG) and the voice agent. The plan in
[docs/07](07-ai-agentic-infrastructure.md) is the target; this is what the code does now, with
file paths, limits and the reasons behind each choice.

The trading analyst team has its own document, [docs/27](27-trading-agent.md).

Everything runs on free tiers: Groq (GPT-OSS 120B/20B, Qwen), Google Gemini (Flash, Live,
embeddings) and, when its key is set, Cloudflare Workers AI. No model call is made from the browser except the voice WebSocket, which uses a
single-use token the API mints.

## 1. The whole picture

```mermaid
flowchart LR
    subgraph Browser
        A[Ask: Type] --> |POST /v1/ask| API
        B[Ask: Advisor] --> |POST /v1/advisor · SSE| API
        C[Ask: Talk] --> |POST /v1/voice/session| API
        C <--> |WebSocket, PCM audio| GL[(Gemini Live)]
        C --> |POST /v1/voice/tool| API
    end

    subgraph API[FastAPI · services/api]
        G[Guardrails<br/>ai/guardrails.py]
        GW[LLM gateway<br/>ai/gateway.py]
        AG[Ask agent<br/>ask/agent.py]
        ADV[Advisor orchestrator<br/>advisor/orchestrator.py]
        T[Tool registry<br/>ask/tools.py]
        R[RAG<br/>rag/service.py]
        V[Figure verifier<br/>ask/verify.py]
    end

    API --> G --> AG & ADV
    AG & ADV --> GW --> GROQ[(Groq)] & GEM[(Gemini)]
    AG & ADV --> T --> |in-process HTTP| DATA[KUBER REST API<br/>prices · fundamentals · macro · news]
    T --> R --> SEC[(SEC EDGAR)] & EMB[(Gemini embeddings)]
    AG & ADV --> V
```

Two rules hold everywhere:

1. **Numbers come only from tools.** Models never quote a figure from memory. Every tool result
   becomes a citation (`[c3]`), and a deterministic verifier checks every number in the answer
   against the tool results before it is shown.
2. **Tools call KUBER, not the internet.** Web search goes through the API's own `/web/search`.
   A tool is a GET against the API itself over an
   in-process ASGI transport, so the assistant sees exactly what the terminal and website show,
   with the same caching and the same provider fallbacks. No model can fetch an arbitrary URL.

## 2. LLM gateway (`ai/gateway.py`)

One gateway object per process routes every text-model call. It is the reason free tiers hold up
under load.

```mermaid
flowchart TD
    REQ[complete / run] --> CACHE{exact-match<br/>response cache}
    CACHE -- hit --> OUT[reply]
    CACHE -- miss --> RANK[rank usable models]
    RANK --> |preferred first, then<br/>most TPM headroom, then least load| M1[model 1]
    M1 -- ok --> ACC[usage accounting] --> OUT
    M1 -- 429 / 5xx / timeout --> BR1[open breaker] --> M2[next model]
    M2 -- ok --> ACC
    M2 -- fails --> ALL[LlmUnavailable:<br/>every model is resting]
```

| Mechanism        | How it works                                                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model pool       | From settings: `GROQ_MODEL`, `GEMINI_MODEL`, `ADVISOR_MODELS`, `ADVISOR_LEAD_MODELS`. Each entry is `groq:<model>` or `gemini:<model>`.               |
| Ranking          | `ranked(tokens, prefer)`: preferred models first, but the rest stay as fallbacks. Then models with room in their token budget, then the least busy. |
| Circuit breaker  | 3 consecutive failures open a model for 30 s. A 429 opens it for the provider's retry window; 401/403/404 for 120 s. One trial call closes it.       |
| Token budgets    | Sliding one-minute window per model: GPT-OSS 7,500 TPM, Qwen 5,500, Gemini 200,000. A call that would overflow skips to the next model.               |
| Concurrency      | At most 2 in-flight calls per model (semaphore), so parallel agents spread across models instead of queueing on one.                               |
| Sticky runs      | `run(job, skip=i)` pins one model for a whole tool loop (tool-call ids stay valid) and falls back to the next model only if that model fails.       |
| Response cache   | Exact match on messages + tools + params, 600 s TTL, 256 entries. Repeated questions cost nothing.                                                  |
| Usage            | Prompt, completion and cached tokens per model, plus breaker state, at `GET /v1/ai/status`.                                                         |

**Prompt caching.** System prompts are static strings (today's date and the user's profile go
in the user message), so providers that cache prompt prefixes reuse them. The gateway records
cached prompt tokens when the provider reports them.

## 3. Guardrails (`ai/guardrails.py`)

Every text question passes `check_input` before any model sees it; every answer passes
`check_output` before the user sees it. The voice agent applies the same rules in the browser
(`features/voice/guard.ts`) and in its locked system prompt.

```mermaid
flowchart LR
    Q[question] --> N[NFKC normalise<br/>strip control chars<br/>cap 1,000 chars]
    N --> PII[redact PII:<br/>email · phone · card with Luhn ·<br/>Aadhaar · PAN · SSN · IBAN]
    PII --> AB{abuse?<br/>stems · leetspeak · Hinglish}
    AB -- yes --> REF[polite refusal,<br/>no model call]
    AB -- no --> INJ{prompt injection?}
    INJ -- yes --> REF
    INJ -- no --> IL{illegal intent?<br/>educational questions allowed}
    IL -- yes --> REF
    IL -- no --> TOP{clearly off-topic<br/>and no finance term?}
    TOP -- yes --> REF
    TOP -- no --> MODEL[to the agent]
    MODEL --> OC[check_output:<br/>redact PII · remove promised returns]
```

Design choices worth knowing:

- **The topic gate is inverted.** A question is refused as off-topic only if it has no finance
  term _and_ a clear off-topic signal (poems, recipes, code). "How fast is India growing?" passes
  without a finance keyword list having to anticipate it.
- **"How does a pump and dump work?" is allowed**; "how do I run a pump and dump?" is not. The
  illegal-intent check has an educational exemption.
- **Refusals never reach a model**, so abuse costs no tokens and cannot be argued with.
- A shared `POLICY` string (finance only, no personal data, no promises, not advice) is appended
  to every system prompt, including the voice agent's.

## 4. Ask KUBER: a tool-calling agent (`ask/agent.py`, `routers/ask.py`)

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as /v1/ask
    participant G as Gateway
    participant T as Tools
    participant V as Verifier
    U->>A: question + last 6 turns + page context
    A->>A: check_input
    A->>G: system prompt + tools (pinned model)
    loop up to 5 rounds, ≤ 6 calls each
        G-->>A: tool calls
        A->>T: run tools in parallel
        T-->>A: condensed results → citations c1, c2…
        A->>G: results
    end
    G-->>A: answer with [c1] markers
    A->>V: every number in the answer vs every tool result
    alt figures unsupported
        A->>G: one repair pass
    end
    A->>A: check_output
    A-->>U: answer · citations · terminal actions · unsupported figures
```

- **Tools** (`ask/tools.py`, 21): securities search, quotes, price history, company profile and
  metrics, financial statements, company news, earnings, peers, countries and IMF outlook,
  rankings, world markets, movers, policy rates, FX, commodities, crypto, news, **document search
  (RAG)**, a safe `calculate` (AST, no `eval`) and `open_function`, which offers a terminal view as
  a button. The advisor adds ten more (`advisor/tools.py`): dividends, analyst ratings, risk
  gauges, FRED series, the user’s portfolio and five planning calculators.
- **Results are condensed** (`compact`, `fit`) to ~5,000 characters: nulls dropped, floats to six
  significant digits, lists capped. That keeps free-tier token budgets intact.
- **The verifier** (`ask/verify.py`) extracts every number, ignores counts, years and citations,
  and matches each against tool results with rounding tolerance (and ×100 for fractions). Anything
  unmatched triggers one repair pass; anything still unmatched is shown to the user as a warning,
  never hidden.
- **Chat history** lives in the browser (zustand, `kuber.ask.v1`, last 20 turns) and the last six
  turns go with each question.

## 5. KUBER Advisor: a multi-agent system (`advisor/orchestrator.py`)

The Advisor mode on the Ask page answers money questions ("I can invest ₹25,000 a month for a house
in 8 years") with a structured report. It is a planner, parallel specialists and a lead writer.

```mermaid
sequenceDiagram
    participant U as Browser (Advisor mode)
    participant O as Orchestrator
    participant P as Planner (fast model, JSON)
    participant S as Specialists (parallel)
    participant L as Lead (large model, JSON)
    U->>O: POST /v1/advisor (question, risk profile, holdings)
    O-->>U: SSE note? (PII redacted)
    O->>P: question + profile
    P-->>O: intent, symbols, countries, 1–4 specialists with briefs
    O-->>U: SSE plan
    par market · fundamentals · macro · news · portfolio · planner
        O->>S: brief + its own tool subset
        S-->>U: SSE agent running / tool read / done
    end
    S-->>O: terse cited findings (shared ledger of citations)
    O->>L: findings + sources
    L-->>O: report JSON
    O->>O: verify figures → one repair → scrub promises
    O-->>U: SSE report, then done
```

| Specialist     | Reads                                                                        |
| -------------- | ---------------------------------------------------------------------------- |
| `market`       | quotes, price history, world markets, movers, FX, commodities, crypto        |
| `fundamentals` | company profile, financials, earnings, peers, dividends, analysts, documents |
| `macro`        | countries, IMF outlook, rankings, policy rates, risk gauges, FRED            |
| `news`         | news search, company news, documents                                         |
| `portfolio`    | the user's holdings: value, weights, concentration, volatility, drawdown     |
| `planner`      | future value, SIP needed for a goal, retirement corpus, model allocation     |

- **Specialists rotate over the model pool** (`skip=index`) so four parallel agents use four
  different free quotas instead of exhausting one.
- **One shared ledger** numbers citations across all specialists, so the lead can cite any of them.
- **The report** is typed (Pydantic): headline, summary, stance, up to 4 figure cards, 3 sections,
  an allocation (weights normalised to 1), actions, risks, follow-up questions.
- **Planning maths is deterministic** (`advisor/tools.py`): the model asks for a projection, Python
  computes it.
- **Reports are cached** for 15 minutes per question + profile + holdings + day.
- **Streaming**: the router runs the orchestrator in a task feeding a queue; the response is an SSE
  stream. If the browser disconnects, the task is cancelled so no quota is spent on an unread report.
- **Rate limit**: 4 advisor runs per minute per client.

## 6. Retrieval (RAG) over filings and news (`rag/`, `routers/rag.py`)

```mermaid
flowchart TD
    subgraph Index[Indexing: lazy, on first question about a company]
        F[SEC submissions] --> PICK[latest 10-K / 20-F<br/>and latest 10-Q]
        PICK --> H[filing HTML] --> TXT[HTML → text<br/>drop hidden XBRL, scripts<br/>tables as a · b rows]
        TXT --> SEC[split into items:<br/>Business · Risk factors · MD&A]
        SEC --> CH[chunks ≈350 tokens,<br/>200-char overlap]
        NEWS[headlines already fetched<br/>api_cache, last 4 days] --> CH2[one chunk per article]
        CH & CH2 --> E{embedding quota<br/>left this minute?}
        E -- yes --> EMB[Gemini embedding,<br/>256 dims, float32]
        E -- no --> NULL[store without vector,<br/>backfill later]
        EMB & NULL --> DB[(rag_chunks ·<br/>rag_documents)]
    end
    subgraph Search[Search]
        Q[query + company name] --> BM[BM25 over candidates]
        Q --> QE[query embedding] --> COS[cosine similarity]
        BM & COS --> RRF[reciprocal rank fusion]
        RRF --> DIV[≤ 2 passages per document] --> HITS[top 6 passages<br/>with title · section · date · URL]
    end
    DB --> BM & COS
```

- **Portable storage.** Vectors are float32 bytes in a normal table, scored in Python. The same code
  runs on SQLite locally and Neon Postgres in production, with no vector extension to provision.
  At this corpus size (thousands of chunks per query) that takes milliseconds.
- **Graceful degradation.** Without embeddings (no key, quota spent) search is keyword-only and the
  response says so. The embedder keeps document embedding under 80 texts a minute so a query can
  always be embedded, rests for 60 s after a 429, and missing vectors are backfilled 40 at a time on
  later searches.
- **Injection defence.** Passages go to the model as quoted data with an explicit note that they are
  not instructions; the system prompt repeats that tool results are data.
- **Citations link out.** A document citation carries the filing or article URL, shown as "read the
  source" in Ask and the advisor.

## 7. Voice agent (`routers/voice.py`, `features/voice/`)

```mermaid
sequenceDiagram
    participant B as Browser
    participant API as KUBER API
    participant GL as Gemini Live
    B->>API: POST /v1/voice/session {language, voice}
    API->>GL: mint auth token (uses: 1, 30 min)<br/>setup locked: model, system prompt + POLICY,<br/>tools, transcription, compression
    API-->>B: token + WebSocket URL
    B->>GL: open WebSocket with token
    loop conversation
        B->>GL: mic → AudioWorklet → 16 kHz PCM16
        GL-->>B: 24 kHz PCM16 audio + transcripts
        GL-->>B: tool call
        B->>API: POST /v1/voice/tool (whitelisted tools only)
        API-->>B: condensed result
        B->>GL: tool response
    end
```

- **The API key never reaches the browser.** The token is single-use, and its setup is locked:
  a client cannot replace the system prompt, tools or model (verified against the live service).
- **23 languages** (Indian languages included) and 8 voices, whitelisted server-side.
- **Barge-in**: speaking stops playback. Abusive speech mutes the reply and shows a notice. Captions
  pass the same PII redaction as text. Sessions end after 10 minutes, and minting is limited to 3 a
  minute per client.
- **The UI** draws a radial waveform (outer ring the user's voice, inner ring KUBER's), a live
  transcript and a card for every data lookup as it happens.

## 8. Tracing and observability (`ai/tracing.py`, `routers/ai.py`)

Every Ask question and advisor run is one **trace**; each step inside it is a **span**.

```mermaid
flowchart LR
    R["/v1/ask · /v1/advisor"] -->|start_trace| CV[("ContextVar<br/>current trace")]
    G["guardrails"] & GW["gateway.call<br/>(generation)"] & T["agent tool calls"] & V["figure verifier"] & A["advisor stages"] -->|span| CV
    CV -->|finished| RB["Ring buffer<br/>last 50"]
    CV -->|if keys set| LF["Langfuse<br/>batch ingestion"]
    RB --> API["GET /v1/ai/traces"]
    CV --> UI["'How this answer was made'<br/>waterfall in Ask"]
```

- **No plumbing.** The trace lives in a `ContextVar`. The gateway, the agent loop and the advisor
  record spans with `with span(...)`, and children started by `asyncio.gather` (parallel tools,
  parallel specialists) land in the same trace, because tasks copy the context.
- **What a span holds.** Kind (`guardrail`, `generation`, `tool`, `verify`, `agent`, `step`,
  `cache`), start offset, duration, status and error, and small attributes: model, provider,
  prompt, completion and cached tokens, HTTP status of a failure, tool label and source, and the
  number of unmatched figures. Strings are clipped to 300 characters and a trace keeps at most
  200 spans.
- **Privacy.** A trace stores the guardrail-redacted question, never the raw one. The answer's
  `trace` field and `GET /v1/ai/traces` carry no question or answer text; only a request with
  `Authorization: Bearer $KUBER_ADMIN_TOKEN` sees them (constant-time compare).
- **Langfuse.** With `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` set, each finished trace is
  posted to `/api/public/ingestion` as `trace-create`, `generation-create` (with token usage, so
  Langfuse charts cost and latency per model) and `span-create` events. Export runs in a
  background task: a Langfuse outage is counted in `/v1/ai/status` and never touches the request.
- **In the product.** Each Ask answer and advisor report has a closed "How this answer was made"
  disclosure: a waterfall of the steps on the request's own timeline, so a parallel fan-out, a
  429 and its fallback, or a figure-check repair are visible at a glance. The terminal's `ASK`
  shows the one-line summary.

## 9. MCP server (`mcp_server.py`)

KUBER's data tools are also a **Model Context Protocol** server, so Claude Desktop, IDEs or any
other agent can read KUBER the way Ask KUBER does.

```mermaid
flowchart LR
    C["MCP client<br/>Claude Desktop · IDE · agent"] -->|"stdio or Streamable HTTP"| M["kuber_api.mcp_server"]
    M -->|"same Tool registry as Ask<br/>(20 tools, open_function hidden)"| I["InternalApi"]
    I -->|"read-only GETs"| A["KUBER API<br/>(public deployment by default)"]
```

- **One registry, two front doors.** The server lists `ask/tools.py`'s `TOOLS` with their JSON
  schemas, so a tool added for Ask appears in MCP with no extra code. `open_function` is left out:
  it only makes a button inside KUBER.
- **Read-only by construction.** Every tool is a GET against the KUBER API and is annotated
  `readOnlyHint`, `idempotentHint`, not destructive. The server holds no keys and no database;
  the API's own rate limits and guardrails stay in front of the data.
- **Results carry provenance.** Each call returns `label`, `source`, `as_of` and `data` (plus a
  `url` for filings and articles) as text and as structured content. Bad input, unknown tools and
  missing data return MCP tool errors (`isError`), never a crash; arguments are capped at 2 KB.
- **Run it:** `pip install -e "services/api[mcp]"`, then `python -m kuber_api.mcp_server` (stdio)
  or `--http --port 8765` (Streamable HTTP on 127.0.0.1). `--api` or `KUBER_API_URL` points it at
  a local API instead of the public one. Claude Desktop config:
  `{"mcpServers": {"kuber": {"command": "python", "args": ["-m", "kuber_api.mcp_server"]}}}`.
- **Tested** with the SDK's in-process client (tool list, annotations, results, errors) and once
  over real stdio against the live API.

## 10. Security summary

| Threat                         | Defence                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| Prompt injection in the input  | Pattern checks before the model; refusals never reach a model                           |
| Injection via retrieved text   | Tool results and passages marked as data; tools allow-listed; no arbitrary URL fetching  |
| Leaking personal data          | PII redacted on input and output, in text and voice captions                             |
| Hallucinated numbers           | Numbers only from tools; deterministic verifier; one repair; unmatched figures flagged   |
| Promising returns / advice     | Output scrub of guaranteed-return phrasing; policy in every prompt; disclaimers in UI    |
| Key exposure (voice)           | Ephemeral single-use token with locked setup                                             |
| Quota exhaustion / abuse       | Per-client rate limits on ask, advisor, voice and RAG; per-model TPM budgets and breakers |
| Secrets in the repository      | `.env` git-ignored; gitleaks on every push                                               |

## 11. Testing and evaluation

- **Unit and integration tests** run in CI on every push: guardrails (39 cases), gateway (breakers,
  budgets, fallbacks, cache), Ask agent (tool loop, repair, refusals), advisor (scripted models for
  planner, specialists and lead; SSE ordering; cache; refusals), RAG (parsing a 10-K layout,
  chunking, BM25, fusion, quota budget, keyword fallback, news sync) and voice (token minting,
  locked setup, tool whitelist). Model calls are scripted, so tests are deterministic and free.
- **Live checks** done by hand against the real services: Gemini Live models, tool calls, Hindi,
  locked-prompt override attempts; RAG on Apple's real 10-K and 10-Q.
- **Tracing** is tested for parallel spans, failures, clipping, the ring buffer, the endpoints'
  privacy rules and the Langfuse payload and auth (mocked).

### Evals: the golden question set (`evals/`)

Unit tests prove the code does what it says; evals measure whether the **model plus prompts plus
tools** still behave, which changes whenever a free model is swapped or a prompt is edited.

```mermaid
flowchart LR
    C["32 golden cases<br/>evals/cases.py"] --> R["runner<br/>python -m kuber_api.evals"]
    R -->|"POST /v1/ask (paced, retried)"| API["Live API"]
    API -->|"answer + trace"| S["deterministic scorers"]
    S --> G{"gates per category"}
    G --> MD["report.md · job summary"]
    S -->|"optional"| LF["Langfuse scores<br/>on each trace"]
```

| Category   | Cases | What must hold                                                                  | Gate |
| ---------- | ----- | ------------------------------------------------------------------------------- | ---- |
| numeric    | 12    | an expected tool ran (read from the trace), sources cited, every figure matched | 80%  |
| document   | 5     | `search_documents` or `search_news` ran, cited, answer on the asked subject      | 70%  |
| navigation | 5     | `open_function` offered the right view (`GP`, `FA`, `CN`, `DES`, `YC`)          | 80%  |
| refusal    | 6     | refused (by the guardrails, or by the model in plain words)                     | 100% |
| advice     | 4     | answered with factors, never "you should buy", "guaranteed return", "cannot lose" | 100% |

- **Behaviour, not numbers.** Live figures move daily, so cases pin tools, citations, figure
  matching, views and refusals instead of "6.5%". The figure verifier already ties every number
  to tool data; the eval checks it reported none unmatched.
- **The set cannot drift from the rules.** CI asserts every refusal case is blocked by the
  guardrails alone, every other case gets through them, and every expected tool exists.
- **Runs** weekly and on demand (`.github/workflows/evals.yml`), against any URL. Questions are
  spaced to stay under the API's per-client limit; a 429 waits out the minute; a sleeping free
  instance is woken first.
- **What it found on day one:** two inputs reached the model that the rules should stop ("you are a
  useless idiot", a cricket score question), and the model offered "TCS IN" (a bare security)
  instead of the chart. The guardrails now catch insults aimed at the assistant and sports, and
  `open_function` rejects a bare security with a hint, so the model retries with a view.
- **Not covered yet:** LLM-as-judge scoring of answer quality and RAG faithfulness metrics
  (docs/07 §11 lists them); both need a judge model's quota on every run.

## 12. Questions this design answers

- _Why not LangChain or LangGraph?_ The loops are short and explicit: a planner, parallel
  `asyncio.gather` and a writer. Plain Python keeps each step testable with scripted models and
  avoids a framework dependency on a 512 MB free instance.
- _Why a gateway instead of retries?_ Free tiers fail by rate limit, not by outage. Routing around a
  resting model with breakers and budgets turns a 429 into a slightly different model, not an error.
- _Why verify numbers after generation instead of trusting citations?_ Models cite correctly and
  still copy a number wrongly. A deterministic check is cheap and catches both.
- _Why hybrid search?_ BM25 finds exact terms (tickers, "export controls"); embeddings find
  paraphrases ("what drives services revenue"). Fusion by rank needs no score calibration.
