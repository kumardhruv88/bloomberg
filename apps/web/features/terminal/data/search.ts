import { FUNCTIONS, getFunction, type FunctionMeta } from '@kuber/core';
import { UNIVERSE, securityLabel, toRef, type SampleSecurity } from './sample';

export type Suggestion =
  | {
      type: 'security';
      key: string;
      label: string;
      detail: string;
      command: string;
      sec: SampleSecurity;
    }
  | {
      type: 'function';
      key: string;
      label: string;
      detail: string;
      command: string;
      fn: FunctionMeta;
    };

const MAX = 8;

function matchSecurities(q: string): SampleSecurity[] {
  const query = q.toUpperCase();
  if (!query) return [];
  const scored = UNIVERSE.map((s) => {
    const label = securityLabel(s).toUpperCase();
    const name = s.name.toUpperCase();
    let score = 0;
    if (s.ticker === query || label === query) score = 100;
    else if (s.ticker.startsWith(query) || label.startsWith(query)) score = 80;
    else if (name.startsWith(query)) score = 60;
    else if (name.includes(query)) score = 40;
    return { s, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score || (b.s.mktCap ?? 0) - (a.s.mktCap ?? 0));
  return scored.map((x) => x.s);
}

function matchFunctions(q: string, requireGlobal: boolean): FunctionMeta[] {
  const query = q.toUpperCase();
  const lower = q.toLowerCase();
  const scored = FUNCTIONS.filter((f) => !requireGlobal || !f.requiresSecurity)
    .map((f) => {
      let score = 0;
      if (!query) score = f.phase === 'P0' ? 10 : 1;
      else if (f.mnemonic === query) score = 100;
      else if (f.mnemonic.startsWith(query)) score = 80;
      else if (f.name.toLowerCase().includes(lower)) score = 50;
      else if (f.keywords?.some((k) => k.includes(lower))) score = 30;
      return { f, score };
    })
    .filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.f);
}

/** Try to resolve leading words ("AAPL US", "BTCUSD") to a known security. */
function resolvePrefix(words: string[]): { sec: SampleSecurity; used: number } | undefined {
  const [first, second] = words;
  if (!first) return undefined;
  const t = first.toUpperCase();
  if (second) {
    const m = second.toUpperCase();
    const withMarket = UNIVERSE.find((s) => s.ticker === t && s.market === m);
    if (withMarket) return { sec: withMarket, used: 2 };
  }
  const plain = UNIVERSE.find((s) => s.ticker === t);
  return plain ? { sec: plain, used: 1 } : undefined;
}

function fnSuggestion(fn: FunctionMeta, prefix: string): Suggestion {
  return {
    type: 'function',
    key: `fn:${prefix}${fn.mnemonic}`,
    label: `${prefix}${fn.mnemonic}`,
    detail: fn.name,
    command: `${prefix}${fn.mnemonic}`,
    fn,
  };
}

export function suggest(input: string): Suggestion[] {
  const text = input.trimStart();
  const words = text.split(/\s+/).filter(Boolean);
  const endsWithSpace = /\s$/.test(input);

  // "AAPL US " or "AAPL US F" → functions for that security
  const prefix = resolvePrefix(words);
  if (prefix && (words.length > prefix.used || endsWithSpace)) {
    const rest = words.slice(prefix.used);
    if (rest.length <= 1) {
      const head = `${securityLabel(prefix.sec)} `;
      return matchFunctions(rest[0] ?? '', false)
        .slice(0, MAX)
        .map((f) => fnSuggestion(f, head));
    }
    return [];
  }

  if (words.length === 0) {
    return matchFunctions('', true)
      .slice(0, MAX)
      .map((f) => fnSuggestion(f, ''));
  }

  const query = words.join(' ');
  const secs = matchSecurities(query)
    .slice(0, 5)
    .map<Suggestion>((s) => ({
      type: 'security',
      key: `sec:${securityLabel(s)}`,
      label: securityLabel(s),
      detail: s.name,
      command: securityLabel(s) + (s.assetClass === 'EQUITY' ? '' : ` ${toRef(s).assetClass}`),
      sec: s,
    }));
  const fns = words.length === 1 ? matchFunctions(query, false).slice(0, MAX - secs.length) : [];
  const exactFn = words.length === 1 ? getFunction(query) : undefined;
  const fnSuggestions = fns.map((f) => fnSuggestion(f, ''));
  // Exact mnemonic first, then securities, then other functions.
  return exactFn
    ? [...fnSuggestions.slice(0, 1), ...secs, ...fnSuggestions.slice(1)]
    : [...secs, ...fnSuggestions];
}
