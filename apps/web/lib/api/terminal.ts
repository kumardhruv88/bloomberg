/**
 * Terminal-only endpoints: company data (Finnhub) and news (docs/10-api-spec.md, "Company data").
 * Percentages are fractions (0.05 = 5%).
 */

import { get, type Envelope } from './client';

export interface ApiNewsArticle {
  id: string;
  title: string;
  description: string | null;
  url: string;
  source: string;
  source_icon: string | null;
  image: string | null;
  /** ISO-8601 UTC */
  published_at: string;
  countries: string[];
  categories: string[];
  keywords: string[];
  /** 'newsdata' | 'finnhub' */
  provider: string;
}

export interface ApiNewsResults {
  articles: ApiNewsArticle[];
  next_page: string | null;
  total: number | null;
}

export type NewsTopic =
  'top' | 'business' | 'technology' | 'politics' | 'science' | 'world' | 'environment' | 'health';
export type MarketNewsTopic = 'general' | 'forex' | 'crypto' | 'merger';

export interface ApiEarningsQuarter {
  period: string;
  year: number | null;
  quarter: number | null;
  eps_estimate: number | null;
  eps_actual: number | null;
  surprise: number | null;
  surprise_pct: number | null;
}

export interface ApiEarningsEvent {
  symbol: string;
  date: string;
  /** bmo | amc | dmh | null */
  hour: string | null;
  year: number | null;
  quarter: number | null;
  eps_estimate: number | null;
  eps_actual: number | null;
  eps_surprise_pct: number | null;
  revenue_estimate: number | null;
  revenue_actual: number | null;
  revenue_surprise_pct: number | null;
}

export interface ApiEarnings {
  security_id: string;
  symbol: string;
  history: ApiEarningsQuarter[];
  events: ApiEarningsEvent[];
  next: ApiEarningsEvent | null;
  eps_trend: { period: string; eps: number }[];
  beat_rate: number | null;
}

export type CalendarUniverse = 'all' | 'covered' | 'large';

export interface ApiCalendarRow extends ApiEarningsEvent {
  name: string | null;
  security_id: string | null;
  covered: boolean;
}

export interface ApiEarningsCalendar {
  start: string;
  end: string;
  universe: CalendarUniverse;
  total: number;
  rows: ApiCalendarRow[];
}

export interface ApiInsiderTxn {
  name: string;
  code: string;
  kind: 'buy' | 'sell' | 'other';
  label: string;
  shares: number;
  held_after: number | null;
  price: number | null;
  value: number | null;
  transaction_date: string | null;
  filing_date: string | null;
  derivative: boolean;
}

export interface ApiInsiderMonth {
  month: string;
  buy_shares: number;
  sell_shares: number;
  net_shares: number;
  buy_value: number;
  sell_value: number;
  net_value: number;
  transactions: number;
}

export interface ApiInsiderHolder {
  name: string;
  net_shares: number;
  net_value: number;
  buys: number;
  sells: number;
  transactions: number;
  held_after: number | null;
  last_date: string | null;
}

export interface ApiInsiders {
  security_id: string;
  symbol: string;
  summary: {
    window_months: number;
    buys: number;
    sells: number;
    buy_value: number;
    sell_value: number;
    net_value: number;
    net_shares: number;
    insiders: number;
  };
  monthly: ApiInsiderMonth[];
  holders: ApiInsiderHolder[];
  transactions: ApiInsiderTxn[];
}

export interface ApiRecommendation {
  period: string;
  strong_buy: number;
  buy: number;
  hold: number;
  sell: number;
  strong_sell: number;
  total: number;
  /** 1 = strong buy … 5 = strong sell */
  score: number | null;
}

export interface ApiAnalysts {
  security_id: string;
  symbol: string;
  consensus: string | null;
  latest: ApiRecommendation | null;
  trends: ApiRecommendation[];
}

export interface ApiMetricItem {
  key: string;
  label: string;
  value: number | string;
  /** usd | x | pct | num | date */
  unit: string;
}

export interface ApiMetrics {
  security_id: string;
  symbol: string;
  groups: { key: string; label: string; items: ApiMetricItem[] }[];
}

export interface ApiPeerRow {
  symbol: string;
  security_id: string | null;
  name: string | null;
  is_subject: boolean;
  price: number | null;
  change: number | null;
  change_pct: number | null;
  price_source: string | null;
  market_cap: number | null;
  pe: number | null;
  forward_pe: number | null;
  ev_ebitda: number | null;
  ps: number | null;
  pb: number | null;
  gross_margin: number | null;
  operating_margin: number | null;
  net_margin: number | null;
  revenue_growth: number | null;
  eps_growth: number | null;
  roe: number | null;
  dividend_yield: number | null;
  beta: number | null;
  return_52w: number | null;
}

export interface ApiPeers {
  security_id: string;
  symbol: string;
  rows: ApiPeerRow[];
}

export interface ApiIpo {
  date: string;
  symbol: string | null;
  name: string;
  exchange: string | null;
  status: 'expected' | 'priced' | 'filed' | 'withdrawn';
  price_low: number | null;
  price_high: number | null;
  shares: number | null;
  value: number | null;
  spac: boolean;
}

export interface ApiIpoCalendar {
  start: string;
  end: string;
  total: number;
  rows: ApiIpo[];
}

const sec = (id: string) => `/securities/${encodeURIComponent(id)}`;

export const terminalApi = {
  news: (
    params: { country?: string; category?: NewsTopic; q?: string; page?: string },
    signal?: AbortSignal,
  ) => get<Envelope<ApiNewsResults>>('/news', params, signal),

  marketNews: (category: MarketNewsTopic = 'general', signal?: AbortSignal) =>
    get<Envelope<ApiNewsArticle[]>>('/news/markets', { category }, signal),

  companyNews: (id: string, days = 30, signal?: AbortSignal) =>
    get<Envelope<ApiNewsArticle[]>>(`${sec(id)}/news`, { days }, signal),

  earnings: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiEarnings>>(`${sec(id)}/earnings`, {}, signal),

  earningsCalendar: (
    params: { from?: string; to?: string; universe?: CalendarUniverse },
    signal?: AbortSignal,
  ) => get<Envelope<ApiEarningsCalendar>>('/calendar/earnings', params, signal),

  ipoCalendar: (params: { from?: string; to?: string }, signal?: AbortSignal) =>
    get<Envelope<ApiIpoCalendar>>('/calendar/ipo', params, signal),

  insiders: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiInsiders>>(`${sec(id)}/insiders`, {}, signal),

  analysts: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiAnalysts>>(`${sec(id)}/analysts`, {}, signal),

  metrics: (id: string, signal?: AbortSignal) =>
    get<Envelope<ApiMetrics>>(`${sec(id)}/metrics`, {}, signal),

  peers: (id: string, limit = 10, signal?: AbortSignal) =>
    get<Envelope<ApiPeers>>(`${sec(id)}/peers`, { limit }, signal),
};
