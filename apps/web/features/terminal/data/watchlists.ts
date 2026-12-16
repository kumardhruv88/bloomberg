'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Named watchlists, kept in this browser. Pure helpers below; the store wraps them. */

export const MAX_SYMBOLS = 60;
export const MAX_LISTS = 20;

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
}

export const DEFAULT_WATCHLIST: Watchlist = {
  id: 'core',
  name: 'Core',
  symbols: [
    'AAPL US',
    'MSFT US',
    'NVDA US',
    'JPM US',
    'GS US',
    'RELIANCE IN',
    'TCS IN',
    'HDFCBANK IN',
    'INFY IN',
    'BAJFINANCE IN',
    'BTCUSD',
    'EURUSD',
  ],
};

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.&_-]{0,19}( [A-Z]{2})?$/;

/** "tcs_in" / " TCS   IN " / "TCS+IN" → "TCS IN"; null when it cannot be a symbol. */
export function normaliseSymbol(raw: string): string | null {
  const s = raw.replace(/[_+]/g, ' ').trim().toUpperCase().replace(/\s+/g, ' ');
  return SYMBOL_RE.test(s) ? s : null;
}

/** Splits "TCS_IN,INFY_IN" or "TCS IN, INFY IN" into symbols. */
export function parseSymbolList(raw: string): string[] {
  return raw
    .split(/[,;]/)
    .map(normaliseSymbol)
    .filter((s): s is string => s !== null);
}

export function addSymbols(list: Watchlist, symbols: string[]): Watchlist {
  const next = [...list.symbols];
  for (const s of symbols) if (!next.includes(s)) next.push(s);
  return { ...list, symbols: next.slice(0, MAX_SYMBOLS) };
}

export function removeSymbol(list: Watchlist, symbol: string): Watchlist {
  return { ...list, symbols: list.symbols.filter((s) => s !== symbol) };
}

export function moveSymbol(list: Watchlist, symbol: string, by: -1 | 1): Watchlist {
  const i = list.symbols.indexOf(symbol);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.symbols.length) return list;
  const symbols = [...list.symbols];
  [symbols[i], symbols[j]] = [symbols[j]!, symbols[i]!];
  return { ...list, symbols };
}

export function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'list'
  );
}

export function uniqueId(name: string, taken: string[]): string {
  const base = slug(name);
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** Finds a list by id or by name, case-insensitively. */
export function findList(lists: Watchlist[], key: string): Watchlist | undefined {
  const k = key.replace(/[_+]/g, ' ').trim().toLowerCase();
  return lists.find((l) => l.id === k || l.name.toLowerCase() === k || l.id === slug(k));
}

interface WatchlistState {
  lists: Watchlist[];
  active: string;
  setActive: (id: string) => void;
  add: (id: string, symbols: string[]) => void;
  remove: (id: string, symbol: string) => void;
  move: (id: string, symbol: string, by: -1 | 1) => void;
  create: (name: string) => string | null;
  rename: (id: string, name: string) => void;
  drop: (id: string) => void;
}

function update(lists: Watchlist[], id: string, fn: (l: Watchlist) => Watchlist): Watchlist[] {
  return lists.map((l) => (l.id === id ? fn(l) : l));
}

export const useWatchlists = create<WatchlistState>()(
  persist(
    (set, get) => ({
      lists: [DEFAULT_WATCHLIST],
      active: DEFAULT_WATCHLIST.id,
      setActive: (active) => {
        if (get().lists.some((l) => l.id === active)) set({ active });
      },
      add: (id, symbols) =>
        set((s) => ({ lists: update(s.lists, id, (l) => addSymbols(l, symbols)) })),
      remove: (id, symbol) =>
        set((s) => ({ lists: update(s.lists, id, (l) => removeSymbol(l, symbol)) })),
      move: (id, symbol, by) =>
        set((s) => ({ lists: update(s.lists, id, (l) => moveSymbol(l, symbol, by)) })),
      create: (name) => {
        const clean = name.trim().slice(0, 30);
        const { lists } = get();
        if (!clean || lists.length >= MAX_LISTS) return null;
        const existing = findList(lists, clean);
        if (existing) {
          set({ active: existing.id });
          return existing.id;
        }
        const id = uniqueId(
          clean,
          lists.map((l) => l.id),
        );
        set({ lists: [...lists, { id, name: clean, symbols: [] }], active: id });
        return id;
      },
      rename: (id, name) => {
        const clean = name.trim().slice(0, 30);
        if (clean) set((s) => ({ lists: update(s.lists, id, (l) => ({ ...l, name: clean })) }));
      },
      drop: (id) =>
        set((s) => {
          if (s.lists.length <= 1) return s;
          const lists = s.lists.filter((l) => l.id !== id);
          return { lists, active: s.active === id ? lists[0]!.id : s.active };
        }),
    }),
    { name: 'kuber.watchlists.v1', storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
