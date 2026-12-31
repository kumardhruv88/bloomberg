'use client';

import { Button, cx, Segmented, Select, SkeletonRows, SourceNote } from '@/features/site/ui';
import { tradingApi, type Chain, type Kind, type Leg } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LineChart } from './line-chart';
import { errorText, Fact, money, Panel, pct, SymbolSearch, TD, TH } from './parts';
import { Ticket } from './ticket';
import type { Go } from './trading-view';

const SEBI = 'https://www.sebi.gov.in/sebi_data/attachdocs/aug-2026/1787233506209.pdf';

/** Ready-made positions, as steps away from the strike nearest the price. */
export const PRESETS: { name: string; use: string; legs: (at: (n: number) => number) => Leg[] }[] =
  [
    {
      name: 'Buy a call',
      use: 'Gains if the price rises well above the strike. The most you can lose is what you pay.',
      legs: (k) => [{ kind: 'call', side: 'buy', strike: k(0), contracts: 1 }],
    },
    {
      name: 'Buy a put',
      use: 'Gains if the price falls well below the strike. The most you can lose is what you pay.',
      legs: (k) => [{ kind: 'put', side: 'buy', strike: k(0), contracts: 1 }],
    },
    {
      name: 'Covered call',
      use: 'You own the shares and are paid to cap their gain. You keep the risk of a fall.',
      legs: (k) => [
        { kind: 'stock', side: 'buy', strike: 0, contracts: 1 },
        { kind: 'call', side: 'sell', strike: k(2), contracts: 1 },
      ],
    },
    {
      name: 'Protective put',
      use: 'You own the shares and pay for a floor under them, like insurance.',
      legs: (k) => [
        { kind: 'stock', side: 'buy', strike: 0, contracts: 1 },
        { kind: 'put', side: 'buy', strike: k(-2), contracts: 1 },
      ],
    },
    {
      name: 'Bull call spread',
      use: 'A cheaper bet on a rise: selling a higher call pays part of the cost and caps the gain.',
      legs: (k) => [
        { kind: 'call', side: 'buy', strike: k(0), contracts: 1 },
        { kind: 'call', side: 'sell', strike: k(3), contracts: 1 },
      ],
    },
    {
      name: 'Straddle',
      use: 'Gains on a big move either way, and loses if the price stays put.',
      legs: (k) => [
        { kind: 'call', side: 'buy', strike: k(0), contracts: 1 },
        { kind: 'put', side: 'buy', strike: k(0), contracts: 1 },
      ],
    },
    {
      name: 'Iron condor',
      use: 'You are paid if the price stays in a range. A large move costs more than you were paid.',
      legs: (k) => [
        { kind: 'put', side: 'buy', strike: k(-4), contracts: 1 },
        { kind: 'put', side: 'sell', strike: k(-2), contracts: 1 },
        { kind: 'call', side: 'sell', strike: k(2), contracts: 1 },
        { kind: 'call', side: 'buy', strike: k(4), contracts: 1 },
      ],
    },
  ];

/** Index of the strike closest to the price. */
export function nearest(rows: { strike: number }[], spot: number): number {
  let best = 0;
  rows.forEach((r, i) => {
    if (Math.abs(r.strike - spot) < Math.abs(rows[best]!.strike - spot)) best = i;
  });
  return best;
}

