# 08 — ML & Quant Modelling

> All models are framed as **analytics and education, not trading signals**. Each one ships with a model card (`models/<name>/MODEL_CARD.md`) covering data, metrics, limitations and intended use.

## 1. Model portfolio

| # | Model | Purpose | Approach | Train / serve | Phase |
|---|---|---|---|---|---|
| M1 | **News sentiment** | Tag headlines −1..+1, per ticker | FinBERT (ProsusAI) zero-shot → fine-tune on Financial PhraseBank + FiQA + weakly-labelled headlines (price reaction labels) | Kaggle GPU / ONNX CPU serve | P1 |
| M2 | **Entity linking** | Map headlines/text to securities | spaCy NER + alias dictionary (names, tickers, brands from Wikidata) + embedding disambiguation | CPU | P1 |
| M3 | **Price/volatility forecast** | Probabilistic 1–20 day bands (education) | Baselines (naive, ETS, ARIMA via statsforecast) vs **Chronos-Bolt** zero-shot vs LightGBM on features; report vs baseline | CPU batch nightly | P1 |
| M4 | **Volatility model** | Conditional vol for risk | GARCH(1,1)/EGARCH (`arch`), realised-vol HAR | CPU | P1 |
| M5 | **Anomaly detection** | Unusual price/volume/news-volume moves → feeds Alert Explainer and `MOST` "unusual" tab | Robust z-scores on returns/volume vs rolling regime + Isolation Forest on multivariate features | CPU streaming/batch | P1 |
| M6 | **Market regime** | Risk-on / risk-off / high-vol states | Gaussian HMM on index returns, VIX-proxy, curve slope, credit spread (FRED) | CPU | P2 |
| M7 | **Factor model** | Exposures: market, size, value, momentum, quality, low-vol | Cross-sectional regression; Fama-French factors (Ken French library, free) for US; built in-house for India | CPU monthly | P1 |
| M8 | **Portfolio risk engine** | VaR/CVaR (historical, parametric, MC), stress tests, attribution | numpy/scipy; scenarios: 2008, 2020 COVID, 2022 rates | CPU on request | P1 |
| M9 | **Optimiser** | Mean-variance, min-vol, HRP, Black-Litterman | PyPortfolioOpt | CPU | P2 |
| M10 | **Peer similarity** | Better peers than SIC alone | Embeddings of business descriptions (bge) + financial profile vectors → kNN | CPU | P1 |
| M11 | **Earnings-call / filing tone** | Management tone and change in risk language | FinBERT-tone + LLM rubric; Item 1A diff | CPU | P2 |
| M12 | **Bank health score** (financial-services focus) | CAMELS-style indicators for US banks from FDIC call reports | Transparent scorecard + logistic model trained on FDIC historical failures | CPU quarterly | P2 |
| M13 | **Credit-risk proxy** | Distance-to-default (Merton) for listed companies | Equity vol + liabilities (XBRL) | CPU | P2 |
| M14 | **Option analytics** | Greeks, IV solve, smile fit | Black-Scholes / Black-76, Brent IV; SVI fit | CPU | P2 |

## 2. Feature store (Postgres + Parquet)
- `features_daily(security_id, date, ret_1d, ret_5d, ret_21d, vol_21d, vol_ratio, rsi_14, dist_52w_high, news_count_1d, news_sent_1d, sector_ret_1d, mkt_ret_1d, …)`
- Computed nightly by the ingest flow with versioned definitions in `kuber_core/features.py`.
- Point-in-time correctness: fundamentals keyed by **filing date**, not period end, to avoid look-ahead bias.

## 3. Training & MLOps
```
data (Parquet snapshot on R2) → notebook/experiment (Kaggle/Colab GPU or local CPU)
   → MLflow tracking (params, metrics, artifacts) → register model (staging)
   → offline eval gate (vs baseline, vs prior prod) → export ONNX
   → services/ml loads by alias "production" → shadow 7 days → promote
monitoring: prediction drift (PSI), data drift on features, weekly backtest report
```

## 4. Evaluation protocols
| Model | Metric | Protocol |
|---|---|---|
| Sentiment | Macro-F1, accuracy | Held-out PhraseBank + 1k hand-labelled headlines (EN + Indian market) |
| Forecast | CRPS, MASE, coverage of 80/95% intervals | Walk-forward (expanding window), vs seasonal-naive |
| Anomaly | Precision@k vs labelled event set (earnings, news days) | Retrospective |
| Regime | Stability, economic interpretability | Qualitative + transition matrix |
| Risk/VaR | Kupiec POF + Christoffersen tests | Backtest 5y |
| Bank health | AUC, Brier on 2008–2012 failures | Time-split |

## 5. Explainability
- SHAP for LightGBM models; feature contributions shown in UI.
- Forecasts always show intervals, never point-only, with the label "statistical estimate, not a prediction of returns".

## 6. Compute budget
All inference runs on CPU (Oracle ARM VM), using ONNX for transformer models. Training runs on Kaggle (~30 GPU-hrs/week free) or Colab. Batch jobs run overnight to stay within VM resources.
