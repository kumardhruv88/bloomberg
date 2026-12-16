'use client';

import {
  formatCompact,
  formatNumber,
  formatPercent,
  formatSecurity,
  type PanelState,
} from '@kuber/core';
import { useEffect, useMemo } from 'react';
import { useSecurityData } from '../data/hooks';
import {
  commandRef,
  numberSystemFor,
  priceDecimalsFor,
  type DerivedQuote,
  type SecurityInfo,
  type SeriesResult,
} from '../data/source';
import { useTerminal } from '../store';
import {
  ChangeText,
  KpiTile,
  RangeBar,
  SectionLabel,
  Sparkline,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const CCY_SYMBOL: Record<string, string> = { USD: '$', INR: '₹', EUR: '€', GBP: '£', JPY: '¥' };

/** Shared guard for single-security views: loading / not found / error / no data. */
function useSecurityView(panel: PanelState) {
  const data = useSecurityData(panel.security);
  let fallback: React.ReactNode = null;
  if (!panel.security) fallback = <ViewMessage>Load a security first, e.g. AAPL US.</ViewMessage>;
  else if (data.isLoading) fallback = <ViewLoading />;
  else if (data.error)
    fallback = <ViewMessage tone="error">Could not load data: {String(data.error)}</ViewMessage>;
  else if (data.notFound || !data.info)
    fallback = (
      <ViewMessage tone="error">
        {formatSecurity(panel.security)} — no matching security. Try searching by name with Ctrl+K.
      </ViewMessage>
    );
  return { ...data, fallback };
}

function Footer({ series }: { series: SeriesResult | null }) {
  return (
    <ViewFooter
      {...(series ? { source: series.source, asOf: series.asOf, note: series.note } : {})}
    />
  );
}

function QuoteHeader({
  info,
  quote,
  series,
}: {
  info: SecurityInfo;
  quote: DerivedQuote | null;
  series: SeriesResult | null;
}) {
  const dec = priceDecimalsFor(info, quote?.last);
  const closes = series?.bars.slice(-60).map((b) => b.close) ?? [];
  return (
    <div className="flex items-end justify-between gap-4 border-b border-line px-3 py-3">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <h2 className="truncate text-[1.125rem] font-bold leading-6 text-text">{info.name}</h2>
          <span className="shrink-0 font-mono text-[0.6875rem] text-text-3">
            {info.display} · {info.exchange ?? info.assetClass} · {info.currency}
          </span>
        </div>
        <div className="mt-1 flex items-baseline gap-3">
          {quote ? (
            <>
              <span className="tabular font-mono text-[1.5rem] font-semibold leading-7">
                {formatNumber(quote.last, { decimals: dec, system: numberSystemFor(info) })}
              </span>
              {quote.change !== null && quote.changePct !== null && (
                <ChangeText value={quote.change} pct={quote.changePct} decimals={dec} />
              )}
              <span className="font-mono text-[0.6875rem] text-text-3">Close {quote.asOf}</span>
            </>
          ) : (
            <span className="font-mono text-[0.75rem] text-text-3">
              {series?.note ?? 'No price history loaded for this security yet.'}
            </span>
          )}
        </div>
      </div>
      {closes.length > 1 && <Sparkline values={closes} width={140} height={40} />}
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
  const { info, quote, series, fallback } = useSecurityView(panel);
  const run = useTerminal((st) => st.run);
  const menu = panel.args.menu;

  // Numbered menu: typing "2 <Enter>" in this panel opens item 2.
  useEffect(() => {
    const item = DES_MENU.find((m) => m.key === menu);
    // Guard against double-invocation (StrictMode): act only while this panel still shows the menu.
    const live = useTerminal.getState().workspace.panels[panel.id];
    if (item && info && live.fn === 'DES' && live.args.menu === menu) {
      run(panel.id, `${commandRef(info)} ${item.fn}`);
    }
  }, [menu, info, run, panel.id]);

  if (fallback || !info) return fallback;
  const sys = numberSystemFor(info);
  const dec = priceDecimalsFor(info, quote?.last);
  const p = info.profile;
  const ccy = CCY_SYMBOL[info.currency] ?? '';

  const identifiers: [string, string | undefined][] = [
    ['Exchange', info.exchange],
    ['Currency', info.currency],
    ['Asset class', info.assetClass],
    ['ISIN', info.isin],
    ['SEC CIK', info.cik ? String(info.cik).padStart(10, '0') : undefined],
    ['Sector', p?.sector],
    ['Industry', p?.industry],
    ['Headquarters', p?.hq],
    ['Website', p?.website],
  ];

  return (
    <ViewShell footer={<Footer series={series} />}>
      <QuoteHeader info={info} quote={quote} series={series} />
      <div className="grid grid-cols-2 border-l border-line sm:grid-cols-4">
        {p?.mktCap !== undefined && (
          <KpiTile label="Market cap" value={`${ccy}${formatCompact(p.mktCap, { system: sys })}`} />
        )}
        {p?.pe !== undefined && <KpiTile label="P/E" value={formatNumber(p.pe, { decimals: 1 })} />}
        {quote && (
          <KpiTile
            label="52W range"
            value={`${formatNumber(quote.low52, { decimals: dec, system: sys })} – ${formatNumber(quote.high52, { decimals: dec, system: sys })}`}
            sub={<RangeBar low={quote.low52} high={quote.high52} value={quote.last} />}
          />
        )}
        {quote?.avgVolume20 != null && (
          <KpiTile
            label="Avg vol (20D)"
            value={formatCompact(quote.avgVolume20, { system: sys })}
          />
        )}
        {quote && (
          <KpiTile
            label="Day range"
            value={`${formatNumber(quote.low, { decimals: dec, system: sys })} – ${formatNumber(quote.high, { decimals: dec, system: sys })}`}
          />
        )}
        {p?.divYield !== undefined && (
          <KpiTile label="Div yield" value={formatPercent(p.divYield, { signed: false })} />
        )}
      </div>

      <div className="grid gap-x-6 md:grid-cols-[1fr_260px]">
        <div>
          {p?.description && (
            <>
              <SectionLabel>Business description</SectionLabel>
              <p className="px-3 text-[0.8125rem] leading-5 text-text">{p.description}</p>
            </>
          )}
          <SectionLabel>Identifiers &amp; classification</SectionLabel>
          <dl className="grid grid-cols-[110px_1fr] gap-y-1 px-3 text-[0.75rem]">
            {identifiers
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-text-3">{k}</dt>
                  <dd className="font-mono">{v}</dd>
                </div>
              ))}
          </dl>
          {!p?.description && info.assetClass === 'EQUITY' && (
            <p className="px-3 pt-3 text-[0.6875rem] text-text-3">
              Company profile, fundamentals and filings (SEC EDGAR) arrive in Sprint 3.
            </p>
          )}
        </div>
        <nav aria-label="Related functions">
          <SectionLabel>Related functions</SectionLabel>
          <ol className="px-3 font-mono text-[0.75rem]">
            {DES_MENU.map((m) => (
              <li key={m.key}>
                <button
                  onClick={() => run(panel.id, `${commandRef(info)} ${m.fn}`)}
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
    </ViewShell>
  );
}

export function QView({ panel }: { panel: PanelState }) {
  const { info, quote, series, fallback } = useSecurityView(panel);
  if (fallback || !info) return fallback;
  const dec = priceDecimalsFor(info, quote?.last);
  const sys = numberSystemFor(info);
  const fmt = (v: number | null) =>
    v === null ? '—' : formatNumber(v, { decimals: dec, system: sys });
  const rows: [string, string][] = quote
    ? [
        ['Last (close)', fmt(quote.last)],
        ['Previous close', fmt(quote.prevClose)],
        ['Open', fmt(quote.open)],
        ['Day high', fmt(quote.high)],
        ['Day low', fmt(quote.low)],
        ['52W high', fmt(quote.high52)],
        ['52W low', fmt(quote.low52)],
        [
          'Volume',
          quote.volume === null ? '—' : formatNumber(quote.volume, { decimals: 0, system: sys }),
        ],
        ['As of', quote.asOf],
      ]
    : [];
  return (
    <ViewShell footer={<Footer series={series} />}>
      <QuoteHeader info={info} quote={quote} series={series} />
      <table className="w-full max-w-md text-[0.75rem]">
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
  const { info, series, fallback } = useSecurityView(panel);
  const rows = useMemo(() => (series ? [...series.bars].reverse().slice(0, 250) : []), [series]);
  if (fallback || !info) return fallback;
  if (rows.length === 0) return <ViewMessage>{series?.note ?? 'No price history.'}</ViewMessage>;
  const dec = priceDecimalsFor(info, rows[0]?.close);
  const sys = numberSystemFor(info);
  const showVolume = rows.some((b) => b.volume !== null);
  return (
    <ViewShell footer={<Footer series={series} />}>
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {[
              'Date',
              'Open',
              'High',
              'Low',
              'Close',
              'Chg %',
              ...(showVolume ? ['Volume'] : []),
            ].map((h, i) => (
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
                {showVolume && (
                  <td className="px-3 text-right">
                    {b.volume === null ? '—' : formatCompact(b.volume, { system: sys })}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </ViewShell>
  );
}
