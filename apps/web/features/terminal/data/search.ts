/**
 * Command-line autocomplete. Pure: security results come from the active DataSource
 * (live API or sample), so this logic is identical online and offline.
 */
import { ASSET_CLASSES, FUNCTIONS, MARKETS, getFunction, type FunctionMeta } from '@kuber/core';
import { commandRef, type SecurityInfo } from './source';

export type Suggestion =
  | {
      type: 'security';
      key: string;
      label: string;
      detail: string;
      command: string;
      info: SecurityInfo;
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
const isMarket = (w?: string) => !!w && (MARKETS as readonly string[]).includes(w);
const isClass = (w?: string) => !!w && (ASSET_CLASSES as readonly string[]).includes(w);

function matchFunctions(q: string, globalOnly: boolean): FunctionMeta[] {
  const query = q.toUpperCase();
  const lower = q.toLowerCase();
  return FUNCTIONS.filter((f) => !globalOnly || !f.requiresSecurity)
    .map((f) => {
      let score = 0;
      if (!query) score = f.phase === 'P0' ? 10 : 1;
      else if (f.mnemonic === query) score = 100;
      else if (f.mnemonic.startsWith(query)) score = 80;
      else if (f.name.toLowerCase().includes(lower)) score = 50;
      else if (f.keywords?.some((k) => k.includes(lower))) score = 30;
      return { f, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.f);
}

function fnSuggestion(fn: FunctionMeta, prefix: string): Suggestion {
  const command = `${prefix}${fn.mnemonic}`;
  return { type: 'function', key: `fn:${command}`, label: command, detail: fn.name, command, fn };
}

function secSuggestion(info: SecurityInfo): Suggestion {
  return {
    type: 'security',
    key: `sec:${info.id}`,
    label: info.display,
    detail: info.name,
    command: commandRef(info),
    info,
  };
}

/**
 * @param input       raw command-line text
 * @param securities  search results for `input` from the active data source
 */
export function suggest(input: string, securities: SecurityInfo[]): Suggestion[] {
  const words = input.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const trailingSpace = /\s$/.test(input);

  if (words.length === 0) {
    return matchFunctions('', true)
      .slice(0, MAX)
      .map((f) => fnSuggestion(f, ''));
  }

  // Security context: "AAPL US " or "TCS IN F" → functions for that security.
  const [first, second] = words;
  const hasMarket = isMarket(second);
  const match = securities.find((s) => s.ticker === first && (!hasMarket || s.market === second));
  if (match) {
    let used = hasMarket ? 2 : 1;
    if (isClass(words[used])) used += 1;
    const rest = words.slice(used);
    if ((rest.length === 0 && trailingSpace) || (rest.length === 1 && !trailingSpace)) {
      return matchFunctions(rest[0] ?? '', false)
        .slice(0, MAX)
        .map((f) => fnSuggestion(f, `${commandRef(match)} `));
    }
    if (rest.length > 1) return [];
  }

  const secs = securities.slice(0, 5).map(secSuggestion);
  const fns = words.length === 1 ? matchFunctions(first!, false) : [];
  const fnItems = fns.slice(0, MAX - secs.length).map((f) => fnSuggestion(f, ''));
  // An exact mnemonic ("FA") goes first; otherwise securities lead.
  return getFunction(first!) && words.length === 1
    ? [...fnItems.slice(0, 1), ...secs, ...fnItems.slice(1)]
    : [...secs, ...fnItems];
}
