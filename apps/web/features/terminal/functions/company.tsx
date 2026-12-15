'use client';

import {
  formatCompact,
  formatNumber,
  formatPercent,
  formatSecurity,
  type PanelState,
} from '@kuber/core';
import { useEffect, useMemo } from 'react';
import {
  change,
  changePct,
  findSecurity,
  priceDecimals,
  sampleBars,
  securityLabel,
  type SampleSecurity,
} from '../data/sample';
import { useTerminal } from '../store';
import { ChangeText, KpiTile, RangeBar, SectionLabel, Sparkline, ViewShell } from './ui';

const numberSystem = (s: SampleSecurity) => (s.currency === 'INR' ? 'indian' : 'intl');
const ccy = (s: SampleSecurity) =>
  ({ USD: '$', INR: '₹', EUR: '€', GBP: '£', JPY: '¥' })[s.currency] ?? '';

function NotFound({ panel }: { panel: PanelState }) {
  return (
    <div className="p-6 font-mono text-[12px] text-text-2">
      <p className="font-semibold text-down">
        {panel.security ? formatSecurity(panel.security) : 'No security'} — not in the sample
        universe.
      </p>
      <p className="mt-2">
        Try AAPL US, MSFT US, JPM US, TCS IN, RELIANCE IN, HDFCBANK IN, SPX, NIFTY, BTCUSD.
      </p>
    </div>
  );
}

function QuoteHeader({ s }: { s: SampleSecurity }) {
  const dec = priceDecimals(s);
  const closes = sampleBars(s)
    .slice(-60)
    .map((b) => b.close);
  return (
    <div className="flex items-end justify-between gap-4 border-b border-line px-3 py-3">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <h2 className="truncate text-[18px] font-bold leading-6 text-text">{s.name}</h2>
          <span className="shrink-0 font-mono text-[11px] text-text-3">
            {securityLabel(s)} · {s.exchange} · {s.currency}
          </span>
        </div>
        <div className="mt-1 flex items-baseline gap-3">
          <span className="tabular font-mono text-[24px] font-semibold leading-7">
            {formatNumber(s.price, { decimals: dec, system: numberSystem(s) })}
          </span>
          <ChangeText value={change(s)} pct={changePct(s)} decimals={dec} />
        </div>
      </div>
      <Sparkline values={closes} width={140} height={40} />
    </div>
  );
}

const DES_MENU: { key: string; label: string; fn: string }[] = [
  { key: '1', label: 'Price graph', fn: 'GP' },
  { key: '2', label: 'Historical prices', fn: 'HP' },
  { key: '3', label: 'Quote detail', fn: 'Q' },
  { key: '4', label: 'Financial analysis', fn: 'FA' },
  { key: '5', label: 'Company filings', fn: 'CF' },
  { key: '6', label: 'Company news', fn: 'CN' },
];

