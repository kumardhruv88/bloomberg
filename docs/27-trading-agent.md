# 27. The trading agent: how it was built, and why this way

This document describes the analyst team behind `/trading`, Ask KUBER, the Advisor and the voice
agent: what we learned from the most-starred open-source trading agents, how ours works, how it is
kept safe and cheap, and what the machine learning experiments showed. The formulas and market
rules are in [docs/26](26-trading-research.md).

**The short version**

- Language models read, compare and explain. **Code** scores, sizes, times and limits. The best
  open-source projects have moved to the same split.
- The agent studies a company through four desks: business, rivals, finances, and the world around
  it. A group such as Reliance is split into its businesses, each against its own rivals.
- Its reading can lower a computed view but never raise it, because no careful test has shown that
  language models can pick winning stocks.
- We trained two models. One is in use (volatility). One failed its test and is not used (ranking).

## Contents

1. [What the leading projects do](#1-what-the-leading-projects-do)
2. [Can a language model pick stocks?](#2-can-a-language-model-pick-stocks)
3. [How the analyst team works](#3-how-the-analyst-team-works)
4. [Guardrails and security](#4-guardrails-and-security)
5. [Tokens, caching and free quotas](#5-tokens-caching-and-free-quotas)
6. [Machine learning: what we trained and what we kept](#6-machine-learning-what-we-trained-and-what-we-kept)
7. [Keeping score in public](#7-keeping-score-in-public)
8. [Endpoints and files](#8-endpoints-and-files)
9. [Known limits](#9-known-limits)
10. [Before offering this to a trading firm](#10-before-offering-this-to-a-trading-firm)
11. [Papers](#11-papers)

## 1. What the leading projects do

Star counts are from the GitHub API on 31 December 2026.

| Project         | Stars   | Licence    | What it is                                    | What we took from it                                  |
| --------------- | ------- | ---------- | --------------------------------------------- | ----------------------------------------------------- |
| TradingAgents   | 128,085 | Apache-2.0 | A team of LLM analysts with a lead            | Specialists plus one lead, with the maths in code     |
| OpenBB          | 77,275  | Apache-2.0 | Data platform for analysts                    | One interface over many data sources                  |
| ai-hedge-fund   | 65,359  | MIT        | Analyst agents and a risk manager             | Limits that only tighten: research can lower a view, never raise it. A public scorecard |
| freqtrade       | 58,596  | GPL-3.0    | Crypto trading bot                            | The idea of a look-ahead test. **No code**            |
| Qlib            | 51,785  | MIT        | Microsoft's ML research platform              | Walk-forward testing with a gap                       |
| vn.py           | 46,942  | MIT        | Live trading framework                        | Nothing: it is for order execution                    |
| Vibe-Trading    | 45,074  | MIT        | Trading research through chat                 | Trading tools inside a normal chat                    |
| nautilus_trader | 33,025  | LGPL       | Fast event-driven engine                      | Nothing: we do not execute orders                     |
| AI-Trader       | 23,895  | MIT        | Lets LLM agents compete in live markets       | A warning: most of its agents had poor returns        |
| Lean            | 23,251  | Apache-2.0 | QuantConnect's engine                         | Trade at the next bar, never the signal bar           |
| FinRL           | 17,434  | MIT        | Reinforcement learning for trading            | A reason not to: far too little data                  |
| RD-Agent        | 16,040  | MIT        | An agent that invents factors                 | A warning: it appears to reuse its test period        |

What stood out:

- **Debates are going out of fashion.** TradingAgents began with long bull-against-bear debates. Its
  current version uses specialists, one lead and coded calculations, which costs far less.
- **Headline returns are thin evidence.** TradingAgents' published result covers three stocks over
  three months. We quote no project's returns as proof of anything.
- **No large project we read shows an audited record of beating the market.**
- **Licences matter for a commercial product.** We copied no code from any of them. GPL and LGPL
  code in particular would bring obligations.

## 2. Can a language model pick stocks?

The careful evidence says: not reliably.

| Study                                 | Finding                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| FINSABER (2505.07078)                 | Over longer periods and more stocks, no significant excess return. One agent's Tesla Sharpe ratio fell from 2.68 to 0.93 |
| Profit Mirage (2510.07920)            | 50% to 72% of the performance disappears after the model's training cutoff: it was remembering, not predicting |
| The Memorization Problem (2504.14765)† | Models can recall past prices, so tests on old data flatter them                    |
| AI-Trader (2512.10971)†               | Most agents earned poor returns with weak risk control                               |
| Lopez-Lira and Tang (2304.07619)      | Headline sentiment: Sharpe 2.97 before costs, 1.29 at 0.10% a trade, a loss at 0.20% |
| Fake News, Real Crashes (2610.26438)  | Fabricated news fooled agents 62% of the time; a star-shaped team cut that to about 9% |

† Abstract only.

This is why the model never sets the view, and why the page says what each part can and cannot do.
Models *are* good at reading many sources quickly, comparing them and explaining trade-offs in plain
words, so that is the job they get.

## 3. How the analyst team works

```mermaid
flowchart TD
    Q["Company, or industry + country"] --> M["Map: main businesses<br/>and rivals of each"]
    M --> P["Evidence plan, fixed<br/>before any web text is read"]
    P --> E["Gather: accounts, earnings, peers,<br/>economy, news, web pages"]
    E --> B["Business"] & R["Rivals"] & F["Finances"] & W["World"]
    B & R & F & W --> C1["Check every citation and figure"]
    C1 --> L["Lead: weigh both sides"]
    L --> C2["Check again; rebuild from<br/>checked points if it fails"]
    S["Price score<br/>(code only)"] --> V
    C2 --> V["View = price view,<br/>lowered if the evidence is weak"]
```

1. **Map.** One small model call names up to three main businesses and their rivals, for example oil
   and chemicals, Jio, and retail for Reliance. The names steer the searches. They are never evidence.
2. **Plan.** Code turns that into a fixed list of sources for each desk. It is set before any web
   page is read, so a page cannot send the team anywhere.
3. **Gather.** US companies: SEC accounts, earnings, peers and news. Everywhere: economic data,
   the IMF outlook and web search. Each web page gets its own citation. Rivals that KUBER has prices for are
   added to the peer table.
4. **Four desks, in parallel.** They have no tools, see only their own evidence and answer in a
   fixed JSON shape: a stance from -2 to 2, up to five cited points, and what they could not find.
5. **Lead.** Weighs agreement and conflict, then writes the case for, the case against, the question
   that decides it, and what to watch.
6. **Settle.** The rest is arithmetic:

```
research score = 50 + 25 * (0.3 business + 0.2 rivals + 0.3 finances + 0.2 world)

score 45 or more      view unchanged
score 26 to 44        one step lower
score 25 or less      two steps lower
fewer than 3 desks    no score, and the view is at most "watch"
```

For an **industry**, the same team studies all 13 industries in any country, using the industry's
own drivers (crude prices for energy, interest rates for banks, and so on).

**Which political, economic and company factors are covered**

| You asked for            | Where it is studied                                                      |
| ------------------------ | ------------------------------------------------------------------------ |
| Competitors              | Rivals desk, one search for each main business                           |
| Market value             | Rivals desk, against peers (US from accounts, elsewhere from the web)    |
| Trends                   | Price score, plus demand in the Business desk                            |
| Production               | Business desk: capacity, output and orders                               |
| Politics and regulation  | World desk                                                               |
| Economy                  | World desk: growth, inflation, rates, currency and the IMF outlook       |
| When to buy and sell     | Timing rules in code ([docs/26](26-trading-research.md#4-when-to-enter-and-when-to-leave)) |

**Where people meet it.** The Analysts tab streams the work live. In Ask, the Advisor and Talk the
same team is available as tools: `stock_ideas`, `analyse_stock`, `analyse_industry` and
`option_chain`.

## 4. Guardrails and security

| Risk                                    | Protection                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| Invented figures                        | Every number is matched to the evidence it cites. A point that fails is dropped. The lead gets one retry, then its text is rebuilt from checked points |
| Invented sources                        | A citation that does not exist removes the point                                        |
| A web page that gives instructions      | The plan is already fixed, desks have no tools, page text is labelled as data, output must fit a schema |
| Fake news                               | Desks see only their own evidence and never each other's; established sites are marked; one unknown site is not stated as fact |
| The model overrules the maths           | It cannot: the view is computed, and research can only lower it                         |
| Promises, "guaranteed" returns, abuse   | Input and output guardrails on Ask, and an output check on the analysts ([docs/24](24-ai-architecture.md)) |
| One visitor using up the quota          | Limits per client: three analyses a minute                                              |
| Damaging input                          | Symbols, countries and industries are looked up, never passed on; SQL is parameterised  |
| Leaked keys                             | Keys stay on the server; every push is scanned for secrets                              |
| Private data                            | The practice account lives in the browser only. The server never sees it                |
| Real money                              | There is no broker connection anywhere in the code                                      |

## 5. Tokens, caching and free quotas

| Layer                    | How long           | What it saves                                                       |
| ------------------------ | ------------------ | ------------------------------------------------------------------- |
| Analysis of a company    | 8 hours            | About seven web and model steps on every repeat visit               |
| Analysis of an industry  | 24 hours           | The same                                                            |
| Identical model calls    | 10 minutes         | Duplicate questions                                                 |
| Price score              | **Never** cached with the analysis | A fresh price is always combined with the kept reading |

- The cache key contains a fingerprint of the prompts, so improving a prompt retires old readings.
- A result with fewer than three desks is shown once and never kept.
- Each desk gets at most 9,000 characters. Long items are trimmed first, so late evidence is
  shortened and not dropped.
- Desks start on different models, so one free quota is not hit four times at once.
- When a provider says "try again in 13 minutes", the gateway believes it and uses another model.
  When all are busy it waits, up to 70 seconds, before giving up.
- Ask receives a shortened result without the working, to protect the answering model's quota.

We considered keying the cache on the evidence itself. It would almost never hit, because web search
rarely returns exactly the same pages twice.

## 6. Machine learning: what we trained and what we kept

Code: [`services/ml/train_risk.py`](../services/ml/train_risk.py). Full results:
[`report.json`](../services/ml/report.json). The rule was set before any result was seen: **a model
is used only if it beats the simple method it would replace, on years it has never seen.**

Both tests move forward through time. A model is trained on the past, tested on the period after it,
then retrained. A gap of 22 sessions keeps the answers to training examples out of the test.

### Volatility: kept

A HAR regression trained on 46 US-listed funds, retrained yearly and tested from 2011. QLIKE is a
standard error measure for volatility; lower is better.

| Forecast of the next month | Funds, QLIKE | Funds, average error | Stocks, QLIKE | Stocks, average error |
| -------------------------- | ------------ | -------------------- | ------------- | --------------------- |
| **Trained model**          | **0.305**    | 0.062                | **0.314**     | 0.082                 |
| Moving average (0.94)      | 0.370        | 0.061                | 0.400         | 0.082                 |
| Last quarter               | 0.429        | 0.063                | 0.376         | 0.083                 |

Read it with care:

- It is about 18% better on funds and 16% on stocks by QLIKE, but **the average error is about the
  same**. Its strength is avoiding large under-estimates.
- It runs about 9% too high on average, which makes positions slightly smaller.
- It beat both simple methods in 10 of 16 years. Much of the gain comes from 2020.
- It is used only for US position sizes and option estimates, where it was tested.

### Ranking: rejected

Can a model rank funds better than our fixed rules? 38 funds, 105 months from February 2018, eight
features.

| Method                  | Excess return a year | Turnover a month |
| ----------------------- | -------------------- | ---------------- |
| **Fixed rules, in use** | **+0.7%**            | 25%              |
| Ridge regression        | -0.2%                | 53%              |
| LightGBM (trees)        | -1.3%                | 54%              |

None of the three is distinguishable from zero. The models traded more and earned less, so they are
not used. Deep learning and reinforcement learning would need far more data than this and would
overfit faster.

**What would make machine learning worth another try**, in order: thousands of stocks including the
ones that failed, accounts as they were known at the time, and years of our own recorded views.

## 7. Keeping score in public

A backtest can be adjusted until it looks good. A record written in advance cannot.

- Every view is stored the day it is made and is never edited.
- It is graded after 21 and 63 sessions, from the next day's close, against the average of everything
  ranked that day. A rising market therefore flatters nobody.
- Fewer than 24 graded days, or six separate periods, is labelled as too little to judge.
- The rules and the analysts are graded separately, which will show whether the analysts add anything.

The record starts now, so it is empty of results for the first month.

## 8. Endpoints and files

| Endpoint                                        | Returns                                                     |
| ----------------------------------------------- | ----------------------------------------------------------- |
| `GET /v1/trading/ideas?group=`                  | A ranked group with views and reasons                       |
| `GET /v1/trading/signal?symbol=`                | One security: score, view, timing, position plan            |
| `GET /v1/trading/industries?country=`           | All 13 industries for a country                             |
| `GET /v1/trading/analysis?symbol=`              | The analyst team's result (also `country=&industry=`)       |
| `GET /v1/trading/analysis/stream`               | The same, live, as server-sent events                       |
| `GET /v1/trading/options/chain?symbol=`         | Theoretical option prices and Greeks                        |
| `GET /v1/trading/scorecard`                     | Graded past views                                           |
| `GET /v1/trading/models`                        | The model tests above                                       |

| File (`services/api/src/kuber_api/`) | Job                                           |
| ------------------------------------ | --------------------------------------------- |
| `trading/signals.py`                 | Factors, score, view, timing, size            |
| `trading/analyst.py`                 | The analyst team                              |
| `trading/industries.py`              | The 13 industries and their drivers           |
| `trading/volatility.py`              | Serves the trained volatility model           |
| `trading/options.py`                 | Option pricing and payoffs                    |
| `trading/backtest.py`                | The test of our own rules                     |
| `trading/ledger.py`                  | Records and grades views                      |
| `trading/costs.py`, `markets.py`     | Fees and country rules                        |
| `ai/gateway.py`                      | Models, quotas and fallbacks                  |

The web pages are in `apps/web/features/trading/`.

## 9. Known limits

- An analysis takes roughly 40 to 75 seconds on free models.
- Free quotas run out. On a busy day the analysts will say they are busy.
- Prices are end of day, and the US stock list is 26 large companies.
- Outside the US, company accounts come from web pages, not filings.
- Option prices are theoretical.
- The map of a company's businesses comes from the model's general knowledge and can miss a new one.
- The figure check proves a number appears in the source. It cannot prove the source is right, or
  that the sentence around the number draws the right conclusion.

## 10. Before offering this to a trading firm

The honest pitch is a **research assistant that shows its working**, not a system that makes money.
Our own backtest did not beat owning the market, and a firm will check. Before a pilot:

| Needed                     | Why                                                                        |
| -------------------------- | -------------------------------------------------------------------------- |
| Legal opinion              | Research and adviser rules, especially in India                            |
| Licensed market data       | Free feeds usually forbid commercial use                                   |
| Paid AI models             | Speed, uptime and clear data terms                                         |
| Accounts and access control | The site has no sign-in today                                             |
| Paid hosting               | The free server sleeps when idle, and Vercel's free plan is non-commercial |
| Independent security test  | Firms ask for one                                                          |
| Six or more months of scorecard | The only persuasive evidence of quality                               |

## 11. Papers

**Agents.** TradingAgents [2412.20138](https://arxiv.org/abs/2412.20138) ·
FinMem [2311.13743](https://arxiv.org/abs/2311.13743) ·
FinAgent [2402.18485](https://arxiv.org/abs/2402.18485) ·
FinCon [2407.06567](https://arxiv.org/abs/2407.06567)

**Tests of agents.** FINSABER [2505.07078](https://arxiv.org/abs/2505.07078) ·
Profit Mirage [2510.07920](https://arxiv.org/abs/2510.07920) ·
The Memorization Problem [2504.14765](https://arxiv.org/abs/2504.14765)† ·
StockBench [2510.02209](https://arxiv.org/abs/2510.02209) ·
LiveTradeBench [2511.03628](https://arxiv.org/abs/2511.03628) ·
Agent Market Arena [2510.11695](https://arxiv.org/abs/2510.11695) ·
AI-Trader [2512.10971](https://arxiv.org/abs/2512.10971)† ·
Lopez-Lira and Tang [2304.07619](https://arxiv.org/abs/2304.07619)

**Security.** Fake News, Real Crashes [2610.26438](https://arxiv.org/abs/2610.26438) ·
FARSIGHT [2609.19705](https://arxiv.org/abs/2609.19705) ·
Design patterns against prompt injection [2506.08837](https://arxiv.org/abs/2506.08837) ·
OWASP Top 10 for LLM applications, LLM01

† Abstract only.
