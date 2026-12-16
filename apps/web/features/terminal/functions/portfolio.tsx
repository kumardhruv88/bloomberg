'use client';

import { useFx } from '@/features/site/hooks';
import { formatCompact, formatNumber, formatPercent, type PanelState } from '@kuber/core';
import { SERIES_VARS } from '@kuber/ui';
import { useEffect, useMemo, useState } from 'react';
import { useCloses, useMonitor } from '../data/hooks';
import { useDataMode } from '../data/mode';
import {
  alignedReturns,
  beta,
  breakdown,
  expectedShortfall,
  growth,
  historicalVaR,
  holdingsCsv,
  MAX_HOLDINGS,
  parseHoldingsCsv,
  portfolioReturns,
  riskContributions,
  SCENARIOS,
  stdev,
  stress,
  TRADING_DAYS,
  usePortfolio,
  value,
  type Holding,
  type Position,
  type PricedHolding,
  type Series,
  type Valuation,
} from '../data/portfolio';
import { normaliseSymbol } from '../data/watchlists';
import type { MonitorRow } from '../data/source';
import { LineChart, type LineSpec } from './line-chart';
import {
  ChangeText,
  KpiTile,
  SectionLabel,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

/** /v1/closes takes 20 symbols; one is the benchmark. */
const MAX_HISTORY = 19;
const HISTORY_DAYS = 366;

const BENCHMARK: Record<'INR' | 'USD', string> = { INR: 'NIFTY', USD: 'SPX' };

const CLASS_TEXT: Record<string, string> = {
  EQUITY: 'Stocks',
  ETF: 'Funds',
  INDEX: 'Indices',
  CRYPTO: 'Crypto',
  FX: 'Currencies',
  CMDTY: 'Commodities',
  GOVT: 'Bonds',
};

const inputCls =
  'h-6 rounded-sm border border-line bg-surface-2 px-1.5 font-mono focus:border-amber-500 focus:outline-none';

function rowFor(symbol: string, rows: MonitorRow[]): MonitorRow | undefined {
  return rows.find((r) => r.info.display === symbol || r.info.ticker === symbol);
}

function secSymbol(panel: PanelState): string {
  const s = panel.security;
  return s ? [s.ticker, s.market].filter(Boolean).join(' ') : '';
}

function money(v: number | null | undefined, base: string): string {
  return formatCompact(v, { decimals: 2, system: base === 'INR' ? 'indian' : 'intl' });
}

function pct(v: number | null | undefined, decimals = 1): string {
  return formatPercent(v, { decimals, signed: false });
}

// ── Shared data ──────────────────────────────────────────────────────────────

/** Holdings priced from the monitor endpoint and converted to the base currency. */
function useValuation() {
  const holdings = usePortfolio((s) => s.holdings);
  const base = usePortfolio((s) => s.base);
  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);
  const monitor = useMonitor(symbols);
  const fx = useFx('USD');
  const perUsd = useMemo(() => fx.data?.data.rates ?? {}, [fx.data]);

  const valuation = useMemo<Valuation>(() => {
    const rows = monitor.data?.rows ?? [];
    const priced: PricedHolding[] = holdings.map((h) => {
      const r = rowFor(h.symbol, rows);
      return {
        ...h,
        name: r?.info.name ?? h.symbol,
        currency: r?.info.currency ?? base,
        assetClass: r?.info.assetClass ?? 'UNKNOWN',
        last: r?.last ?? null,
        changePct: r?.changePct ?? null,
      };
    });
    return value(priced, base, perUsd);
  }, [holdings, monitor.data, base, perUsd]);

  return {
    holdings,
    base,
    valuation,
    monitor,
    fxMissing: !fx.isLoading && !fx.data,
    isLoading: monitor.isLoading && holdings.length > 0,
  };
}

