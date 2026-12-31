'use client';

import { Button, Change, cx, EmptyState } from '@/features/site/ui';
import { tradingApi, type Mark } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyReply,
  heldQuantity,
  settleExpired,
  summarise,
  useAccount,
  valueOf,
  winRate,
  type Order,
  type Position,
} from './account';
import { Fact, money, Panel, TD, TH } from './parts';
import type { Go } from './trading-view';

const MAX_MARKS = 40; // the API's limit for one request

async function markAll(positions: Position[]): Promise<Record<string, Mark>> {
  const out: Record<string, Mark> = {};
  for (let i = 0; i < positions.length; i += MAX_MARKS) {
    const part = positions.slice(i, i + MAX_MARKS);
    const { data } = await tradingApi.mark(
      part.map((p) => ({ symbol: p.symbol, option: p.option })),
    );
    part.forEach((p, k) => {
      if (data[k]) out[p.key] = data[k];
    });
  }
  return out;
}

const nameOf = (p: { symbol: string; option?: Position['option'] }) =>
  p.option ? `${p.symbol.split(' ')[0]} ${p.option.strike} ${p.option.kind}` : p.symbol;

export function AccountView({ go }: { go: Go }) {
  const { account, set, reset } = useAccount();
  const [asking, setAsking] = useState(false);
  const checking = useRef(false);
  const keys = account.positions.map((p) => p.key).sort();
  const q = useQuery({
    queryKey: ['trading', 'marks', keys],
    queryFn: () => markAll(useAccount.getState().account.positions),
    enabled: keys.length > 0,
    refetchInterval: 60_000,
  });
  const marks = q.data ?? {};

  // Expired options pay out the first time a mark says so.
  useEffect(() => {
    if (q.data) set((a) => settleExpired(a, q.data, new Date().toISOString()));
  }, [q.data, set]);

  /** Tries every waiting order again, one at a time so each sees the cash left by the last. */
  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const waiting = useAccount
        .getState()
        .account.orders.filter((o) => o.status === 'waiting')
        .reverse();
      for (const o of waiting) {
        const a = useAccount.getState().account;
        try {
          const { data } = await tradingApi.order({
            ...o.request,
            cash: a.cash[o.currency] ?? 0,
            held: heldQuantity(a, o.request.symbol, o.request.option),
          });
          // It may have been cancelled while the price was on its way.
          const still = useAccount
            .getState()
            .account.orders.some((x) => x.id === o.id && x.status === 'waiting');
          if (still && data.status !== 'waiting')
            set((now) => applyReply(now, o.request, data, o.id, new Date().toISOString()));
        } catch {
          /* left waiting; the next visit tries again */
        }
      }
    } finally {
      checking.current = false;
    }
  }, [set]);
  useEffect(() => void check(), [check]);

  const cancel = (id: string) =>
    set((a) => ({
      ...a,
      orders: a.orders.map((o) => (o.id === id ? { ...o, status: 'cancelled' } : o)),
    }));

  const used = Object.keys(account.cash).filter(
    (c) =>
      c === 'USD' ||
      account.positions.some((p) => p.currency === c) ||
      account.orders.some((o) => o.currency === c),
  );
  const { wins, closed } = winRate(account);
  return (
    <div className="space-y-6">
      {used.map((c) => {
        const s = summarise(account, marks, c);
        return (
          <Panel
            key={c}
            title="Practice account"
            lede="Pretend money, saved in this browser only. Nothing here reaches a real market."
            action={
              c === 'USD' &&
              (asking ? (
                <span className="flex flex-wrap items-center gap-2 text-[14px] text-site-ink">
                  Erase everything?
                  <Button
                    size="sm"
                    onClick={() => {
                      reset();
                      setAsking(false);
                    }}
                  >
                    Erase
                  </Button>
                  <Button size="sm" variant="white" onClick={() => setAsking(false)}>
                    Keep it
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
                  Start over
                </Button>
              ))
            }
          >
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Fact
                label="Total"
                value={money(s.total, c)}
                foot={
                  <>
                    <Change fraction={s.change} /> since the start
                  </>
                }
              />
              <Fact label="Cash" value={money(s.cash, c)} />
              <Fact
                label="Invested"
                value={money(s.invested, c)}
                foot={s.unpriced ? `${s.unpriced} without a price, shown at cost` : undefined}
              />
              <Fact label="Closed trades in profit" value={closed ? `${wins} of ${closed}` : '—'} />
            </dl>
          </Panel>
        );
      })}
      <Panel title="Holdings">
        {account.positions.length ? (
          <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
            <table className="w-full min-w-[620px] text-[14px]">
              <thead className="border-b border-site-hairline">
                <tr>
                  <th className={`${TH} text-left`}>Name</th>
                  {['Quantity', 'Paid each', 'Price', 'Value', 'Profit or loss'].map((h) => (
                    <th key={h} className={cx(TH, 'text-right')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {account.positions.map((p) => {
                  const price = marks[p.key]?.price ?? null;
                  const value = price == null ? null : valueOf(p, price);
                  return (
                    <tr key={p.key} className="border-b border-site-hairline/70">
                      <td className={TD}>
                        <button
                          type="button"
                          className="link-slide font-medium text-site-ink"
                          onClick={() =>
                            go({ tab: p.option ? 'options' : 'stock', symbol: p.symbol })
                          }
                        >
                          {nameOf(p)}
                        </button>
                        <span className="block text-[12.5px] text-site-ink-muted">
                          {p.option ? `expires ${p.option.expiry}` : p.name}
                        </span>
                      </td>
                      <td className={cx(TD, 'tabular text-right')}>
                        {p.quantity.toLocaleString()}
                      </td>
                      <td className={cx(TD, 'tabular text-right')}>
                        {money(p.cost / (p.quantity * p.multiplier), p.currency)}
                      </td>
                      <td className={cx(TD, 'tabular text-right')}>
                        {q.isPending ? '…' : money(price, p.currency)}
                      </td>
                      <td className={cx(TD, 'tabular text-right')}>{money(value, p.currency)}</td>
                      <td className={cx(TD, 'text-right')}>
                        {value == null ? (
                          '—'
                        ) : (
                          <>
                            <span className="tabular block text-site-ink">
                              {money(value - p.cost, p.currency, 2)}
                            </span>
                            <Change fraction={p.cost ? value / p.cost - 1 : 0} />
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            compact
            title="Nothing bought yet"
            action={
              <Button size="sm" onClick={() => go({ tab: 'ideas' })}>
                Browse ideas
              </Button>
            }
          >
            Open a stock and place a practice order to see how fees, sizing and timing work.
          </EmptyState>
        )}
      </Panel>
      {account.orders.length > 0 && (
        <Panel
          title="Orders"
          lede="Waiting orders are checked when you open this page, not around the clock."
          action={
            account.orders.some((o) => o.status === 'waiting') && (
              <Button size="sm" variant="white" onClick={() => void check()}>
                Check now
              </Button>
            )
          }
        >
          <ul className="divide-y divide-site-hairline">
            {account.orders.slice(0, 50).map((o) => (
              <OrderRow key={o.id} o={o} onCancel={() => cancel(o.id)} />
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

const STATUS: Record<Order['status'], string> = {
  filled: 'Filled',
  waiting: 'Waiting',
  rejected: 'Not accepted',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

function OrderRow({ o, onCancel }: { o: Order; onCancel: () => void }) {
  const r = o.request;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 text-[14px]">
      <div className="min-w-0">
        <p className="text-site-ink">
          {o.status === 'expired' ? 'Settled' : r.side === 'buy' ? 'Buy' : 'Sell'}{' '}
          {r.quantity.toLocaleString()} {nameOf(r)}
          {r.order_type !== 'market' && r.trigger
            ? `, ${r.order_type} at ${money(r.trigger, o.currency)}`
            : ''}
        </p>
        <p className="text-[12.5px] text-site-ink-muted">
          {new Date(o.at).toLocaleString()}
          {o.reason && o.status !== 'waiting' ? `. ${o.reason}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-4">
        {o.fill != null && (
          <span className="tabular text-site-ink-muted">at {money(o.fill, o.currency)}</span>
        )}
        {o.realised != null && (
          <span className={cx('tabular', o.realised >= 0 ? 'text-site-leaf' : 'text-site-coral')}>
            {o.realised >= 0 ? '+' : ''}
            {money(o.realised, o.currency, 2)}
          </span>
        )}
        <span className="text-site-ink">{STATUS[o.status]}</span>
        {o.status === 'waiting' && (
          <button type="button" onClick={onCancel} className="link-slide text-site-tide">
            Cancel
          </button>
        )}
      </div>
    </li>
  );
}
