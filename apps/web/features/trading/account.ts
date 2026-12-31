'use client';

import type { Contract, Mark, OrderReply, OrderRequest } from '@/lib/api/trading';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * The practice account. It lives in this browser only: the API prices each order and stores
 * nothing. The functions above the store are pure so the money arithmetic is tested alone.
 */

export const OPENING: Record<string, number> = { USD: 100_000, INR: 1_000_000 };

export interface Position {
  key: string;
  symbol: string;
  name: string;
  currency: string;
  option: Contract | null;
  /** Shares, coins or contracts. */
  quantity: number;
  /** Shares or coins behind one unit of `quantity`: 100 for a US option contract. */
  multiplier: number;
  /** What the holding cost, fees included. */
  cost: number;
}

export interface Order {
  id: string;
  at: string;
  request: Omit<OrderRequest, 'cash' | 'held'>;
  status: 'filled' | 'waiting' | 'rejected' | 'cancelled' | 'expired';
  name: string;
  currency: string;
  fill: number | null;
  fees: number;
  /** Profit or loss realised by a sale or an expiry. */
  realised: number | null;
  reason: string | null;
}

export interface Account {
  cash: Record<string, number>;
  positions: Position[];
  orders: Order[];
}

export const emptyAccount = (): Account => ({ cash: { ...OPENING }, positions: [], orders: [] });

export function positionKey(symbol: string, option?: Contract | null): string {
  return option ? `${symbol}|${option.kind}|${option.strike}|${option.expiry}` : symbol;
}

export function heldQuantity(a: Account, symbol: string, option?: Contract | null): number {
  return a.positions.find((p) => p.key === positionKey(symbol, option))?.quantity ?? 0;
}

const tiny = (n: number) => Math.abs(n) < 1e-9;

/** Applies a reply from the order route. `id` updates a waiting order in place. */
export function applyReply(
  a: Account,
  request: Order['request'],
  reply: OrderReply,
  id: string,
  at: string,
): Account {
  const base: Order = {
    id,
    at,
    request: { ...request, symbol: reply.symbol },
    status: reply.status,
    name: reply.name,
    currency: reply.currency,
    fill: reply.status === 'filled' ? reply.fill_price : null,
    fees: reply.status === 'filled' ? reply.fee_total : 0,
    realised: null,
    reason: reply.reason,
  };
  const others = a.orders.filter((o) => o.id !== id);
  if (reply.status !== 'filled') return { ...a, orders: [base, ...others] };

  const key = positionKey(reply.symbol, request.option);
  const old = a.positions.find((p) => p.key === key);
  const rest = a.positions.filter((p) => p.key !== key);
  const cash = {
    ...a.cash,
    [reply.currency]: (a.cash[reply.currency] ?? 0) + reply.cash_change,
  };
  if (request.side === 'buy') {
    const next: Position = {
      key,
      symbol: reply.symbol,
      name: reply.name,
      currency: reply.currency,
      option: request.option ?? null,
      quantity: (old?.quantity ?? 0) + request.quantity,
      multiplier: reply.units / request.quantity,
      cost: (old?.cost ?? 0) - reply.cash_change,
    };
    return { cash, positions: [...rest, next], orders: [base, ...others] };
  }
  if (!old) return a;
  const part = Math.min(1, request.quantity / old.quantity);
  const left = old.quantity - request.quantity;
  return {
    cash,
    positions: tiny(left)
      ? rest
      : [...rest, { ...old, quantity: left, cost: old.cost * (1 - part) }],
    orders: [{ ...base, realised: reply.cash_change - old.cost * part }, ...others],
  };
}

export function valueOf(p: Position, price: number): number {
  return p.quantity * p.multiplier * price;
}

/** Pays out expired options at their final value and removes them. */
export function settleExpired(a: Account, marks: Record<string, Mark>, at: string): Account {
  const done = a.positions.filter((p) => marks[p.key]?.expired && marks[p.key]!.price !== null);
  if (!done.length) return a;
  const cash = { ...a.cash };
  const orders: Order[] = done.map((p) => {
    const price = marks[p.key]!.price!;
    const paid = valueOf(p, price);
    cash[p.currency] = (cash[p.currency] ?? 0) + paid;
    return {
      id: `${p.key}-expiry`,
      at,
      request: {
        symbol: p.symbol,
        side: 'sell',
        quantity: p.quantity,
        order_type: 'market',
        option: p.option,
      },
      status: 'expired',
      name: p.name,
      currency: p.currency,
      fill: price,
      fees: 0,
      realised: paid - p.cost,
      reason: price > 0 ? 'Settled at its value on expiry' : 'Expired worthless',
    };
  });
  return {
    cash,
    positions: a.positions.filter((p) => !done.includes(p)),
    orders: [...orders, ...a.orders],
  };
}

export interface Summary {
  currency: string;
  cash: number;
  invested: number;
  total: number;
  /** Change since the account opened, as a fraction. */
  change: number;
  /** Positions with no price right now, valued at cost. */
  unpriced: number;
}

export function summarise(a: Account, marks: Record<string, Mark>, currency: string): Summary {
  let invested = 0;
  let unpriced = 0;
  for (const p of a.positions.filter((x) => x.currency === currency)) {
    const price = marks[p.key]?.price;
    if (price == null) unpriced += 1;
    invested += price == null ? p.cost : valueOf(p, price);
  }
  const cash = a.cash[currency] ?? 0;
  const total = cash + invested;
  const opening = OPENING[currency] ?? 0;
  return { currency, cash, invested, total, change: opening ? total / opening - 1 : 0, unpriced };
}

/** The closing trades as a share of wins, for the summary strip. */
export function winRate(a: Account): { wins: number; closed: number } {
  const closed = a.orders.filter((o) => o.realised !== null);
  return { wins: closed.filter((o) => o.realised! > 0).length, closed: closed.length };
}

interface Store {
  account: Account;
  set: (fn: (a: Account) => Account) => void;
  reset: () => void;
}

const MAX_ORDERS = 300;

export const useAccount = create<Store>()(
  persist(
    (set) => ({
      account: emptyAccount(),
      set: (fn) =>
        set((s) => {
          const next = fn(s.account);
          return { account: { ...next, orders: next.orders.slice(0, MAX_ORDERS) } };
        }),
      reset: () => set({ account: emptyAccount() }),
    }),
    {
      name: 'kuber-practice-account',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
    },
  ),
);