/** One year of daily returns for today's mix (largest holdings first) and the benchmark. */
function useHistory(positions: Position[], base: 'INR' | 'USD') {
  const mode = useDataMode((s) => s.mode);
  const used = useMemo(
    () =>
      positions
        .filter((p) => p.weight !== null && p.weight > 0)
        .sort((a, b) => b.weight! - a.weight!)
        .slice(0, MAX_HISTORY),
    [positions],
  );
  const bench = BENCHMARK[base];
  const symbols = useMemo(() => [...used.map((p) => p.symbol), bench], [used, bench]);
  const res = useCloses(used.length ? symbols : [], HISTORY_DAYS);

  const history = useMemo(() => {
    const data = res.data?.data ?? [];
    const find = (sym: string) => data.find((s) => s.display === sym || s.ticker === sym);
    const found: { p: Position; s: Series }[] = [];
    for (const p of used) {
      const s = find(p.symbol);
      if (s && s.closes.length > 20) found.push({ p, s: { symbol: p.symbol, ...s } });
    }
    if (found.length === 0) return null;
    const b = find(bench);
    const series: Series[] = found.map((f) => f.s);
    if (b) series.push({ symbol: bench, dates: b.dates, closes: b.closes });
    const { dates, returns } = alignedReturns(series);
    if (dates.length < 20) return null;
    const assetReturns = b ? returns.slice(0, -1) : returns;
    const covered = found.reduce((s, f) => s + f.p.weight!, 0);
    const weights = found.map((f) => f.p.weight! / covered);
    const port = portfolioReturns(assetReturns, weights);
    return {
      dates,
      port,
      bench: b ? returns[returns.length - 1]! : null,
      assetReturns,
      weights,
      positions: found.map((f) => f.p),
      covered,
    };
  }, [res.data, used, bench]);

  return { mode, res, history, bench };
}

// ── PRTU: edit holdings ──────────────────────────────────────────────────────

function NumberCell({
  value: v,
  label,
  onCommit,
  allowEmpty,
}: {
  value: number | null;
  label: string;
  onCommit: (v: number | null) => void;
  allowEmpty?: boolean;
}) {
  const [text, setText] = useState(v === null ? '' : String(v));
  useEffect(() => setText(v === null ? '' : String(v)), [v]);
  const commit = () => {
    const t = text.replace(/,/g, '').trim();
    if (t === '' && allowEmpty) return onCommit(null);
    const n = Number(t);
    if (Number.isFinite(n) && (allowEmpty ? n >= 0 : n > 0)) onCommit(n);
    else setText(v === null ? '' : String(v));
  };
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      inputMode="decimal"
      aria-label={label}
      className={`${inputCls} w-24 text-right`}
    />
  );
}

/**
 * PRTU: the portfolio editor. "TCS IN PRTU qty=10 cost=3500" adds to a position; the form, the
 * table and CSV import do the rest. Holdings stay in this browser.
 */