export function Options({ symbol, go }: { symbol: string; go: Go }) {
  const [expiry, setExpiry] = useState<string>();
  const [picked, setPicked] = useState<{ kind: Kind; strike: number } | null>(null);
  const q = useQuery({
    queryKey: ['trading', 'chain', symbol, expiry],
    queryFn: ({ signal }) => tradingApi.chain(symbol, expiry, signal),
    staleTime: 60_000,
    retry: 0,
  });
  const c = q.data?.data;
  const row = c?.rows.find((r) => r.strike === picked?.strike);
  return (
    <div className="space-y-6">
      <p className="rounded-[18px] bg-site-gold-soft px-5 py-4 text-[14.5px] leading-relaxed text-site-ink">
        Most people lose money on options. In India, 87.7% of individual futures and options traders
        lost money in the year to March 2026, Rs 1.17 lakh each on average (
        <a href={SEBI} target="_blank" rel="noreferrer" className="link-slide text-site-tide">
          SEBI study
        </a>
        ).
      </p>
      <Panel
        title={c ? `${c.name} options` : 'Options'}
        lede="Prices come from a pricing model, not from the market. Real ones usually cost more."
        action={
          c && (
            <Select
              label="Expiry"
              className="w-full sm:w-56"
              value={c.expiry}
              onChange={(e) => {
                setPicked(null);
                setExpiry(e.target.value);
              }}
              options={c.expiries.map((d) => ({ value: d, label: day(d) }))}
            />
          )
        }
      >
        <SymbolSearch
          label="Choose a US or Indian stock or fund"
          placeholder="AAPL, SPY, RELIANCE…"
          onPick={(s) => {
            setPicked(null);
            setExpiry(undefined);
            go({ tab: 'options', symbol: s });
          }}
        />
        <div className="mt-6">
          {q.isError ? (
            <p role="alert" className="text-[15px] text-site-ink">
              {errorText(q.error, 'Options are unavailable for this security.')}
            </p>
          ) : !c ? (
            <SkeletonRows rows={8} />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Fact
                  label="Share price"
                  value={money(c.spot, c.currency)}
                  foot={c.lagged ? 'delayed' : undefined}
                />
                <Fact label="Days left" value={Math.round(c.days)} />
                <Fact
                  label="Assumed swings"
                  value={pct(c.volatility).replace('+', '')}
                  foot="a year"
                />
                <Fact label="Contract covers" value={c.multiplier} foot={`${c.style} style`} />
              </dl>
              <ChainTable
                c={c}
                picked={picked}
                onPick={(kind, strike) => setPicked({ kind, strike })}
              />
              <SourceNote
                source={q.data!.meta.source}
                asOf={q.data!.meta.as_of}
                note={q.data!.meta.note}
                advice
              />
            </>
          )}
        </div>
      </Panel>
      {c && picked && row && (
        <Panel
          title={`${c.symbol.split(' ')[0]} ${picked.strike} ${picked.kind}, ${day(c.expiry)}`}
          action={
            <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
              Close
            </Button>
          }
        >
          <div className="grid gap-8 md:grid-cols-2">
            <dl className="grid grid-cols-2 content-start gap-4">
              <Fact
                label="One contract costs"
                value={money(row[picked.kind].ask * c.multiplier, c.currency)}
              />
              <Fact
                label="Chance it ends with value"
                value={pct(row[picked.kind].prob_itm, 0).replace('+', '')}
                foot="model estimate"
              />
              <Fact
                label="Delta"
                value={row[picked.kind].delta.toFixed(2)}
                foot="move per 1 in the share"
              />
              <Fact
                label="Theta"
                value={row[picked.kind].theta.toFixed(3)}
                foot="change in value each day"
              />
              <Fact
                label="Gamma"
                value={row[picked.kind].gamma.toFixed(4)}
                foot="how fast delta moves"
              />
              <Fact
                label="Vega"
                value={row[picked.kind].vega.toFixed(3)}
                foot="per point of volatility"
              />
            </dl>
            {c.paper ? (
              <Ticket
                key={`${picked.kind}${picked.strike}${c.expiry}`}
                symbol={c.symbol}
                currency={c.currency}
                price={row[picked.kind].ask}
                multiplier={c.multiplier}
                option={{ ...picked, expiry: c.expiry }}
              />
            ) : (
              <p className="text-[14px] leading-relaxed text-site-ink-muted">
                Practice orders in Indian options are switched off. You can still explore payoffs
                below.
              </p>
            )}
          </div>
        </Panel>
      )}
      {c && <Lab key={`${c.symbol}${c.expiry}`} c={c} />}
    </div>
  );
}

