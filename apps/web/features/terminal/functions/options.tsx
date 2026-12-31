'use client';

import { formatNumber, type PanelState } from '@kuber/core';
import { SERIES_VARS } from '@kuber/ui';
import { nearest, PRESETS } from '@/features/trading/strategies';
import { tradingApi, type Chain, type Kind, type Leg, type OptionSide } from '@/lib/api/trading';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useSecurity } from '../data/hooks';
import { useDataMode } from '../data/mode';
import { FIELD, Kpis, Note, Toolbar } from './table';
import {
  errorText,
  KpiTile,
  LiveOnly,
  Pills,
  SectionLabel,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';
import { XyChart } from './xy-chart';

const n2 = (v: number) => formatNumber(v, { decimals: 2 });
const share = (v: number) => `${Math.round(v * 100)}%`;

function useChain(panel: PanelState, expiry: string | undefined) {
  const live = useDataMode((s) => s.mode) === 'live';
  const security = useSecurity(panel.security);
  const symbol = security.data?.display;
  const q = useQuery({
    queryKey: ['trading', 'chain', symbol, expiry],
    queryFn: ({ signal }) => tradingApi.chain(symbol!, expiry, signal),
    enabled: live && !!symbol,
    staleTime: 60_000,
    retry: 0,
    placeholderData: keepPreviousData,
  });
  let fallback: React.ReactNode = null;
  if (useDataMode.getState().mode === 'sample') fallback = <LiveOnly />;
  else if (security.data === null)
    fallback = <ViewMessage tone="error">No matching security.</ViewMessage>;
  else if (q.error) fallback = <ViewMessage tone="error">{errorText(q.error)}</ViewMessage>;
  else if (!q.data) fallback = <ViewLoading />;
  return { chain: q.data?.data ?? null, meta: q.data?.meta, fallback };
}

function Expiry({ c, onChange }: { c: Chain; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-text-2">
      Expiry
      <select value={c.expiry} onChange={(e) => onChange(e.target.value)} className={FIELD}>
        {c.expiries.map((e) => (
          <option key={e}>{e}</option>
        ))}
      </select>
    </label>
  );
}

// ── OMON ─────────────────────────────────────────────────────────────────────

const COLUMNS = {
  price: [
    ['Bid', (o: OptionSide) => n2(o.bid)],
    ['Ask', (o: OptionSide) => n2(o.ask)],
    ['Delta', (o: OptionSide) => (Math.abs(o.delta) < 0.005 ? 0 : o.delta).toFixed(2)],
  ],
  greeks: [
    ['Gamma', (o: OptionSide) => o.gamma.toFixed(4)],
    ['Theta', (o: OptionSide) => o.theta.toFixed(3)],
    ['Vega', (o: OptionSide) => o.vega.toFixed(3)],
    ['Chance', (o: OptionSide) => share(o.prob_itm)],
  ],
} as const;

export function OmonView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const [expiry, setExpiry] = useState<string | undefined>(panel.args.expiry);
  const [show, setShow] = useState<keyof typeof COLUMNS>('price');
  const { chain: c, meta, fallback } = useChain(panel, expiry);
  const middle = useRef<HTMLTableRowElement>(null);
  const spot = c?.spot;
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would take for a clean-up.
    middle.current?.scrollIntoView({ block: 'center' });
  }, [spot, c?.expiry]);
  if (fallback || !c) return fallback;
  const atm = nearest(c.rows, c.spot);
  const cols = COLUMNS[show];
  const side = (kind: Kind, r: Chain['rows'][number]) => {
    const inMoney = kind === 'call' ? r.strike < c.spot : r.strike > c.spot;
    const cells = cols.map(([name, f]) => (
      <td
        key={kind + name}
        className={`tabular px-2 py-0.5 text-right font-mono ${inMoney ? 'bg-surface-2' : ''}`}
      >
        {f(r[kind])}
      </td>
    ));
    return kind === 'call' ? cells.reverse() : cells;
  };
  const heads = cols.map(([name]) => name);
  return (
    <ViewShell footer={<ViewFooter source={meta?.source ?? undefined} asOf={meta?.as_of} />}>
      <div className="sticky top-0 z-10 bg-surface">
        <Toolbar>
          <span className="font-mono font-semibold">
            {c.symbol} {n2(c.spot)}
          </span>
          <Expiry c={c} onChange={setExpiry} />
          <span className="text-text-2">
            {Math.round(c.days)} days · volatility {share(c.volatility)} · {c.multiplier} per
            contract
          </span>
          <button
            onClick={() => open(`${c.symbol} OVME`)}
            className="font-semibold text-blue-600 hover:underline"
          >
            Build a position
          </button>
          <div className="ml-auto">
            <Pills
              items={[
                { key: 'price', label: 'Prices' },
                { key: 'greeks', label: 'Greeks' },
              ]}
              value={show}
              onChange={setShow}
              label="Columns"
            />
          </div>
        </Toolbar>
        <p className="border-b border-line bg-amber-50 px-3 py-1 text-[0.6875rem] text-text">
          Model prices, not market quotes. Real options usually cost more.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[0.75rem]">
          <thead className="border-b border-line text-[0.625rem] uppercase text-text-3">
            <tr>
              <th colSpan={cols.length} className="pt-1 text-center text-text">
                Calls
              </th>
              <td />
              <th colSpan={cols.length} className="pt-1 text-center text-text">
                Puts
              </th>
            </tr>
            <tr>
              {[...heads].reverse().map((h) => (
                <th key={`c${h}`} className="px-2 py-1 text-right">
                  {h}
                </th>
              ))}
              <th className="px-2 py-1 text-center">Strike</th>
              {heads.map((h) => (
                <th key={`p${h}`} className="px-2 py-1 text-right">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c.rows.map((r, i) => (
              <tr
                key={r.strike}
                ref={i === atm ? middle : undefined}
                className="border-b border-line/60"
              >
                {side('call', r)}
                <th
                  scope="row"
                  className={`tabular px-2 py-0.5 text-center font-mono font-semibold ${
                    i === atm ? 'bg-amber-500 text-ink-900' : 'text-amber-text'
                  }`}
                >
                  {r.strike}
                </th>
                {side('put', r)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        Shaded options already have value. The highlighted strike is closest to the price.{' '}
        {meta?.note}
      </Note>
    </ViewShell>
  );
}

// ── OVME ─────────────────────────────────────────────────────────────────────

const MAX_LEGS = 6;

export function OvmeView({ panel }: { panel: PanelState }) {
  const [expiry, setExpiry] = useState<string | undefined>(panel.args.expiry);
  const { chain: c, fallback } = useChain(panel, expiry);
  if (fallback || !c) return fallback;
  return <Position key={`${c.symbol}${c.expiry}`} c={c} onExpiry={setExpiry} />;
}

function Position({ c, onExpiry }: { c: Chain; onExpiry: (v: string) => void }) {
  const atm = nearest(c.rows, c.spot);
  const at = (n: number) => c.rows[Math.max(0, Math.min(c.rows.length - 1, atm + n))]!.strike;
  const [preset, setPreset] = useState<string>(PRESETS[0]!.name);
  const [legs, setLegs] = useState<Leg[]>(() => PRESETS[0]!.legs(at));
  const chosen = PRESETS.find((p) => p.name === preset);
  const q = useQuery({
    queryKey: ['trading', 'strategy', c.symbol, c.expiry, JSON.stringify(legs), c.spot],
    queryFn: ({ signal }) =>
      tradingApi.strategy({ symbol: c.symbol, expiry: c.expiry, legs }, signal),
    enabled: legs.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const s = legs.length ? q.data?.data : undefined;
  const edit = (i: number, change: Partial<Leg>) => {
    setPreset('');
    setLegs(legs.map((l, k) => (k === i ? { ...l, ...change } : l)));
  };
  const cash = (v: number) =>
    `${v < 0 ? '−' : ''}${formatNumber(Math.abs(v), { decimals: 0 })} ${c.currency}`;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data?.meta.source ?? 'KUBER pricing model'}
          asOf={q.data?.meta.as_of}
          note="Model prices, before fees"
        />
      }
    >
      <Toolbar>
        <span className="font-mono font-semibold">
          {c.symbol} {n2(c.spot)}
        </span>
        <Expiry c={c} onChange={onExpiry} />
        <label className="flex items-center gap-1.5 text-text-2">
          Position
          <select
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value);
              setLegs(PRESETS.find((p) => p.name === e.target.value)!.legs(at));
            }}
            className={FIELD}
          >
            {!preset && <option value="">Your own</option>}
            {PRESETS.map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
          </select>
        </label>
      </Toolbar>
      {chosen && <Note>{chosen.use}</Note>}
      <ul className="space-y-1 px-3 py-2" aria-label="Parts of the position">
        {legs.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center gap-1.5 text-[0.75rem]">
            <select
              aria-label="Buy or sell"
              value={l.side}
              onChange={(e) => edit(i, { side: e.target.value as Leg['side'] })}
              className={FIELD}
            >
              <option value="buy">Buy</option>
              <option value="sell">Sell</option>
            </select>
            <input
              aria-label="Contracts"
              type="number"
              min={1}
              max={1000}
              value={l.contracts}
              onChange={(e) =>
                edit(i, {
                  contracts: Math.max(1, Math.min(1000, Math.round(Number(e.target.value)) || 1)),
                })
              }
              className={`${FIELD} w-16`}
            />
            <select
              aria-label="Kind"
              value={l.kind}
              onChange={(e) => {
                const kind = e.target.value as Leg['kind'];
                edit(i, { kind, strike: kind === 'stock' ? 0 : l.strike || at(0) });
              }}
              className={FIELD}
            >
              <option value="call">call</option>
              <option value="put">put</option>
              <option value="stock">× {c.multiplier} shares</option>
            </select>
            {l.kind !== 'stock' && (
              <select
                aria-label="Strike"
                value={l.strike}
                onChange={(e) => edit(i, { strike: Number(e.target.value) })}
                className={FIELD}
              >
                {c.rows.map((r) => (
                  <option key={r.strike}>{r.strike}</option>
                ))}
              </select>
            )}
            {legs.length > 1 && (
              <button
                onClick={() => {
                  setPreset('');
                  setLegs(legs.filter((_, k) => k !== i));
                }}
                className="px-1 text-text-3 hover:text-down"
              >
                Remove
              </button>
            )}
          </li>
        ))}
        {legs.length < MAX_LEGS && (
          <li>
            <button
              onClick={() => {
                setPreset('');
                setLegs([...legs, { kind: 'call', side: 'buy', strike: at(0), contracts: 1 }]);
              }}
              className="text-[0.75rem] font-semibold text-blue-600 hover:underline"
            >
              Add a part
            </button>
          </li>
        )}
      </ul>
      {q.error ? (
        <ViewMessage tone="error">{errorText(q.error)}</ViewMessage>
      ) : !s ? (
        <ViewLoading />
      ) : (
        <div className={q.isPlaceholderData ? 'opacity-60' : undefined}>
          <Kpis>
            <KpiTile
              label="Most you can make"
              value={s.max_profit == null ? 'No limit' : cash(s.max_profit)}
            />
            <KpiTile
              label="Most you can lose"
              value={s.max_loss == null ? 'No limit' : cash(Math.abs(s.max_loss))}
            />
            <KpiTile label="Breaks even at" value={s.breakevens.map(n2).join(', ') || '—'} />
            <KpiTile
              label="Chance of profit"
              value={share(s.prob_of_profit)}
              sub="model estimate"
            />
          </Kpis>
          <SectionLabel>Profit or loss by price</SectionLabel>
          <XyChart
            x={s.prices}
            lines={[
              { name: 'On expiry day', color: SERIES_VARS[0]!, y: s.at_expiry },
              { name: 'Today', color: SERIES_VARS[1]!, y: s.today, dashed: true },
            ]}
            marker={{ at: s.spot, label: 'Price now' }}
            label="Profit or loss of the position across prices, on expiry day and today"
            formatX={(v) => formatNumber(v, { decimals: v < 10 ? 2 : 0 })}
            formatY={(v) => formatNumber(v, { decimals: 0 })}
          />
          <Kpis>
            {(['delta', 'gamma', 'theta', 'vega'] as const).map((g) => (
              <KpiTile
                key={g}
                label={g}
                value={formatNumber(s.greeks[g], { decimals: g === 'gamma' ? 4 : 2 })}
              />
            ))}
          </Kpis>
        </div>
      )}
      <Note>
        Most people lose money on options: in India, 87.7% of individual futures and options traders
        lost money in the year to March 2026 (SEBI).
      </Note>
    </ViewShell>
  );
}