export function PrtuView({ panel }: { panel: PanelState }) {
  const { holdings, base, add, update, remove, replace, setBase } = usePortfolio();
  const open = useOpenElsewhere(panel.id);
  const [symbol, setSymbol] = useState(secSymbol(panel));
  const [qty, setQty] = useState('');
  const [cost, setCost] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sym = normaliseSymbol(panel.args.symbol ?? secSymbol(panel));
    const q = Number(panel.args.qty ?? panel.args.quantity);
    const c = panel.args.cost !== undefined ? Number(panel.args.cost) : null;
    if (sym && q > 0 && (c === null || c >= 0)) {
      usePortfolio.getState().add({ symbol: sym, quantity: q, cost: c });
      setNotice(`Added ${formatNumber(q, { decimals: q % 1 ? 4 : 0 })} ${sym}.`);
    }
    // Arguments act once, when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = () => {
    const sym = normaliseSymbol(symbol);
    const q = Number(qty.replace(/,/g, ''));
    const c = cost.trim() === '' ? null : Number(cost.replace(/,/g, ''));
    if (!sym) return setProblem('Enter a symbol such as TCS IN, AAPL US or BTCUSD.');
    if (!(q > 0)) return setProblem('Enter a quantity above zero.');
    if (c !== null && !(c >= 0)) return setProblem('Average cost must be a number, or left blank.');
    if (!holdings.some((h) => h.symbol === sym) && holdings.length >= MAX_HOLDINGS)
      return setProblem(`A portfolio holds up to ${MAX_HOLDINGS} positions.`);
    add({ symbol: sym, quantity: q, cost: c });
    setProblem(null);
    setNotice(null);
    setSymbol('');
    setQty('');
    setCost('');
  };

  const importCsv = (mode: 'merge' | 'replace') => {
    const { holdings: parsed, errors } = parseHoldingsCsv(csv ?? '');
    if (parsed.length === 0) {
      setProblem(
        errors.length
          ? `Nothing imported. ${errors.slice(0, 3).join(' ')}`
          : 'Paste some rows first.',
      );
      return;
    }
    if (mode === 'replace') replace(parsed);
    else parsed.forEach((h) => add(h));
    setCsv(null);
    setProblem(
      errors.length ? `Skipped ${errors.length} line(s): ${errors.slice(0, 3).join(' ')}` : null,
    );
    setNotice(`Imported ${parsed.length} position${parsed.length === 1 ? '' : 's'}.`);
  };

  const download = () => {
    const blob = new Blob([holdingsCsv(holdings)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kuber-portfolio.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="Your portfolio (this browser)"
          note={`${holdings.length}/${MAX_HOLDINGS} positions · cost is per unit, in the security's currency`}
        />
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-[0.75rem]"
      >
        <input
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          aria-label="Symbol"
          placeholder="Symbol, e.g. TCS IN"
          className={`${inputCls} w-32 uppercase placeholder:normal-case`}
        />
        <input
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          inputMode="decimal"
          aria-label="Quantity"
          placeholder="Quantity"
          className={`${inputCls} w-24`}
        />
        <input
          value={cost}
          onChange={(e) => setCost(e.target.value)}
          inputMode="decimal"
          aria-label="Average cost per unit (optional)"
          placeholder="Avg cost (optional)"
          className={`${inputCls} w-32`}
        />
        <button
          type="submit"
          className="h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700"
        >
          Add position
        </button>
        <label className="ml-auto flex items-center gap-1.5 text-[0.6875rem] text-text-2">
          Report in
          <select
            value={base}
            onChange={(e) => setBase(e.target.value as 'INR' | 'USD')}
            className="h-6 rounded-sm border border-line bg-surface-2 px-1"
          >
            <option value="INR">INR</option>
            <option value="USD">USD</option>
          </select>
        </label>
      </form>
      {problem && <p className="px-3 py-1 text-[0.6875rem] text-down">{problem}</p>}
      {notice && <p className="px-3 py-1 text-[0.6875rem] text-up">{notice}</p>}

      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5 text-[0.6875rem]">
        <button
          onClick={() => setCsv(csv === null ? '' : null)}
          className="text-blue-600 hover:underline"
        >
          {csv === null ? 'Import CSV' : 'Close import'}
        </button>
        {holdings.length > 0 && (
          <>
            <button onClick={download} className="text-blue-600 hover:underline">
              Download CSV
            </button>
            <button onClick={() => open('PORT')} className="text-blue-600 hover:underline">
              Open PORT
            </button>
            <button onClick={() => open('RISK')} className="text-blue-600 hover:underline">
              Open RISK
            </button>
          </>
        )}
      </div>

      {csv !== null && (
        <div className="border-b border-line px-3 py-2 text-[0.75rem]">
          <label htmlFor={`csv-${panel.id}`} className="text-[0.6875rem] text-text-2">
            One position per line: symbol, quantity, average cost (optional). A header row is fine.
          </label>
          <textarea
            id={`csv-${panel.id}`}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            rows={6}
            placeholder={'symbol,quantity,cost\nTCS IN,10,3450\nAAPL US,5,172.5\nBTCUSD,0.05,'}
            className="mt-1 w-full rounded-sm border border-line bg-surface-2 p-1.5 font-mono text-[0.75rem] focus:border-amber-500 focus:outline-none"
          />
          <div className="mt-1 flex gap-2">
            <button
              onClick={() => importCsv('merge')}
              className="h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700"
            >
              Add to portfolio
            </button>
            <button
              onClick={() => importCsv('replace')}
              className="h-6 rounded-sm border border-line px-2.5 hover:border-down hover:text-down"
            >
              Replace portfolio
            </button>
          </div>
        </div>
      )}

      {holdings.length === 0 ? (
        <p className="p-4 text-[0.75rem] text-text-2">
          No positions yet. Add one above, import a CSV, or type{' '}
          <span className="font-mono">TCS IN PRTU qty=10 cost=3450</span>.
        </p>
      ) : (
        <table className="w-full font-mono text-[0.75rem] tabular">
          <thead>
            <tr className="h-6 border-b border-line text-left font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
              <th scope="col" className="px-3 font-semibold">
                Symbol
              </th>
              <th scope="col" className="px-3 text-right font-semibold">
                Quantity
              </th>
              <th scope="col" className="px-3 text-right font-semibold">
                Avg cost
              </th>
              <th scope="col" className="px-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h: Holding) => (
              <tr key={h.symbol} className="h-7 border-b border-line">
                <td className="px-3">
                  <button
                    onClick={() => open(`${h.symbol} DES`)}
                    className="font-semibold hover:text-blue-600"
                  >
                    {h.symbol}
                  </button>
                </td>
                <td className="px-3 text-right">
                  <NumberCell
                    value={h.quantity}
                    label={`Quantity of ${h.symbol}`}
                    onCommit={(v) => v !== null && update(h.symbol, { quantity: v })}
                  />
                </td>
                <td className="px-3 text-right">
                  <NumberCell
                    value={h.cost}
                    label={`Average cost of ${h.symbol}`}
                    allowEmpty
                    onCommit={(v) => update(h.symbol, { cost: v })}
                  />
                </td>
                <td className="px-2 text-right">
                  <button
                    onClick={() => remove(h.symbol)}
                    aria-label={`Remove ${h.symbol}`}
                    className="text-text-3 hover:text-down"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ViewShell>
  );
}

// ── PORT: valuation and performance ──────────────────────────────────────────

function EmptyPortfolio({ panel }: { panel: PanelState }) {
  const open = useOpenElsewhere(panel.id);
  return (
    <ViewMessage>
      Your portfolio is empty.{' '}
      <button onClick={() => open('PRTU')} className="text-blue-600 hover:underline">
        Open PRTU
      </button>{' '}
      to add positions or import a CSV.
    </ViewMessage>
  );
}

function WeightBars({ items }: { items: { key: string; weight: number }[] }) {
  return (
    <ul className="space-y-1 px-3 pb-2 text-[0.6875rem]">
      {items.map((i) => (
        <li key={i.key} className="grid grid-cols-[6rem_1fr_3.5rem] items-center gap-2">
          <span className="truncate text-text-2">{i.key}</span>
          <span className="h-1.5 rounded-sm bg-line" aria-hidden>
            <span
              className="block h-full rounded-sm bg-blue-600"
              style={{ width: `${Math.min(100, i.weight * 100)}%` }}
            />
          </span>
          <span className="text-right font-mono tabular">{pct(i.weight)}</span>
        </li>
      ))}
    </ul>
  );
}

/** PORT: what the portfolio is worth today, how it is split, and a year of today's mix. */
export function PortView({ panel }: { panel: PanelState }) {
  const { holdings, base, valuation, monitor, fxMissing, isLoading } = useValuation();
  const open = useOpenElsewhere(panel.id);
  const { mode, res, history, bench } = useHistory(valuation.positions, base);

  const lines: LineSpec[] = useMemo(() => {
    if (!history) return [];
    const toPoints = (rets: number[]) => {
      const { path } = growth(rets);
      return history.dates.map((d, i) => ({ time: d, value: (path[i]! - 1) * 100 }));
    };
    const out: LineSpec[] = [
      { name: 'Portfolio', color: SERIES_VARS[0]!, points: toPoints(history.port) },
    ];
    if (history.bench)
      out.push({ name: bench, color: SERIES_VARS[1]!, points: toPoints(history.bench) });
    return out;
  }, [history, bench]);
  const pctFmt = useMemo(() => (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`, []);

  if (holdings.length === 0) return <EmptyPortfolio panel={panel} />;
  if (isLoading) return <ViewLoading />;
  if (monitor.error)
    return <ViewMessage tone="error">Prices could not be loaded. Try again shortly.</ViewMessage>;

  const v = valuation;
  const positions = [...v.positions].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const byClass = breakdown(v.positions, (p) => CLASS_TEXT[p.assetClass] ?? 'Other');
  const byCcy = breakdown(v.positions, (p) => p.currency);
  const yearRet = history ? growth(history.port).path.at(-1)! - 1 : null;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={monitor.data?.source}
          asOf={monitor.data?.asOf}
          note={`Values in ${base} at reference FX rates · history replays today's mix`}
          sample={mode === 'sample'}
        />
      }
    >
      <div className="grid grid-cols-2 @lg:grid-cols-4">
        <KpiTile
          label={`Value (${base})`}
          value={money(v.value, base)}
          sub={`${v.positions.length} positions`}
        />
        <KpiTile
          label="Today"
          value={money(v.dayPnl, base)}
          sub={v.dayPct !== null ? <ChangeText pct={v.dayPct} /> : undefined}
        />
        <KpiTile
          label="Unrealised P&L"
          value={v.costValue > 0 ? money(v.pnl, base) : '—'}
          sub={
            v.costValue > 0 ? (
              <ChangeText pct={v.pnl / v.costValue} />
            ) : (
              <span className="text-text-3">Add costs in PRTU</span>
            )
          }
        />
        <KpiTile
          label={`1Y, today's mix`}
          value={yearRet !== null ? formatPercent(yearRet, { decimals: 1 }) : '—'}
          sub={
            history?.bench ? (
              <span className="text-text-3">
                {bench} {formatPercent(growth(history.bench).path.at(-1)! - 1, { decimals: 1 })}
              </span>
            ) : undefined
          }
        />
      </div>

      {(v.unpriced.length > 0 || fxMissing) && (
        <p className="border-b border-line px-3 py-1 text-[0.6875rem] text-warn">
          {v.unpriced.length > 0 &&
            `Left out of the totals (no price or FX rate): ${v.unpriced.join(', ')}. `}
          {fxMissing &&
            'FX rates are unavailable, so only holdings already in the base currency are valued.'}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full font-mono text-[0.75rem] tabular">
          <thead>
            <tr className="h-6 border-b border-line text-right font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
              <th scope="col" className="px-3 text-left font-semibold">
                Position
              </th>
              <th scope="col" className="px-3 font-semibold">
                Last
              </th>
              <th scope="col" className="px-3 font-semibold">
                Day
              </th>
              <th scope="col" className="px-3 font-semibold">
                Value
              </th>
              <th scope="col" className="px-3 font-semibold">
                Weight
              </th>
              <th scope="col" className="px-3 font-semibold">
                P&amp;L
              </th>
            </tr>
          </thead>
          <tbody>
            {positions.map((p) => (
              <tr key={p.symbol} className="h-6 border-b border-line text-right">
                <td className="max-w-[14rem] px-3 text-left">
                  <button
                    onClick={() => open(`${p.symbol} GP`)}
                    className="font-semibold hover:text-blue-600"
                  >
                    {p.symbol}
                  </button>
                  <span className="ml-2 truncate font-sans text-text-3">
                    {p.name !== p.symbol ? p.name : ''}
                  </span>
                </td>
                <td className="px-3">
                  {p.last !== null ? `${formatNumber(p.last, { decimals: 2 })} ${p.currency}` : '—'}
                </td>
                <td className="px-3">
                  {p.changePct !== null ? <ChangeText pct={p.changePct} /> : '—'}
                </td>
                <td className="px-3">{money(p.value, base)}</td>
                <td className="px-3">{pct(p.weight)}</td>
                <td className="px-3">
                  {p.pnl !== null ? (
                    <span className={p.pnl >= 0 ? 'text-up' : 'text-down'}>
                      {money(p.pnl, base)} ({formatPercent(p.pnlPct, { decimals: 1 })})
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid @lg:grid-cols-2">
        <div>
          <SectionLabel>By asset class</SectionLabel>
          <WeightBars items={byClass} />
        </div>
        <div>
          <SectionLabel>By currency</SectionLabel>
          <WeightBars items={byCcy} />
        </div>
      </div>

      <SectionLabel>Past year, today&apos;s mix vs {bench}</SectionLabel>
      {mode === 'sample' ? (
        <p className="px-3 pb-3 text-[0.6875rem] text-text-2">
          The history chart needs the live API.
        </p>
      ) : res.isLoading ? (
        <ViewLoading />
      ) : lines.length ? (
        <>
          <LineChart lines={lines} format={pctFmt} height={220} zeroLine />
          {history && history.covered < 0.999 && (
            <p className="px-3 py-1 text-[0.6875rem] text-text-3">
              Covers {pct(history.covered)} of the portfolio by value (largest {MAX_HISTORY}{' '}
              positions with a year of prices).
            </p>
          )}
        </>
      ) : (
        <p className="px-3 pb-3 text-[0.6875rem] text-text-2">
          Not enough price history for these holdings yet.
        </p>
      )}
    </ViewShell>
  );
}

// ── RISK: VaR, drawdown, contributions and stress tests ──────────────────────

/** RISK: one-day value at risk, volatility, drawdown, beta, who adds the risk, and stress tests. */
export function RiskView({ panel }: { panel: PanelState }) {
  const { holdings, base, valuation, monitor, isLoading } = useValuation();
  const open = useOpenElsewhere(panel.id);
  const { mode, res, history, bench } = useHistory(valuation.positions, base);

  const stats = useMemo(() => {
    if (!history) return null;
    const r = history.port;
    const contrib = riskContributions(history.assetReturns, history.weights);
    return {
      vol: stdev(r) * Math.sqrt(TRADING_DAYS),
      var95: historicalVaR(r, 0.95),
      var99: historicalVaR(r, 0.99),
      es975: expectedShortfall(r, 0.975),
      mdd: growth(r).maxDrawdown,
      beta: history.bench ? beta(r, history.bench) : null,
      days: r.length,
      contrib: history.positions
        .map((p, k) => ({
          p,
          weight: history.weights[k]!,
          vol: stdev(history.assetReturns[k]!) * Math.sqrt(TRADING_DAYS),
          share: contrib[k]!,
        }))
        .sort((a, b) => b.share - a.share),
    };
  }, [history]);

  const scenarios = useMemo(
    () => SCENARIOS.map((s) => ({ s, ...stress(valuation.positions, s, base) })),
    [valuation.positions, base],
  );

  if (holdings.length === 0) return <EmptyPortfolio panel={panel} />;
  if (isLoading) return <ViewLoading />;
  if (monitor.error)
    return <ViewMessage tone="error">Prices could not be loaded. Try again shortly.</ViewMessage>;

  const total = valuation.value;
  const lossTile = (label: string, f: number) => (
    <KpiTile
      label={label}
      value={pct(f, 2)}
      sub={<span className="text-down">−{money(f * total, base)}</span>}
    />
  );

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source ?? monitor.data?.source}
          asOf={res.data?.meta.as_of ?? monitor.data?.asOf}
          note="Historical simulation on a year of daily returns, each in its own currency · not advice"
          sample={mode === 'sample'}
        />
      }
    >
      {mode === 'sample' ? (
        <p className="border-b border-line px-3 py-2 text-[0.75rem] text-text-2">
          Volatility, VaR and drawdown need a year of prices from the live API. Stress tests below
          use today&apos;s values.
        </p>
      ) : res.isLoading ? (
        <ViewLoading />
      ) : !stats ? (
        <p className="border-b border-line px-3 py-2 text-[0.75rem] text-text-2">
          Not enough price history to measure risk for these holdings yet.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 @lg:grid-cols-4">
            {lossTile('1-day VaR 95%', stats.var95)}
            {lossTile('1-day VaR 99%', stats.var99)}
            {lossTile('Expected shortfall 97.5%', stats.es975)}
            <KpiTile
              label="Volatility (annual)"
              value={pct(stats.vol)}
              sub={<span className="text-text-3">{stats.days} days</span>}
            />
            <KpiTile label="Max drawdown (1Y)" value={pct(stats.mdd)} />
            <KpiTile
              label={`Beta vs ${bench}`}
              value={stats.beta !== null ? formatNumber(stats.beta, { decimals: 2 }) : '—'}
            />
            <KpiTile
              label="Value at risk on"
              value={money(total, base)}
              sub={<span className="text-text-3">{base}</span>}
            />
            <KpiTile
              label="Coverage"
              value={pct(history!.covered)}
              sub={<span className="text-text-3">of value has a year of prices</span>}
            />
          </div>

          <SectionLabel>Where the risk comes from</SectionLabel>
          <table className="w-full font-mono text-[0.75rem] tabular">
            <thead>
              <tr className="h-6 border-b border-line text-right font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
                <th scope="col" className="px-3 text-left font-semibold">
                  Position
                </th>
                <th scope="col" className="px-3 font-semibold">
                  Weight
                </th>
                <th scope="col" className="px-3 font-semibold">
                  Volatility
                </th>
                <th scope="col" className="px-3 font-semibold">
                  Share of risk
                </th>
              </tr>
            </thead>
            <tbody>
              {stats.contrib.map((c) => (
                <tr key={c.p.symbol} className="h-6 border-b border-line text-right">
                  <td className="px-3 text-left">
                    <button
                      onClick={() => open(`${c.p.symbol} GP`)}
                      className="font-semibold hover:text-blue-600"
                    >
                      {c.p.symbol}
                    </button>
                  </td>
                  <td className="px-3">{pct(c.weight)}</td>
                  <td className="px-3">{pct(c.vol)}</td>
                  <td className={`px-3 ${c.share > c.weight + 0.05 ? 'text-down' : ''}`}>
                    {pct(c.share)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <SectionLabel>Stress tests</SectionLabel>
      <table className="w-full font-mono text-[0.75rem] tabular">
        <thead className="sr-only">
          <tr>
            <th scope="col">Scenario</th>
            <th scope="col">Change in value</th>
            <th scope="col">Percent</th>
          </tr>
        </thead>
        <tbody>
          {scenarios.map(({ s, loss, pct: p }) => (
            <tr key={s.id} className="h-6 border-b border-line text-right">
              <td className="px-3 text-left font-sans">{s.label}</td>
              <td
                className={`px-3 ${loss < 0 ? 'text-down' : loss > 0 ? 'text-up' : 'text-text-3'}`}
              >
                {loss === 0 ? '—' : money(loss, base)}
              </td>
              <td className="px-3">
                {loss === 0 ? 'no effect' : formatPercent(p, { decimals: 1 })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ViewShell>
  );
}