export function DesView({ panel }: { panel: PanelState }) {
  const s = findSecurity(panel.security);
  const run = useTerminal((st) => st.run);
  const menu = panel.args.menu;

  // Numbered menu: typing "2 <Enter>" in this panel opens item 2.
  useEffect(() => {
    const item = DES_MENU.find((m) => m.key === menu);
    // Guard against double-invocation (StrictMode): act only while this panel still shows the menu.
    const live = useTerminal.getState().workspace.panels[panel.id];
    if (item && s && live.fn === 'DES' && live.args.menu === menu) {
      run(panel.id, `${securityLabel(s)} ${item.fn}`);
    }
  }, [menu, s, run, panel.id]);

  if (!s) return <NotFound panel={panel} />;
  const sys = numberSystem(s);
  const isCompany = s.assetClass === 'EQUITY';

  return (
    <ViewShell>
      <QuoteHeader s={s} />
      <div className="grid grid-cols-2 border-l border-line sm:grid-cols-4">
        {s.mktCap !== undefined && (
          <KpiTile
            label="Market cap"
            value={`${ccy(s)}${formatCompact(s.mktCap, { system: sys })}`}
          />
        )}
        {s.pe !== undefined && <KpiTile label="P/E" value={formatNumber(s.pe, { decimals: 1 })} />}
        {s.divYield !== undefined && (
          <KpiTile label="Div yield" value={formatPercent(s.divYield, { signed: false })} />
        )}
        <KpiTile
          label="52W range"
          value={`${formatNumber(s.low52, { decimals: priceDecimals(s) })} – ${formatNumber(s.high52, { decimals: priceDecimals(s) })}`}
          sub={<RangeBar low={s.low52} high={s.high52} value={s.price} />}
        />
        {s.volume !== undefined && (
          <KpiTile label="Volume" value={formatCompact(s.volume, { system: sys })} />
        )}
        {s.employees !== undefined && (
          <KpiTile label="Employees" value={formatCompact(s.employees, { decimals: 1 })} />
        )}
      </div>

      {isCompany && (
        <div className="grid gap-x-6 md:grid-cols-[1fr_260px]">
          <div>
            <SectionLabel>Business description</SectionLabel>
            <p className="px-3 text-[13px] leading-5 text-text">{s.description}</p>
            <SectionLabel>Classification</SectionLabel>
            <dl className="grid grid-cols-[110px_1fr] gap-y-1 px-3 text-[12px]">
              <dt className="text-text-3">Sector</dt>
              <dd>{s.sector}</dd>
              <dt className="text-text-3">Industry</dt>
              <dd>{s.industry}</dd>
              <dt className="text-text-3">Headquarters</dt>
              <dd>{s.hq}</dd>
              <dt className="text-text-3">Founded</dt>
              <dd className="font-mono">{s.founded}</dd>
              <dt className="text-text-3">Website</dt>
              <dd className="font-mono">{s.website}</dd>
            </dl>
          </div>
          <nav aria-label="Related functions">
            <SectionLabel>Related functions</SectionLabel>
            <ol className="px-3 font-mono text-[12px]">
              {DES_MENU.map((m) => (
                <li key={m.key}>
                  <button
                    onClick={() => run(panel.id, `${securityLabel(s)} ${m.fn}`)}
                    className="flex w-full gap-2 rounded-sm px-1 py-0.5 text-left hover:bg-amber-50"
                  >
                    <span className="w-4 text-amber-text">{m.key})</span>
                    <span className="flex-1">{m.label}</span>
                    <span className="font-semibold text-blue-600">{m.fn}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      )}
    </ViewShell>
  );
}

export function QView({ panel }: { panel: PanelState }) {
  const s = findSecurity(panel.security);
  if (!s) return <NotFound panel={panel} />;
  const last = sampleBars(s).at(-1)!;
  const dec = priceDecimals(s);
  const sys = numberSystem(s);
  const rows: [string, string][] = [
    ['Last', formatNumber(s.price, { decimals: dec, system: sys })],
    ['Previous close', formatNumber(s.prevClose, { decimals: dec, system: sys })],
    ['Open', formatNumber(last.open, { decimals: dec, system: sys })],
    ['Day high', formatNumber(last.high, { decimals: dec, system: sys })],
    ['Day low', formatNumber(last.low, { decimals: dec, system: sys })],
    ['52W high', formatNumber(s.high52, { decimals: dec, system: sys })],
    ['52W low', formatNumber(s.low52, { decimals: dec, system: sys })],
  ];
  if (s.volume !== undefined)
    rows.push(['Volume', formatNumber(s.volume, { decimals: 0, system: sys })]);
  if (s.mktCap !== undefined)
    rows.push(['Market cap', `${ccy(s)}${formatCompact(s.mktCap, { system: sys })}`]);
  return (
    <ViewShell>
      <QuoteHeader s={s} />
      <table className="w-full max-w-md text-[12px]">
        <tbody>
          {rows.map(([k, v], i) => (
            <tr key={k} className={i % 2 ? 'bg-surface-2' : ''}>
              <th scope="row" className="px-3 py-1 text-left font-normal text-text-2">
                {k}
              </th>
              <td className="tabular px-3 py-1 text-right font-mono">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ViewShell>
  );
}

export function HpView({ panel }: { panel: PanelState }) {
  const s = findSecurity(panel.security);
  const rows = useMemo(() => (s ? sampleBars(s).slice(-120).reverse() : []), [s]);
  if (!s) return <NotFound panel={panel} />;
  const dec = priceDecimals(s);
  const sys = numberSystem(s);
  return (
    <ViewShell>
      <table className="w-full text-[12px]">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line text-[10px] uppercase tracking-[0.06em] text-text-2">
            {['Date', 'Open', 'High', 'Low', 'Close', 'Chg %', 'Volume'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-1.5 font-semibold ${i ? 'text-right' : 'text-left'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {rows.map((b, i) => {
            const prev = rows[i + 1];
            const pct = prev ? b.close / prev.close - 1 : undefined;
            return (
              <tr key={b.time} className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}>
                <td className="px-3">{b.time}</td>
                <td className="px-3 text-right">
                  {formatNumber(b.open, { decimals: dec, system: sys })}
                </td>
                <td className="px-3 text-right">
                  {formatNumber(b.high, { decimals: dec, system: sys })}
                </td>
                <td className="px-3 text-right">
                  {formatNumber(b.low, { decimals: dec, system: sys })}
                </td>
                <td className="px-3 text-right font-semibold">
                  {formatNumber(b.close, { decimals: dec, system: sys })}
                </td>
                <td className="px-3 text-right">{pct !== undefined && <ChangeText pct={pct} />}</td>
                <td className="px-3 text-right">{formatCompact(b.volume, { system: sys })}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ViewShell>
  );
}
