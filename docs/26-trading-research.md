# 26. Trading: how it works, the formulas and the evidence

This document is the research behind the trading desk (`/trading`). It explains how markets and
orders work, gives every formula the code uses, and says how strong the published evidence for each
one is. The agent built on top of it is described in [docs/27](27-trading-agent.md).

Market rules, fees and laws were checked on **31 December 2026** and change often. This is research
and education, not investment or legal advice.

**The short version**

- A few simple price measures (past return, volatility, closeness to the yearly high) have been
  linked to later returns in long studies. The effects are small and noisy, and they shrink after
  publication.
- Costs, taxes and overtrading destroy more retail returns than bad picks do.
- Our own test agrees: KUBER's rules made money but **did not beat simply owning all the same US
  stocks equally**. The trading page shows this openly.
- Volatility can be forecast much better than returns. That is where a trained model earned a place.

## Contents

1. [How trading works](#1-how-trading-works)
2. [The price factors](#2-the-price-factors)
3. [How KUBER scores and rates](#3-how-kuber-scores-and-rates)
4. [When to enter and when to leave](#4-when-to-enter-and-when-to-leave)
5. [How much to buy](#5-how-much-to-buy)
6. [Measuring volatility](#6-measuring-volatility)
7. [Costs](#7-costs)
8. [Options](#8-options)
9. [Backtesting without fooling yourself](#9-backtesting-without-fooling-yourself)
10. [Countries](#10-countries)
11. [What retail traders actually earn](#11-what-retail-traders-actually-earn)
12. [Legal limits](#12-legal-limits)
13. [Sources](#13-sources)

## 1. How trading works

A stock market matches buyers and sellers. At any moment there is a best **bid** (highest price a
buyer offers) and a best **ask** (lowest price a seller accepts). The gap is the **spread**, and
whoever wants to trade immediately pays about half of it.

| Order         | What it does                                                   | Main risk                                        |
| ------------- | -------------------------------------------------------------- | ------------------------------------------------ |
| Market        | Trades now at the best available price                         | A poor price when few shares are on offer        |
| Limit         | Trades only at your price or better                            | It may never trade                               |
| Stop          | Becomes a market order once the price touches your level       | A gap can fill it far beyond the level           |
| Stop-limit    | Becomes a limit order at the level                             | No protection if the price jumps past the limit  |

After a trade comes **settlement**, when shares and cash change hands: one business day later (T+1)
in the US and India, two in most other markets.

**Ways to make money, and what pays for them**

| Style                   | Holding time    | Who pays you, in theory                             | Can a free, end-of-day tool do it?  |
| ----------------------- | --------------- | --------------------------------------------------- | ----------------------------------- |
| Market making           | Under a second  | Impatient traders paying the spread                 | No: needs exchange access and speed |
| Arbitrage               | Seconds         | Prices that disagree across venues                  | No: same reason                     |
| Trend and momentum      | Weeks to a year | Slow reaction to news, and herding                  | Yes                                 |
| Value and quality       | Years           | Over-pessimism about dull or troubled companies     | Partly: needs good accounts data    |
| Owning the whole market | Decades         | Economic growth, for bearing risk                   | Yes, and it is the yardstick        |

Firms such as Jane Street live in the first two rows. Their edge is speed, private order flow and
capital, not better opinions about companies. KUBER works in the last three rows only.

## 2. The price factors

`P` is a price adjusted for splits and dividends where the source provides that; `r(a, b)` is the
return from `a` sessions ago to `b` sessions ago. A month is 21 sessions and a year is 252.

### Momentum

Shares that rose over the past 6 to 12 months tended to keep outperforming for the next few months.
The latest month is skipped because very short moves tend to reverse.

```
r12 = P[t-21] / P[t-252] - 1
r6  = P[t-21] / P[t-147] - 1
momentum = 0.5 * z(r12 / vol) + 0.5 * z(r6 / vol)
```

- Jegadeesh and Titman (1993): buying six-month winners and selling losers for six months returned
  12.01% a year in US stocks.
- Dividing by volatility follows NSE's own momentum index method.
- India: an IIM Ahmedabad data set reports a momentum premium of 21.9% a year.
- **Weakness:** momentum crashes. After a market fall with high volatility, the past losers rebound
  hardest (Daniel and Moskowitz). KUBER lowers its views in that state (section 3).

### Low volatility

```
low_vol = -stdev(daily returns, 252) * sqrt(252)
```

Calm shares have earned better returns for their risk than theory predicts. Frazzini and Pedersen
(2014) report a Sharpe ratio of 0.78 for the US version of the trade. Novy-Marx and Velikov (2018)
argue that much of it comes from tiny, costly shares. In India, Joshipura (2020) reports 0.72 for
low-volatility shares against 0.28 for the comparison.

### Closeness to the 52-week high

```
high_52w = P[t] / max(P[t-252 .. t])
```

George and Hwang (2004): 0.45% a month, or 1.23% outside January. The suggested reason is that
people anchor on the old high and are slow to pay more.

### Trend

```
trend = sign(P[t] / P[t-252] - 1)
```

Moskowitz, Ooi and Pedersen (2012) held futures in the direction of their own past year, sized
by `40% / volatility`, and found about 1.58% a month beyond other known factors. That was
**futures only**, across many markets; it is weaker evidence for single stocks.

### Studied but not used

| Idea                   | Evidence                                             | Why it is left out                                     |
| ---------------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| One-month reversal     | Strong before costs                                  | About -1.28% a month **after** costs (Novy-Marx, Velikov) |
| Gross profitability    | 0.31% a month, t = 2.49 (Novy-Marx)                  | No free point-in-time accounts, so a test would cheat  |
| Value (price to book)  | Works across many markets (Asness and others, 2013)  | Same reason                                            |
| Volatility timing      | Won in only 53 of 103 strategies (Cederburg, 2020)   | Not reliable; used for sizing, never for return claims |
| Chart patterns, RSI    | Little evidence that survives costs                  | RSI is used only as a warning about fast rises         |

### How far to trust published factors

- Returns were **26% lower** on later data and **58% lower after publication** across the studied
  predictors (McLean and Pontiff, 2016).
- With hundreds of factors tried, a t-statistic of 2 is not enough. Harvey, Liu and Zhu ask for
  more than 3.
- Momentum's 1.33% a month before costs falls to 0.68% after them (Novy-Marx and Velikov).

## 3. How KUBER scores and rates

Code: [`trading/signals.py`](../services/api/src/kuber_api/trading/signals.py). Everything here is
arithmetic. No language model is involved.

**Step 1. Rank.** Each factor becomes a z-score of its **rank** within the group (Asness, Frazzini
and Pedersen), so one extreme value cannot dominate:

```
z(x)_i = (rank(x)_i - mean(rank)) / stdev(rank)
```

**Step 2. Combine** with fixed weights. They are judgement, not fitted to our data, because our data
is too short to fit them honestly.

| Factor          | US stocks and funds | India |
| --------------- | ------------------- | ----- |
| Momentum        | 0.40                | 0.45  |
| Low volatility  | 0.25                | 0.35  |
| Trend           | 0.20                | none  |
| 52-week high    | 0.15                | 0.20  |

**Step 3. Score** = the percentile of that total in the group, from 0 to 100. Coins and currencies
are too few to rank, so they get `50 + 25 * average(r12/vol, r6/vol)`, limited to 0 to 100.

**Step 4. View.** The score sets a starting view, and then cautions can only **lower** it:

| Score       | Starting view | | Condition                                                        | Highest view allowed |
| ----------- | ------------- |-| ---------------------------------------------------------------- | -------------------- |
| 80 or more  | Shortlist     | | Price below a year ago                                           | Neutral              |
| 60 to 79    | Watch         | | Market down over the year **and** month volatility > 1.25x usual | Watch                |
| 35 to 59    | Neutral       | | Up more than 20% in a month, or RSI above 75                     | Watch                |
| Under 35    | Avoid         | | Volatility above 60%                                             | A warning only       |

## 4. When to enter and when to leave

These rules say when a purchase fits the method, and when a holding no longer does. They do not
predict a price.

| Consider entering when all hold                 | Consider leaving when any holds                       |
| ----------------------------------------------- | ----------------------------------------------------- |
| Price score is 80 or more                       | Price score falls below 60                            |
| Price is above its 200-day average              | Price falls below its 200-day average                 |
| Price is higher than a year ago                 | Price falls below its trailing stop                   |
| It has not risen more than 20% in a month       |                                                       |
| No results are due within a week (US companies) |                                                       |

The gap between 80 and 60 is deliberate: it stops a share near the line from being bought and sold
again and again.

```
true range TR = max(high - low, |high - previous close|, |low - previous close|)
ATR           = Wilder's smoothed average of TR over 14 sessions
trailing stop = highest high of 22 sessions - 3 * ATR      (the "chandelier exit")
```

The trailing stop is a common practitioner convention, not a research finding.

## 5. How much to buy

Size matters more than selection for avoiding ruin. KUBER takes the **smallest** of three limits:

```
risk budget       = risk% * account / (3 * ATR)                 shares
volatility target = (target vol / asset vol) * account * 0.10 / price
position cap      = max% * account / price
```

| Setting      | Lost if the stop is hit | Volatility target | Largest position |
| ------------ | ----------------------- | ----------------- | ---------------- |
| Conservative | 0.5% of the account     | 8%                | 5%               |
| Moderate     | 1%                      | 12%               | 10%              |
| Aggressive   | 2%                      | 18%               | 15%              |

A stop is not a guarantee: a price can open far below it.

**Why not Kelly?** The Kelly rule, `f* = (expected return - rate) / variance`, maximises long-run
growth if you know the expected return. Nobody does, and overestimating it leads to ruinous sizes.
Half Kelly keeps about three quarters of the growth with much smaller swings (Thorp, 2006). KUBER
shows no Kelly size, because it would imply we can forecast returns.

Volatility targeting raised the Sharpe ratio of US stocks from about 0.40 to 0.48-0.51 in one long
study (Harvey and others, 2018). Later work is less kind, so we treat it as risk control only.

## 6. Measuring volatility

```
Close to close   vol = stdev(ln(P[t] / P[t-1])) * sqrt(252)

RiskMetrics      var[t] = 0.94 * var[t-1] + 0.06 * r[t]^2

Yang-Zhang       var = var(overnight) + k * var(open to close) + (1 - k) * RS
                 k   = 0.34 / (1.34 + (n + 1) / (n - 1))
                 RS  = mean( ln(H/C) * ln(H/O) + ln(L/C) * ln(L/O) )

Daily variance   v = ln(O / previous C)^2 + 0.5 * ln(H/L)^2 - (2 ln 2 - 1) * ln(C/O)^2
(gap + Garman-Klass)
```

**The trained model (HAR, Corsi 2009).** The next month's variance is a weighted mix of the variance
of the past day, week, month and quarter:

```
ln(v next 21 sessions) = -1.693 + 0.050 ln(v1) + 0.216 ln(v5) + 0.238 ln(v22) + 0.268 ln(v63)
```

It is used for US position sizes and option estimates. Its test results, good and bad, are in
[docs/27](27-trading-agent.md#6-machine-learning-what-we-trained-and-what-we-kept).

## 7. Costs

Code: [`trading/costs.py`](../services/api/src/kuber_api/trading/costs.py). Practice orders are
charged the fees a typical low-cost broker passes on.

| Charge                | United States                                      | India (delivery)                 | India (options)         |
| --------------------- | -------------------------------------------------- | -------------------------------- | ----------------------- |
| Brokerage             | $0 shares; $0.65 an option contract                | ₹0                               | ₹20 an order            |
| Transaction tax       | SEC fee: $20.60 per $1 million sold                | 0.1% on buys and sells           | 0.15% of premium sold   |
| Exchange or regulator | FINRA fee: $0.000195 a share sold, from 1 Jan 2027 | 0.00307% plus SEBI ₹10 a crore   | 0.03553% plus SEBI fee  |
| Stamp duty            | None                                               | 0.015% on buys                   | 0.003% on buys          |
| GST                   | None                                               | 18% of the fees                  | 18% of the fees         |
| Depository            | None                                               | ₹15.34 a sale                    | None                    |

Trading also moves the price. The usual estimate is a square-root law:

```
slippage = half spread + 0.1 * daily volatility * sqrt(order size / daily volume)
```

Assumed half spreads are 0.02% (US), 0.05% (India), 0.03% (coins), 0.02% (currencies), and for
options 2% of the premium with a minimum of 0.02 a unit. An order may be at most 5% of a day's volume. The
0.1 factor and the spreads are assumptions, not measurements.

## 8. Options

A **call** is the right to buy at a fixed strike `K` until expiry; a **put** is the right to sell.
The buyer pays a premium and can lose all of it. A seller of an uncovered call can lose without
limit.

**Black-Scholes-Merton** (`S` price, `K` strike, `T` years, `r` interest rate, `q` dividend yield,
`σ` volatility, `N` the normal distribution):

```
d1 = [ln(S/K) + (r - q + σ²/2) T] / (σ √T)          d2 = d1 - σ √T

call = S e^(-qT) N(d1) - K e^(-rT) N(d2)
put  = K e^(-rT) N(-d2) - S e^(-qT) N(-d1)
```

| Greek | Question it answers                                    | Formula (call)                              |
| ----- | ------------------------------------------------------ | ------------------------------------------- |
| Delta | How much does it move when the share moves by 1?       | `e^(-qT) N(d1)`                             |
| Gamma | How fast does delta change?                            | `e^(-qT) n(d1) / (S σ √T)`                  |
| Theta | How much does it lose each day?                        | `[-S e^(-qT) n(d1) σ / (2√T) - r K e^(-rT) N(d2) + q S e^(-qT) N(d1)] / 365` |
| Vega  | How much does it gain per point of volatility?         | `S e^(-qT) n(d1) √T / 100`                  |

- **American options** (US shares) can be exercised early. They are priced on a 101-step
  Cox-Ross-Rubinstein tree: `u = e^(σ√Δt)`, `d = 1/u`, `p = (e^((r-q)Δt) - d) / (u - d)`, taking the
  better of holding and exercising at each node.
- **Implied volatility** is the `σ` that reproduces a market premium, found by bisection.
- **Chance of profit** on the page is risk-neutral, `N(d2)` beyond the break-even. It is what the
  model price implies, not a forecast.
- **Where the prices come from:** free data has no live option quotes. KUBER's premiums are
  theoretical, computed from its own volatility estimate, and labelled so. Real premiums are usually
  higher, because sellers charge for volatility risk (Carr and Wu).

## 9. Backtesting without fooling yourself

| Trap                 | What goes wrong                                    | What KUBER does                                                         |
| -------------------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| Look-ahead           | Using a price you could not have known             | Signal at the month's last close, trade at the next close; an automatic test checks it |
| Survivorship         | Testing on today's winners                         | Compares with owning the **same** list equally, so both share the bias  |
| Ignoring costs       | Paper profits that vanish                          | Spread and fees charged on every trade                                  |
| Overtrading          | Turnover eats the edge                             | Buys the top fifth and keeps until it leaves the top two fifths         |
| Trying many versions | The best of many random rules looks clever         | Weights fixed in advance; the deflated Sharpe ratio adjusts for tries   |

**Deflated Sharpe ratio** (Bailey and López de Prado, 2014): the chance that the true Sharpe is
above what the luckiest of `N` useless strategies would show, given skew `γ3` and kurtosis `γ4`:

```
SR0 = sqrt(V) * [ (1 - γ) Φ⁻¹(1 - 1/N) + γ Φ⁻¹(1 - 1/(N e)) ]        γ = 0.5772
DSR = Φ( (SR - SR0) sqrt(T - 1) / sqrt(1 - γ3 SR + (γ4 - 1)/4 SR²) )
```

### What our own rules returned

After costs, against owning every member of the group equally:

| Group                            | Rules: return a year, Sharpe | Equal weight   | t of the difference |
| -------------------------------- | ---------------------------- | -------------- | ------------------- |
| US stocks, from 2009             | 14.4%, 0.85                  | 18.3%, 1.05    | -1.33               |
| 22 country and index funds, 2009 | 8.9%, 0.59                   | 6.2%, 0.41     | 1.21                |
| 46 funds, from July 2022         | 9.7%                         | 10.6%          | not significant     |

**None of these differences is statistically significant.** The rules helped across countries and
hurt among US giants, and either could be luck. The US stock list is also today's largest companies, so
*both* of its returns are far higher than a real investor would have earned.

The weights were not changed after seeing this. Tuning until the chart looks good is exactly how
most published strategies come to fail with real money.

## 10. Countries

Code: [`trading/markets.py`](../services/api/src/kuber_api/trading/markets.py).

| Market         | Hours (local)                        | Settlement                 | Main tax or duty                            | On KUBER                          |
| -------------- | ------------------------------------ | -------------------------- | ------------------------------------------- | --------------------------------- |
| United States  | 09:30-16:00                          | T+1                        | Tiny SEC and FINRA fees on sales            | Rankings, analysts, practice orders, options |
| India          | 09:15-15:30, closing auction to 15:40 | T+1                       | 0.1% transaction tax each side              | Rankings on prices 30 days old; no views or orders |
| United Kingdom | 08:00-16:30                          | T+2; T+1 from 11 Oct 2027  | 0.5% stamp duty on buys                     | Through the EWU fund              |
| Japan          | 09:00-11:30, 12:30-15:30             | T+2                        | 20.315% on gains (residents)                | Through EWJ                       |
| Germany        | 09:00-17:30                          | T+1 from 11 Oct 2027       | 26.375% on gains (residents)                | Through EWG                       |
| Hong Kong      | 09:30-12:00, 13:00-16:00             | T+2                        | 0.1% stamp duty each side                   | Through EWH                       |
| Coins          | Always open                          | Immediate                  | About 0.1% exchange fee                     | Rankings and practice orders      |
| Currencies     | Sunday evening to Friday evening     | T+2                        | The spread                                  | Rankings and practice orders      |

Recent changes worth knowing:

- The US pattern-day-trader rule and its $25,000 minimum ended on 4 June 2026. Brokers may phase
  this in until October 2027.
- India raised the option sales tax to 0.15% of the premium, and futures to 0.05%, on 1 April 2026.
- NIFTY contracts are 65 units and BANKNIFTY 30. **Not confirmed** for contracts expiring in 2027.

The analyst team can study any of 13 industries in any of the 217 economies, whether or not KUBER
holds share prices there.

## 11. What retail traders actually earn

- **India:** 87.7% of individual futures and options traders lost money in the year to March 2026.
  Net losses were ₹91,685 crore, an average of ₹1.17 lakh each (SEBI, August 2026).
- **United States:** the most active households earned 11.4% a year, the average household 16.4%,
  and the market 17.9% (Barber and Odean).

The options page shows the Indian figure before anyone places a practice order.

## 12. Legal limits

> **Not legal advice.** This is our reading of public documents. Get a lawyer's opinion before a
> public launch, before charging money, and before offering this to a trading firm.

**India**

| Rule                                                      | Our reading                                                           | What KUBER does by default                                   |
| --------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------ |
| SEBI circulars, 24 May 2024 and 8 May 2026 (from 1 Jul 2026) | Market prices used for education must be at least 30 days old      | Indian prices on the desk stop 30 days ago                   |
| SEBI advisory, November 2024                              | Warns about unregistered virtual and paper trading of listed shares   | Practice orders in Indian shares are refused                 |
| Research Analyst Regulations                              | Views on named securities may need registration                       | No view, timing rule or research score on an Indian share    |

The site owner can change two of these after taking advice: `KUBER_INDIA_PAPER_TRADING=true` and
`KUBER_INDIA_PRICE_LAG_DAYS`. KUBER does not switch them on by itself.

**United States.** Impersonal, general and regular publications have relied on the publisher's
exclusion in the Advisers Act (*Lowe v. SEC*, 1985). Personal advice does not qualify. The analysts
therefore study the company and never the user's circumstances.

**Everywhere.** KUBER holds no money, connects to no broker and sends no real order.

## 13. Sources

Items marked † were read as an abstract or through another paper, not in full.

**Factors.**
[Jegadeesh and Titman 1993](https://www.bauer.uh.edu/rsusmel/phd/jegadeesh-titman93.pdf) ·
[Moskowitz, Ooi, Pedersen 2012](https://fairmodel.econ.yale.edu/ec439/jpde.pdf) ·
[George and Hwang 2004](https://www.bauer.uh.edu/tgeorge/papers/gh4-paper.pdf) ·
[Asness, Moskowitz, Pedersen 2013](https://pages.stern.nyu.edu/~lpederse/papers/ValMomEverywhere.pdf) ·
[Novy-Marx, gross profitability](https://mysimon.rochester.edu/novy-marx/research/OSoV.pdf) ·
[Novy-Marx and Velikov, trading costs](https://mysimon.rochester.edu/novy-marx/research/ToAatTC.pdf) ·
[Daniel and Moskowitz, momentum crashes](https://business.columbia.edu/sites/default/files-efs/pubfiles/4607/mom11.pdf) ·
Jegadeesh 1990† · Frazzini and Pedersen 2014 · McLean and Pontiff 2016 · Harvey, Liu and Zhu 2016 ·
Cederburg and others 2020

**Sizing, volatility and testing.**
[Thorp 2006, Kelly](https://gwern.net/doc/statistics/decision/2006-thorp.pdf) ·
[Deflated Sharpe ratio](https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf) ·
[Probability of backtest overfitting](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf) ·
Corsi 2009 (HAR) · Patton 2011 (QLIKE) · Yang and Zhang 2000 · Garman and Klass 1980 ·
Harvey and others 2018 · Carr and Wu 2009

**India.**
[IIM Ahmedabad factor data](https://iima.ac.in/sites/default/files/rnpfiles/1970004922013-09-05.pdf) ·
[NSE index methods](https://www.niftyindices.com/Methodology/Method_NIFTY_Equity_Indices.pdf) ·
[SEBI study of derivatives traders, August 2026](https://www.sebi.gov.in/sebi_data/attachdocs/aug-2026/1787233506209.pdf) ·
[Price data for education, summary of the May 2026 circular](https://taxguru.in/sebi/norms-sharing-usage-price-data-educational-purposes.html) ·
[Research Analyst Regulations](https://www.sebi.gov.in/sebi_data/attachdocs/oct-2026/1792127227860.pdf) ·
[Session timings](https://www.sebi.gov.in/sebi_data/attachdocs/oct-2026/1792079571420.pdf) ·
[Zerodha charges](https://zerodha.com/charges/) · Joshipura 2020

**United States.**
[SEC fee advisory](https://www.sec.gov/rules-regulations/fee-rate-advisories/2026-2) ·
[FINRA fee schedule](https://www.finra.org/rules-guidance/rule-filings/sr-finra-2024-019/fee-adjustment-schedule) ·
[FINRA notice 26-10](https://www.finra.org/rules-guidance/notices/26-10) · Barber and Odean 2000
