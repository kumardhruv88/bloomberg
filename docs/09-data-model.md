# 09 — Data Model

Postgres 16 + TimescaleDB. Schemas separate concerns: `ref` (reference/master), `mkt` (market data), `fund` (fundamentals), `ent` (entity intelligence), `news`, `macro`, `app` (user data, RLS), `ai`, `ml`, `ops`.

## 1. Identifiers
- `security_id` = `KUB` + 9-char base32 (internal, stable). Mapped to FIGI, ISIN, CUSIP (where free), ticker@exchange, CIK.
- `entity_id` = legal entity, keyed by **LEI** when present, else `KENT` + id. A security belongs to an issuer entity.

## 2. Reference
```sql
ref.exchange(mic PK, name, country, tz, currency, open_time, close_time)
ref.entity(entity_id PK, lei UNIQUE NULL, cik NULL, name, legal_name, country, legal_form,
           status, entity_type /* corporate|bank|insurer|fund|adviser|broker|govt|nbfc */,
           sector_ksc, industry_ksc, sic, website, hq_city, hq_lat, hq_lon, founded_year,
           employees, description, wikidata_qid, updated_at)
ref.entity_relationship(parent_id, child_id, rel_type /* direct_parent|ultimate_parent|branch|subsidiary */,
           source, start_date, end_date)
ref.entity_identifier(entity_id, scheme /* LEI|CIK|CRD|FDIC_CERT|RSSD|UK_CRN|IN_CIN|AMFI */, value)
ref.regulator_registration(entity_id, regulator, reg_type, reg_number, status, since)
ref.security(security_id PK, entity_id FK, asset_class /* equity|etf|index|fx|crypto|govt|fund|option */,
             ticker, mic, figi, isin, name, currency, lot_size, listed_at, delisted_at, is_active,
             tier /* A|B|C */)
ref.security_alias(security_id, alias, kind)          -- for search/NER
ref.sector_ksc(code PK, name, parent_code)
ref.index_constituent(index_id, security_id, weight, as_of)
```

## 3. Market data (hypertables)
```sql
mkt.bar_1d(security_id, ts date, open, high, low, close, adj_close, volume, source)   -- PK(security_id, ts)
mkt.bar_1m(security_id, ts timestamptz, o,h,l,c, v, source)                            -- 7-day retention, Tier A only
mkt.quote_latest(security_id PK, last, chg, chg_pct, bid, ask, volume, ts, delay_sec, source)
mkt.corporate_action(security_id, ex_date, type /* split|dividend|bonus|rights */, ratio, amount, currency)
mkt.fx_rate_1d(pair, ts, rate, source)
mkt.option_quote(underlying_id, expiry, strike, cp, bid, ask, last, oi, volume, iv, ts)
```
Continuous aggregates: `bar_1w`, `bar_1mo` from `bar_1d`; compression after 30 days.

## 4. Fundamentals (point-in-time)
```sql
fund.filing(accession PK, entity_id, form, period_end, filed_at, fiscal_year, fiscal_period, url, source)
fund.fact(entity_id, concept /* us-gaap:Revenues → normalised 'revenue' */, value numeric, unit,
          period_start, period_end, fiscal_period, accession, filed_at, is_restated)
fund.statement_line(entity_id, statement, line_code, period_end, period_type, value, accession)  -- materialised normalised view
fund.ratio_snapshot(security_id, as_of, pe, pb, ps, ev_ebitda, roe, roa, gross_margin, op_margin,
                    net_margin, debt_equity, current_ratio, rev_growth_yoy, eps_growth_yoy, div_yield, mkt_cap)
fund.holding_13f(filer_entity_id, security_id, period, shares, value, accession)
fund.insider_txn(entity_id, insider_name, role, txn_date, code, shares, price, accession)
fund.earnings_event(security_id, date, period, eps_actual, eps_est, rev_actual, rev_est, source)
```

## 5. Entity intelligence (financial-services focus)
```sql
ent.bank_financials(entity_id, period, total_assets, deposits, loans, equity, net_income,
                    tier1_ratio, npl_ratio, roa, roe, nim, source /* FDIC|FFIEC|NCUA */)
ent.adviser_profile(entity_id, crd, aum, num_accounts, num_employees, client_types jsonb, as_of)
ent.fund_profile(entity_id, fund_type, aum, expense_ratio, inception, benchmark, nav_latest, nav_date)
ent.fund_holding(fund_entity_id, security_id NULL, holding_name, weight, value, period)
ent.officer(entity_id, person_name, role, since, source)
ent.event(entity_id, date, type /* failure|merger|enforcement|name_change */, detail, source)
```
Scale target: **~3–8M entity rows** (GLEIF + Companies House + MCA + EDGAR + FDIC). Indexed in **Meilisearch** for search-as-you-type.

## 6. News & macro
```sql
news.article(id PK, url UNIQUE, source, title, snippet, published_at, lang, cluster_id, ingested_at)
news.article_entity(article_id, security_id NULL, entity_id NULL, confidence)
news.article_sentiment(article_id, model_version, score, label)
macro.series(series_id PK, source, title, units, frequency, country, category, seasonal_adj)
macro.observation(series_id, date, value, vintage_date)       -- hypertable
macro.release_event(id, series_id, release_name, scheduled_at, actual, forecast, prior, importance)
```

## 7. Application (RLS: `user_id = auth.uid()`)
```sql
app.profile(user_id PK, display_name, base_currency, default_market, theme, density, number_format, tz)
app.workspace(id, user_id, name, layout jsonb, is_default, updated_at)
app.watchlist(id, user_id, name, columns jsonb) ; app.watchlist_item(watchlist_id, security_id, position)
app.portfolio(id, user_id, name, base_currency) ;
app.transaction(id, portfolio_id, security_id, type, qty, price, fee, currency, trade_date, note)
app.alert(id, user_id, kind, params jsonb, channel[], status, last_fired_at)
app.saved_screen(id, user_id, name, filters jsonb)
app.api_token(id, user_id, hash, scopes, created_at, last_used_at)
```

## 8. AI / ML / Ops
```sql
ai.thread(id, user_id, title, created_at) ; ai.message(id, thread_id, role, content, citations jsonb, tool_calls jsonb)
ai.agent_run(id, user_id, agent, status, input jsonb, output_md, trace_url, tokens, started_at, ended_at)
ai.doc_chunk(id, doc_type, ref_id, section, page, text, metadata jsonb)    -- vectors in Qdrant keyed by id
ml.prediction(model, version, security_id, as_of, horizon, payload jsonb)
ml.feature_daily(...)   -- see doc 08
ops.ingest_run(id, job, provider, started_at, ended_at, status, rows, error)
ops.provider_quota(provider, window_start, used, limit)
```

## 9. Retention & size budget (free tier)
| Data | Retention | Est. size |
|---|---|---|
| bar_1d (20k securities × 20y) | forever, compressed | ~2–3 GB raw → <1 GB compressed |
| bar_1m (Tier A 500) | 7 days | ~200 MB |
| fund.fact | forever | ~3 GB (EDGAR) |
| ref.entity (~5M) | forever | ~3 GB |
| news | 1 year full, headlines forever | ~1 GB |
Fits on the Oracle VM's 200 GB block volume. Supabase free (500 MB) would need a reduced universe, so the Oracle VM is primary.
