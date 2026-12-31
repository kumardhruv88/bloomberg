/** Trading desk API: services/api/src/kuber_api/routers/trading.py and trading_analysis.py. */

import { API_BASE, ApiError, get } from './client';
import { readSse } from './sse';
import { fetchAwake } from './wake';

export interface Meta {
  source: string | null;
  as_of: string | null;
  note?: string | null;
}
export interface Reply<T> {
  data: T;
  meta: Meta;
}

export type View = 'shortlist' | 'watch' | 'neutral' | 'avoid';
export type Group = 'us_stocks' | 'country_funds' | 'india_stocks' | 'crypto' | 'currencies';

export interface Market {
  code: string;
  name: string;
  iso2: string;
  currency: string;
  benchmark: string;
  hours: string;
  timezone: string;
  settlement: string;
  taxes: string[];
  notes: string[];
  paper: boolean;
  price_lag_days: number;
  options: { multiplier: number; style: string; settlement: string } | null;
  index_lots: Record<string, number>;
  fund: string | null;
  sources: { name: string; url: string }[];
}

export interface Idea {
  symbol: string;
  security_id: string;
  name: string;
  currency: string;
  sector: string | null;
  last: number;
  score: number;
  view: View | null;
  cautions: string[];
  contributions: Record<string, number>;
  raw: { trend_return: number; vol: number; high_ratio: number; r1: number };
  spark: number[];
}
export interface Ideas {
  group: Group;
  label: string;
  rated: boolean;
  weights: Record<string, number>;
  factor_labels: Record<string, string>;
  count: number;
  items: Idea[];
}

export interface Stats {
  cagr: number;
  volatility: number;
  sharpe: number;
  max_drawdown: number;
  total_return: number;
}
export interface Backtest {
  label: string;
  dates: string[];
  strategy: number[];
  benchmark: number[];
  strategy_stats: Stats;
  benchmark_stats: Stats;
  excess_t: number;
  deflated_sharpe: number;
  annual_turnover: number;
  cost_rate: number;
  group_size: number;
}

export interface Rule {
  text: string;
  met: boolean;
  level: number | null;
}
export interface Timing {
  enter: Rule[];
  leave: Rule[];
}
export interface Signal {
  symbol: string;
  name: string;
  currency: string;
  group_label: string;
  ranked_against: number;
  score: number;
  view: View | null;
  cautions: string[];
  contributions: Record<string, number>;
  factor_labels: Record<string, string>;
  price: number;
  price_is_live: boolean;
  last_close_date: string;
  lagged: boolean;
  raw: { trend_return: number };
  rsi14: number | null;
  volatility: number;
  volatility_method: string;
  max_drawdown_1y: number;
  sma50: number | null;
  sma200: number | null;
  plan: {
    quantity: number;
    value: number;
    weight: number;
    stop: number;
    loss_at_stop: number;
    limited_by: string;
  } | null;
  timing: Timing | null;
  closes: number[];
  dates: string[];
}

export interface IndustryCompany {
  symbol: string;
  name: string;
  score: number;
  return_1y: number;
  /** Usual value traded in a day, in local currency: a stand-in for size. */
  traded: number | null;
  indices: string[];
}
export interface IndustryRow {
  key: string;
  label: string;
  drivers: string;
  count: number;
  median_score: number;
  median_return_1y: number;
  share_rising: number;
  companies: IndustryCompany[];
  /** Foreign companies active here whose shares trade in the US. */
  global?: { symbol: string; name: string }[];
}
export interface Industries {
  country: string;
  country_name: string;
  fund: { symbol: string; name: string } | null;
  ranked: IndustryRow[];
  others: { key: string; label: string; drivers: string }[];
}

export type Effect = 'helps' | 'hurts' | 'unclear';
export interface DeskReport {
  desk: string;
  title: string;
  stance: number | null;
  summary: string;
  points: { text: string; effect: Effect; cite: string }[];
  unknown: string[];
}
export interface Citation {
  id: string;
  label: string;
  source: string | null;
  as_of: string | null;
  url: string | null;
}
export interface Analysis {
  symbol: string | null;
  name: string;
  country_name: string | null;
  industry: string | null;
  kind: string;
  headline: string;
  thesis: string;
  for: { text: string; cite: string }[];
  against: { text: string; cite: string }[];
  decides: string;
  watch: string[];
  desks: DeskReport[];
  missing_desks: string[];
  research_score: number | null;
  citations: Citation[];
  sources_read: number;
  studied_at: string;
  view: View | null;
  price_view: View | null;
  view_reason: string | null;
  timing: Timing | null;
}

export type AnalysisEvent =
  | {
      event: 'source';
      data: { tool: string; label: string; status: 'reading' | 'read' | 'missing' };
    }
  | { event: 'desk'; data: { desk: string; title: string; status: 'thinking' | 'done' | 'failed' } }
  | { event: 'stage'; data: { stage: string } }
  | { event: 'result'; data: Analysis }
  | { event: 'error'; data: { message: string } }
  | { event: 'done'; data: Record<string, never> };
const ANALYSIS_EVENTS = new Set(['source', 'desk', 'stage', 'result', 'error', 'done']);

