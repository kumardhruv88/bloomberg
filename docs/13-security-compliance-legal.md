# 13 — Security, Compliance & Legal

## 1. Brand & IP
- Product name **KUBER** (working). No use of "Bloomberg", "ASKB", "BQL", "Terminal" logos, screenshots, proprietary fonts or trade dress copies. Comparisons in marketing must be factual and nominative ("an open alternative to expensive terminals").
- The repository name `bloomberg` is a personal project codename. **Recommendation:** rename the GitHub repo to `kuber-terminal` before any public launch, and keep the description clear of implied affiliation.
- Function mnemonics: generic finance abbreviations (`DES`, `FA`, `GP`) are descriptive. The docs never claim they come from another product.
- Code licence: **MIT** (already in the repo). Third-party licences are tracked in `THIRD_PARTY_NOTICES.md`.

## 2. Data licensing
| Rule | Implementation |
|---|---|
| Respect each provider's ToS (personal/non-commercial, attribution, no redistribution) | Per-source licence flags in `ref.source`; API `/v1` raw-data export disabled for restricted sources |
| News: store headline + snippet + link only | Enforced in the news adapter |
| SEC EDGAR fair access | User-Agent `KUBER Research (contact via repo)`, ≤ 10 req/s, prefer bulk files |
| Yahoo/yfinance | Development only, never a production source |
| Attribution | Widget footers + `/legal/data-attribution` page |
| Delayed data labelled | Delay badge on all quotes |

## 3. Disclaimers
Footer and AI responses: *"KUBER provides information for educational purposes only. It is not investment advice, an offer, or a solicitation. Data may be delayed or inaccurate; verify with primary sources."* The AI refuses personalised buy/sell recommendations (doc 07 §9). Not registered as an adviser with SEC/SEBI, and not marketed as such.

## 4. Threat model (STRIDE summary)
| Threat | Vector | Control |
|---|---|---|
| Spoofing | Stolen JWT | Short-lived tokens, refresh rotation, Supabase Auth, httpOnly cookies |
| Tampering | Modify others' portfolios | Postgres **RLS** + server-side ownership checks |
| Repudiation | — | Audit log for token/alert/agent actions |
| Info disclosure | Leaked API keys | Keys server-side only, `.env` git-ignored, gitleaks in CI, secret scanning on GitHub |
| DoS | Scraping our API, burning upstream quotas | Redis rate limits, Cloudflare free WAF/proxy, caching, quotas per token |
| Elevation | Prompt injection via filings/news making the agent call tools | Read-only, allow-listed tools; user-scoped auth propagated; retrieved text sandboxed; no arbitrary URL fetch |
| Supply chain | Malicious dependency | Lockfiles, Dependabot, pip-audit/pnpm audit, Trivy, pinned GitHub Action SHAs |

## 5. Application security baseline (OWASP ASVS L1)
CSP (no inline scripts except hashed), HSTS, SameSite cookies, input validation (Pydantic/Zod), parameterised SQL only, safe expression engine (no `eval`) for `compute_metric`, CORS allow-list, error messages without stack traces, dependency scanning, weekly backups of Postgres to R2 (encrypted).

## 6. Privacy
Data collected: email, display name, preferences, watchlists, portfolios (user-entered), chat history. No selling or tracking pixels; Umami (cookieless) analytics. "Delete my account" erases all `app.*` and `ai.*` rows within 24h. Local-LLM mode keeps prompts off third-party APIs. Aligned with GDPR and India's DPDP Act principles (consent, purpose limitation, erasure).
