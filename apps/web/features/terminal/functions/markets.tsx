'use client';

import { formatCompact, formatNumber, type PanelState } from '@kuber/core';
import { useState } from 'react';
import {
  UNIVERSE,
  change,
  changePct,
  priceDecimals,
  sampleBars,
  securityLabel,
  toRef,
  type SampleSecurity,
} from '../data/sample';
import { ChangeText, RangeBar, SectionLabel, Sparkline, useOpenElsewhere, ViewShell } from './ui';

const commandFor = (s: SampleSecurity, fn: string) =>
  `${securityLabel(s)}${toRef(s).assetClass ? ` ${toRef(s).assetClass}` : ''} ${fn}`;

function MonitorTable({
  rows,
  onOpen,
  showRange = true,
}: {
  rows: SampleSecurity[];
  onOpen: (s: SampleSecurity) => void;
  showRange?: boolean;
}) {
  return (
    <table className="w-full text-[12px]">
      <thead className="sticky top-0 z-10 bg-surface">
        <tr className="border-b border-line text-[10px] uppercase tracking-[0.06em] text-text-2">
          <th scope="col" className="px-3 py-1.5 text-left font-semibold">
            Security
          </th>
          <th scope="col" className="hidden px-3 py-1.5 text-left font-semibold lg:table-cell">
            Name
          </th>
          <th scope="col" className="px-3 py-1.5 text-right font-semibold">
            Last
          </th>
          <th scope="col" className="px-3 py-1.5 text-right font-semibold">
            Chg
          </th>
          <th scope="col" className="px-3 py-1.5 text-right font-semibold">
            %Chg
          </th>
          <th scope="col" className="hidden px-3 py-1.5 text-center font-semibold md:table-cell">
            30D
          </th>
          {showRange && (
            <th scope="col" className="hidden px-3 py-1.5 text-center font-semibold xl:table-cell">
              52W
            </th>
          )}
        </tr>
      </thead>
      <tbody className="tabular font-mono">
        {rows.map((s, i) => {
          const dec = priceDecimals(s);
          return (
            <tr
              key={s.ticker}
              onClick={() => onOpen(s)}
              className={`h-6 cursor-pointer hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
            >
              <td className="px-3 font-semibold">{securityLabel(s)}</td>
              <td className="hidden max-w-[180px] truncate px-3 font-sans text-text-2 lg:table-cell">
                {s.name}
              </td>
              <td className="px-3 text-right">
                {formatNumber(s.price, {
                  decimals: dec,
                  system: s.currency === 'INR' ? 'indian' : 'intl',
                })}
              </td>
              <td className="px-3 text-right">
                <ChangeText value={change(s)} decimals={dec} />
              </td>
              <td className="px-3 text-right">
                <ChangeText pct={changePct(s)} />
              </td>
              <td className="hidden px-3 text-center md:table-cell">
                <Sparkline
                  values={sampleBars(s)
                    .slice(-30)
                    .map((b) => b.close)}
                  width={64}
                  height={16}
                />
              </td>
              {showRange && (
                <td className="hidden px-3 text-center xl:table-cell">
                  <RangeBar low={s.low52} high={s.high52} value={s.price} />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const DEFAULT_WATCHLIST = [
  'AAPL',
  'MSFT',
  'NVDA',
  'JPM',
  'GS',
  'RELIANCE',
  'TCS',
  'HDFCBANK',
  'INFY',
  'BAJFINANCE',
  'BTCUSD',
  'EURUSD',
];

export function WView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const rows = DEFAULT_WATCHLIST.map((t) => UNIVERSE.find((s) => s.ticker === t)).filter(
    (s): s is SampleSecurity => s !== undefined,
  );
  return (
    <ViewShell>
      <div className="flex items-center justify-between px-3 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          Core watchlist
        </span>
        <span className="text-[11px] text-text-3">Click a row to load it in the linked panel</span>
      </div>
      <MonitorTable
        rows={rows}
        onOpen={(s) => open(commandFor(s, s.assetClass === 'EQUITY' ? 'DES' : 'GP'))}
      />
    </ViewShell>
  );
}

const REGIONS = ['Americas', 'EMEA', 'Asia-Pacific'] as const;

export function WeiView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  return (
    <ViewShell>
      {REGIONS.map((region) => (
        <div key={region}>
          <SectionLabel>{region}</SectionLabel>
          <MonitorTable
            rows={UNIVERSE.filter((s) => s.assetClass === 'INDEX' && s.region === region)}
            onOpen={(s) => open(commandFor(s, 'GP'))}
          />
        </div>
      ))}
    </ViewShell>
  );
}

const MOST_TABS = [
  { key: 'gainers', label: 'Gainers' },
  { key: 'losers', label: 'Losers' },
  { key: 'active', label: 'Most active' },
] as const;
type MostTab = (typeof MOST_TABS)[number]['key'];

export function MostView({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  const [tab, setTab] = useState<MostTab>('gainers');
  const [market, setMarket] = useState<'US' | 'IN'>('US');
  const equities = UNIVERSE.filter((s) => s.assetClass === 'EQUITY' && s.market === market);
  const rows = [...equities].sort((a, b) =>
    tab === 'gainers'
      ? changePct(b) - changePct(a)
      : tab === 'losers'
        ? changePct(a) - changePct(b)
        : (b.volume ?? 0) * b.price - (a.volume ?? 0) * a.price,
  );
  return (
    <ViewShell>
      <div className="flex items-center gap-4 border-b border-line px-3 py-1.5">
        <div className="flex gap-0.5" role="tablist">
          {MOST_TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-sm px-2 py-0.5 text-[11px] font-semibold ${
                tab === t.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-0.5">
          {(['US', 'IN'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={market === m}
              onClick={() => setMarket(m)}
              className={`rounded-sm px-2 py-0.5 font-mono text-[11px] font-semibold ${
                market === m ? 'bg-amber-50 text-amber-text' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        {tab === 'active' && (
          <span className="ml-auto text-[11px] text-text-3">Ranked by traded value</span>
        )}
      </div>
      <MonitorTable rows={rows} onOpen={(s) => open(commandFor(s, 'DES'))} showRange={false} />
      <p className="px-3 py-2 text-[11px] text-text-3">
        Universe: {equities.length} sample {market} equities · Total traded value{' '}
        <span className="font-mono">
          {formatCompact(equities.reduce((a, s) => a + (s.volume ?? 0) * s.price, 0))}
        </span>
      </p>
    </ViewShell>
  );
}
