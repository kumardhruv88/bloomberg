/**
 * Markets and companies in the playground: which symbols, the one-click groups, and the plain
 * sentences the cards and stage show. Pure, tested in assets.test.ts.
 */

import { fractionPct, signedPct } from '@/features/site/format';
import type { SeriesStats } from './market-math';

export const MAX_ASSETS = 4;

export type AssetMode = 'markets' | 'companies';

export interface Preset {
  key: string;
  label: string;
  symbols: readonly string[];
}

export const PRESETS: Record<AssetMode, readonly Preset[]> = {
  markets: [
    { key: 'world', label: 'World markets', symbols: ['SPY US', 'INDA US', 'MCHI US', 'EWJ US'] },
    { key: 'india-us', label: 'India and the US', symbols: ['NIFTY', 'SPY US'] },
    { key: 'europe', label: 'Europe', symbols: ['EWG US', 'EWU US', 'EWQ US', 'EWI US'] },
    { key: 'tech', label: 'Tech and the market', symbols: ['QQQ US', 'SPY US', 'DIA US'] },
    { key: 'crypto', label: 'Crypto', symbols: ['BTCUSD', 'ETHUSD', 'SOLUSD'] },
    { key: 'fx', label: 'The dollar', symbols: ['USDINR', 'EURUSD', 'USDJPY', 'GBPUSD'] },
  ],
  companies: [
    { key: 'us-tech', label: 'US tech', symbols: ['AAPL US', 'MSFT US', 'NVDA US', 'GOOGL US'] },
    { key: 'in-it', label: 'Indian IT', symbols: ['TCS IN', 'INFY IN'] },
    { key: 'in-giants', label: 'Indian giants', symbols: ['RELIANCE IN', 'HDFCBANK IN', 'TCS IN'] },
    { key: 'cross', label: 'India and US leaders', symbols: ['TCS IN', 'RELIANCE IN', 'AAPL US'] },
  ],
};

export const DEFAULT_PRESET: Record<AssetMode, string> = { markets: 'world', companies: 'us-tech' };

/** 'AAPL US' / 'btcusd' / 'NIFTY': upper-cased, ticker plus optional two-letter market. */
export function normaliseSymbol(raw: string): string | null {
  const parts = raw.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!parts.length || parts.length > 2) return null;
  if (!/^[A-Z0-9.&^-]{1,20}$/.test(parts[0]!)) return null;
  if (parts[1] && !/^[A-Z]{2}$/.test(parts[1])) return null;
  return parts.join(' ');
}

/** Read `?a=SPY US,INDA US`: valid, unique, at most four. */
export function parseSymbols(param: string | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of (param ?? '').split(',')) {
    const s = normaliseSymbol(raw);
    if (s && !out.includes(s)) out.push(s);
    if (out.length === MAX_ASSETS) break;
  }
  return out;
}

export function addSymbol(list: readonly string[], symbol: string): string[] {
  const s = normaliseSymbol(symbol);
  if (!s || list.includes(s) || list.length >= MAX_ASSETS) return [...list];
  return [...list, s];
}

/** The terminal's symbol for a security: 'AAPL US', or the bare ticker without a market. */
export function displaySymbol(ticker: string, market: string | null): string {
  return market ? `${ticker} ${market}` : ticker;
}

export interface Named {
  name: string;
  stats: SeriesStats | null;
}

/**
 * Two or three sentences on what the window shows: who led, who lagged, who was steadiest and
 * who fell furthest. Only claims the numbers support; nothing with fewer than two series.
 */
export function insights(items: readonly Named[], window: string): string[] {
  const ok = items.filter((i): i is Named & { stats: SeriesStats } => i.stats !== null);
  if (ok.length < 2) return [];
  const byChange = [...ok].sort((a, b) => b.stats.change - a.stats.change);
  const top = byChange[0]!;
  const bottom = byChange.at(-1)!;
  const out = [
    `Over ${window}, ${top.name} did best (${signedPct(top.stats.change, 1)}) and ${bottom.name} did worst (${signedPct(bottom.stats.change, 1)}).`,
  ];
  const withVol = ok.filter((i) => i.stats.vol !== null);
  if (withVol.length >= 2) {
    const calm = [...withVol].sort((a, b) => a.stats.vol! - b.stats.vol!)[0]!;
    const wild = [...withVol].sort((a, b) => b.stats.vol! - a.stats.vol!)[0]!;
    if (calm !== wild)
      out.push(
        `${calm.name} was the steadiest (volatility ${fractionPct(calm.stats.vol, 0)} a year); ${wild.name} swung the most (${fractionPct(wild.stats.vol, 0)}).`,
      );
  }
  const deepest = [...ok].sort((a, b) => a.stats.maxDrawdown - b.stats.maxDrawdown)[0]!;
  if (deepest.stats.maxDrawdown < -0.05)
    out.push(
      `The deepest fall from a peak was ${deepest.name}'s, ${fractionPct(-deepest.stats.maxDrawdown, 1)} at its worst.`,
    );
  return out;
}