function ChainTable({
  c,
  picked,
  onPick,
}: {
  c: Chain;
  picked: { kind: Kind; strike: number } | null;
  onPick: (kind: Kind, strike: number) => void;
}) {
  const atm = nearest(c.rows, c.spot);
  const cell = (kind: Kind, r: Chain['rows'][number]) => {
    const o = r[kind];
    const itm = kind === 'call' ? r.strike < c.spot : r.strike > c.spot;
    const on = picked?.kind === kind && picked.strike === r.strike;
    const cls = cx(TD, 'tabular text-right text-site-ink', itm && 'bg-site-tint');
    const price = (
      <td key="p" className={cls}>
        <button
          type="button"
          onClick={() => onPick(kind, r.strike)}
          aria-label={`${r.strike} ${kind}, buy at ${o.ask.toFixed(2)}`}
          aria-pressed={on}
          className={cx(
            'min-h-[36px] rounded-[9px] px-2.5 ring-1 transition-colors',
            on
              ? 'bg-site-ink text-white ring-site-ink'
              : 'bg-white text-site-ink ring-site-hairline hover:ring-site-ink',
          )}
        >
          {o.ask.toFixed(2)}
        </button>
      </td>
    );
    const rest = [
      <td key="b" className={cls}>
        {o.bid.toFixed(2)}
      </td>,
      <td key="d" className={cx(cls, 'text-site-ink-muted')}>
        {(Math.abs(o.delta) < 0.005 ? 0 : o.delta).toFixed(2)}
      </td>,
    ];
    // Mirror the columns so prices sit next to the strike on both sides.
    return kind === 'call' ? [...rest].reverse().concat(price) : [price, ...rest];
  };
  return (
    <div className="-mx-5 mt-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
      <table className="w-full min-w-[560px] text-[14px]">
        <thead>
          <tr className="text-[13px] text-site-ink">
            <th colSpan={3} className="pb-1 text-center font-semibold">
              Calls
            </th>
            <td />
            <th colSpan={3} className="pb-1 text-center font-semibold">
              Puts
            </th>
          </tr>
          <tr className="border-b border-site-hairline">
            {['Delta', 'Sell at', 'Buy at'].map((h) => (
              <th key={h} className={cx(TH, 'text-right')}>
                {h}
              </th>
            ))}
            <th className="px-3 py-2.5 text-center text-[12.5px] font-medium text-site-ink-muted">
              Strike
            </th>
            {['Buy at', 'Sell at', 'Delta'].map((h) => (
              <th key={h} className={cx(TH, 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {c.rows.map((r, i) => (
            <tr key={r.strike} className="border-b border-site-hairline/70">
              {cell('call', r)}
              <th
                scope="row"
                className={cx(
                  'tabular px-3 text-center font-semibold text-site-ink',
                  i === atm && 'underline decoration-site-leaf decoration-2 underline-offset-4',
                )}
              >
                {r.strike}
              </th>
              {cell('put', r)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12.5px] text-site-ink-muted">
        Shaded options already have value at today’s price. The underlined strike is closest to it.
        Prices are for one share.
      </p>
    </div>
  );
}

function Lab({ c }: { c: Chain }) {
  const [preset, setPreset] = useState(PRESETS[0]!.name);
  const chosen = PRESETS.find((p) => p.name === preset)!;
  const atm = nearest(c.rows, c.spot);
  const at = (n: number) => c.rows[Math.max(0, Math.min(c.rows.length - 1, atm + n))]!.strike;
  const legs = chosen.legs(at);
  const q = useQuery({
    queryKey: ['trading', 'strategy', c.symbol, c.expiry, preset, c.spot],
    queryFn: ({ signal }) =>
      tradingApi.strategy({ symbol: c.symbol, expiry: c.expiry, legs }, signal),
    staleTime: 60_000,
  });
  const s = q.data?.data;
  return (
    <Panel
      title="What a position could make or lose"
      lede="Pick a shape and see the result at every price, on expiry day and today."
    >
      <Segmented
        label="Position"
        size="sm"
        value={preset}
        onChange={setPreset}
        options={PRESETS.map((p) => ({ key: p.name, label: p.name }))}
      />
      <p className="mt-4 text-[15px] text-site-ink">{chosen.use}</p>
      <p className="mt-1 text-[13.5px] text-site-ink-muted">
        {legs
          .map((l) =>
            l.kind === 'stock'
              ? `Own ${c.multiplier} shares`
              : `${l.side === 'buy' ? 'Buy' : 'Sell'} the ${l.strike} ${l.kind}`,
          )
          .join(', ')}
      </p>
      {q.isError ? (
        <p role="alert" className="mt-4 text-[14px] text-site-coral">
          {errorText(q.error, 'This position could not be priced.')}
        </p>
      ) : !s ? (
        <div className="mt-4">
          <SkeletonRows rows={5} />
        </div>
      ) : (
        <>
          <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Fact
              label="Most you can make"
              value={s.max_profit == null ? 'No limit' : money(s.max_profit, s.currency)}
            />
            <Fact
              label="Most you can lose"
              value={s.max_loss == null ? 'No limit' : money(Math.abs(s.max_loss), s.currency)}
            />
            <Fact
              label="Breaks even at"
              value={s.breakevens.map((b) => money(b, s.currency)).join(' and ') || '—'}
            />
            <Fact
              label="Chance of any profit"
              value={pct(s.prob_of_profit, 0).replace('+', '')}
              foot="model estimate"
            />
          </dl>
          <div className="mt-5">
            <LineChart
              x={s.prices}
              series={[
                { name: 'On expiry day', values: s.at_expiry, color: 'var(--site-ink)' },
                { name: 'Today', values: s.today, color: 'var(--site-ink-faint)', dashed: true },
              ]}
              baseline={0}
              shade
              marker={{ at: s.spot, label: 'Price now' }}
              formatX={(v) => money(Number(v), s.currency)}
              formatY={(v) => money(v, s.currency, 0)}
              label={`Profit or loss of ${chosen.name.toLowerCase()} across share prices at expiry`}
            />
          </div>
        </>
      )}
    </Panel>
  );
}

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