export type Kind = 'call' | 'put';
export interface OptionSide {
  price: number;
  bid: number;
  ask: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  prob_itm: number;
}
export interface Chain {
  symbol: string;
  name: string;
  currency: string;
  spot: number;
  expiry: string;
  expiries: string[];
  days: number;
  volatility: number;
  historical_volatility: number;
  multiplier: number;
  style: string;
  settlement: string;
  paper: boolean;
  lagged: boolean;
  rows: { strike: number; call: OptionSide; put: OptionSide }[];
}
export interface Leg {
  kind: Kind | 'stock';
  side: 'buy' | 'sell';
  strike: number;
  contracts: number;
}
export interface Strategy {
  currency: string;
  spot: number;
  max_profit: number | null;
  max_loss: number | null;
  breakevens: number[];
  net_premium: number;
  prob_of_profit: number;
  greeks: Record<'delta' | 'gamma' | 'theta' | 'vega', number>;
  prices: number[];
  at_expiry: number[];
  today: number[];
}

export interface Contract {
  kind: Kind;
  strike: number;
  expiry: string;
}
export interface OrderRequest {
  symbol: string;
  side: 'buy' | 'sell';
  quantity: number;
  order_type: 'market' | 'limit' | 'stop';
  trigger?: number | null;
  option?: Contract | null;
  cash: number;
  held: number;
}
export interface OrderReply {
  status: 'filled' | 'waiting' | 'rejected';
  reason: string | null;
  symbol: string;
  name: string;
  currency: string;
  price: number;
  price_is_live: boolean;
  price_date: string;
  fill_price: number;
  units: number;
  gross: number;
  fees: { name: string; amount: number }[];
  fee_total: number;
  slippage_cost: number;
  cash_change: number;
}
export interface Mark {
  price: number | null;
  previous: number | null;
  currency: string | null;
  expired: boolean;
}

export interface Graded {
  graded: number;
  days: number;
  rank_correlation: number | null;
  views: Partial<Record<View, { count: number; beat_group: number; average_excess: number }>>;
}
export interface Scorecard {
  calls: number;
  since: string | null;
  horizons: {
    horizon: number;
    waiting: number;
    enough: boolean;
    sources: { rules: Graded; analysts: Graded };
  }[];
}
interface Loss {
  qlike: number;
  vol_error: number;
  bias: number;
}
export interface Models {
  volatility: {
    horizon: number;
    trained_through: string;
    tested: { from: number; funds: Record<'har' | 'ewma' | 'last_quarter', Loss> };
  };
  ranking: { months: number; funds: number; excess_per_year: Record<string, number> };
}

async function problem(res: Response, fallback: string): Promise<ApiError> {
  let detail = fallback;
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === 'string') detail = body.detail;
  } catch {
    /* non-JSON error body */
  }
  return new ApiError(res.status, detail);
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<Reply<T>> {
  const res = await fetchAwake(API_BASE, `${API_BASE}${path}`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await problem(res, 'Check the order details and try again.');
  return (await res.json()) as Reply<T>;
}

export type Target = { symbol: string } | { country: string; industry: string };

export const tradingApi = {
  markets: (s?: AbortSignal) => get<Reply<Market[]>>('/trading/markets', {}, s),
  ideas: (group: Group, limit: number, s?: AbortSignal) =>
    get<Reply<Ideas>>('/trading/ideas', { group, limit }, s),
  backtest: (group: 'us_stocks' | 'country_funds', s?: AbortSignal) =>
    get<Reply<Backtest>>('/trading/backtest', { group }, s),
  signal: (symbol: string, account: number, risk: string, s?: AbortSignal) =>
    get<Reply<Signal>>('/trading/signal', { symbol, account, risk }, s),
  industries: (country: string, s?: AbortSignal) =>
    get<Reply<Industries>>('/trading/industries', { country }, s),
  chain: (symbol: string, expiry?: string, s?: AbortSignal) =>
    get<Reply<Chain>>('/trading/options/chain', { symbol, expiry }, s),
  strategy: (body: { symbol: string; expiry: string; legs: Leg[] }, s?: AbortSignal) =>
    post<Strategy>('/trading/options/strategy', body, s),
  order: (body: OrderRequest) => post<OrderReply>('/trading/order', body),
  mark: (positions: { symbol: string; option?: Contract | null }[]) =>
    post<Mark[]>('/trading/mark', { positions }),
  scorecard: (s?: AbortSignal) => get<Reply<Scorecard>>('/trading/scorecard', {}, s),
  models: (s?: AbortSignal) => get<Reply<Models>>('/trading/models', {}, s),
};

/** Runs the analyst team, calling `onEvent` as each step happens. */
export async function streamAnalysis(
  target: Target,
  onEvent: (e: AnalysisEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const q = new URLSearchParams(target);
  const res = await fetchAwake(API_BASE, `${API_BASE}/trading/analysis/stream?${q}`, {
    signal,
    headers: { Accept: 'text/event-stream' },
  });
  if (!res.ok || !res.body) throw await problem(res, 'The analysts are unavailable right now.');
  await readSse(res.body, ANALYSIS_EVENTS, (e) => onEvent(e as AnalysisEvent));
}
