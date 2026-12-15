/**
 * Command-line grammar (docs/03-function-catalog.md):
 *
 *   [SECURITY] [CLASS] [FUNCTION] [key=value ...]
 *   SECURITY := TICKER [MARKET]           e.g. AAPL US · TCS IN · BTCUSD · EURUSD
 *
 * Special forms:  "3" → menu item · "HELP FA" / "FA?" → help · "" → empty
 */
import { getFunction, isFunction } from './functions';

export const ASSET_CLASSES = ['EQUITY', 'INDEX', 'FX', 'CRYPTO', 'GOVT', 'ETF', 'CMDTY'] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export const MARKETS = ['US', 'IN', 'IB', 'LN', 'JP', 'HK', 'GR'] as const;
export type Market = (typeof MARKETS)[number];

export interface SecurityRef {
  ticker: string;
  market?: Market;
  assetClass?: AssetClass;
}

export type ParsedCommand =
  | { kind: 'empty' }
  | { kind: 'menu'; item: number }
  | { kind: 'help'; fn?: string }
  | {
      kind: 'run';
      /** Security typed in the command; undefined means "use the panel's loaded security". */
      security?: SecurityRef;
      /** Function mnemonic; undefined means "load security with its default function". */
      fn?: string;
      args: Record<string, string>;
    }
  | { kind: 'error'; message: string };

const TICKER_RE = /^[A-Z0-9][A-Z0-9.&_-]{0,19}$/;

const isAssetClass = (t: string): t is AssetClass =>
  (ASSET_CLASSES as readonly string[]).includes(t);
const isMarket = (t: string): t is Market => (MARKETS as readonly string[]).includes(t);

export function parseCommand(input: string): ParsedCommand {
  const raw = input.trim();
  if (raw === '') return { kind: 'empty' };

  if (/^\d{1,3}$/.test(raw)) return { kind: 'menu', item: Number(raw) };

  const args: Record<string, string> = {};
  const words: string[] = [];
  for (const part of raw.split(/\s+/)) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const key = part.slice(0, eq).toLowerCase();
      const value = part.slice(eq + 1);
      if (value === '') return { kind: 'error', message: `Missing value for "${key}"` };
      args[key] = value;
    } else {
      words.push(part.toUpperCase());
    }
  }

  // Help forms: "HELP", "HELP FA", "FA?"
  if (words[0] === 'HELP') {
    const target = words[1];
    if (target && !isFunction(target))
      return { kind: 'error', message: `Unknown function "${target}"` };
    return target ? { kind: 'help', fn: getFunction(target)!.mnemonic } : { kind: 'help' };
  }
  const last = words.at(-1);
  if (words.length === 1 && last?.endsWith('?')) {
    const target = last.slice(0, -1);
    if (!isFunction(target)) return { kind: 'error', message: `Unknown function "${target}"` };
    return { kind: 'help', fn: target };
  }

  if (words.length === 0) return { kind: 'error', message: 'Enter a security or function' };

  // Function is the last word if it is a known mnemonic.
  let fn: string | undefined;
  if (last && isFunction(last)) {
    fn = last;
    words.pop();
  }

  // Optional asset class directly before the function.
  let assetClass: AssetClass | undefined;
  const maybeClass = words.at(-1);
  if (maybeClass && isAssetClass(maybeClass)) {
    assetClass = maybeClass;
    words.pop();
  }

  if (words.length === 0) {
    if (assetClass) return { kind: 'error', message: `"${assetClass}" needs a security before it` };
    return { kind: 'run', fn, args };
  }

  if (words.length > 2) {
    return { kind: 'error', message: `Could not understand "${words.join(' ')}"` };
  }

  const [ticker, second] = words as [string, string | undefined];
  if (!TICKER_RE.test(ticker)) return { kind: 'error', message: `Invalid ticker "${ticker}"` };

  let market: Market | undefined;
  if (second !== undefined) {
    if (!isMarket(second)) return { kind: 'error', message: `Unknown market "${second}"` };
    market = second;
  }

  const security: SecurityRef = { ticker };
  if (market) security.market = market;
  if (assetClass) security.assetClass = assetClass;
  return { kind: 'run', security, fn, args };
}

/** Canonical display form, e.g. "AAPL US Equity". */
const CLASS_LABELS: Record<AssetClass, string> = {
  EQUITY: 'Equity',
  INDEX: 'Index',
  FX: 'FX',
  CRYPTO: 'Crypto',
  GOVT: 'Govt',
  ETF: 'ETF',
  CMDTY: 'Comdty',
};

export function formatSecurity(sec: SecurityRef): string {
  const clsLabel = CLASS_LABELS[sec.assetClass ?? 'EQUITY'];
  return [sec.ticker, sec.market, clsLabel].filter(Boolean).join(' ');
}
