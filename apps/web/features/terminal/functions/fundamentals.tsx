'use client';

import {
  formatCompact,
  formatNumber,
  formatPercent,
  formatSecurity,
  type PanelState,
} from '@kuber/core';
import type {
  ApiFiling,
  ApiInsiderPerson,
  ApiStatementLine,
  FinancialPeriod,
  StatementKey,
} from '@/lib/api/client';
import { useEffect, useMemo, useState } from 'react';
import {
  useDividends,
  useManagement,
  useFilings,
  useFinancials,
  useFundamentalsAvailable,
  useProfile,
} from '../data/hooks';
import type { DerivedQuote, SecurityInfo } from '../data/source';
import { useSecurityView } from './security-view';
import {
  KpiTile,
  SectionLabel,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

// ── Shared ────────────────────────────────────────────────────────────────────

/** Explains why fundamentals are unavailable for this security, or null when they are. */
function availabilityMessage(info: SecurityInfo, live: boolean, filer: boolean) {
  if (!live)
    return 'Fundamentals come from SEC EDGAR through the KUBER API, which is offline. Start the API (see README) or switch SET → Market data to Auto.';
  if (info.assetClass !== 'EQUITY') return `${info.display} is not a company: no fundamentals.`;
  if (!filer)
    return `No SEC filings for ${info.display}. Fundamentals currently cover SEC-registered companies (US listings and foreign filers); Indian company financials are on the roadmap.`;
  return null;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function formatValue(v: number | null, unit: string, ccy: string): string {
  if (v === null) return '—';
  switch (unit) {
    case 'pct':
      return formatPercent(v, { signed: false, decimals: 1 });
    case 'x':
      return `${formatNumber(v, { decimals: 2 })}x`;
    case 'per_share':
      return formatNumber(v, { decimals: 2 });
    case 'shares':
      return formatCompact(v, { decimals: 2 });
    default:
      return `${ccy === 'USD' ? '' : `${ccy} `}${formatCompact(v, { decimals: 2 })}`;
  }
}

function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly { key: T; label: string; count?: number }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-0.5" role="tablist">
      {items.map((t, i) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`rounded-sm px-2 py-0.5 text-[0.6875rem] font-semibold ${
            value === t.key ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
          }`}
        >
          <span className="mr-1 font-mono opacity-60">{i + 1})</span>
          {t.label}
          {t.count !== undefined && <span className="ml-1 font-mono opacity-60">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Numbered-menu support: "2 <Enter>" in the panel selects the 2nd tab. */
function useMenuSelect<T extends string>(
  panel: PanelState,
  keys: readonly T[],
  select: (key: T) => void,
) {
  const menu = panel.args.menu;
  useEffect(() => {
    const key = menu ? keys[Number(menu) - 1] : undefined;
    if (key) select(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu]);
}

// ── FA: financial analysis ────────────────────────────────────────────────────

const STATEMENT_TABS = [
  { key: 'income', label: 'Income statement' },
  { key: 'balance', label: 'Balance sheet' },
  { key: 'cashflow', label: 'Cash flow' },
  { key: 'ratios', label: 'Ratios' },
] as const satisfies readonly { key: StatementKey; label: string }[];

const DEFAULT_ROW: Record<StatementKey, string> = {
  income: 'revenue',
  balance: 'total_assets',
  cashflow: 'cfo',
  ratios: 'net_margin',
};

function BarChart({
  line,
  labels,
  ccy,
  hint = 'Click a row to chart it',
}: {
  line: ApiStatementLine;
  labels: string[];
  ccy: string;
  hint?: string;
}) {
  // Chronological, oldest left.
  const points = line.values.map((v, i) => ({ v, label: labels[i] ?? '' })).reverse();
  const vals = points.map((p) => p.v ?? 0);
  const max = Math.max(0, ...vals);
  const min = Math.min(0, ...vals);
  const span = max - min || 1;
  const W = 100 / Math.max(points.length, 1);
  return (
    <figure className="px-3 pb-2 pt-1">
      <figcaption className="mb-1 flex items-baseline justify-between text-[0.6875rem] text-text-2">
        <span className="font-semibold text-text">{line.label}</span>
        <span className="font-mono">{hint}</span>
      </figcaption>
      <div className="relative h-28 w-full">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
          <line
            x1="0"
            x2="100"
            y1={(max / span) * 100}
            y2={(max / span) * 100}
            stroke="var(--line-strong)"
            strokeWidth="0.4"
            vectorEffect="non-scaling-stroke"
          />
          {points.map((p, i) => {
            if (p.v === null) return null;
            const zero = (max / span) * 100;
            const h = (Math.abs(p.v) / span) * 100;
            return (
              <rect
                key={i}
                x={i * W + W * 0.15}
                width={W * 0.7}
                y={p.v >= 0 ? zero - h : zero}
                height={Math.max(h, 0.5)}
                fill={p.v >= 0 ? 'var(--series-2)' : 'var(--down)'}
              >
                <title>{`${p.label}: ${formatValue(p.v, line.unit, ccy)}`}</title>
              </rect>
            );
          })}
        </svg>
      </div>
      <div className="flex font-mono text-[0.5625rem] text-text-3">
        {points.map((p, i) => (
          <span key={i} className="flex-1 truncate text-center">
            {p.label}
          </span>
        ))}
      </div>
    </figure>
  );
}

export function FaView({ panel }: { panel: PanelState }) {
  const { info, fallback } = useSecurityView(panel);
  const [statement, setStatement] = useState<StatementKey>(
    (STATEMENT_TABS.find((t) => t.key === panel.args.statement)?.key ?? 'income') as StatementKey,
  );
  const [period, setPeriod] = useState<FinancialPeriod>(
    panel.args.period === 'quarterly' ? 'quarterly' : 'annual',
  );
  const [selected, setSelected] = useState<string | null>(null);
  useMenuSelect(
    panel,
    STATEMENT_TABS.map((t) => t.key),
    setStatement,
  );
  const avail = useFundamentalsAvailable(info);
  const fin = useFinancials(info, period, period === 'annual' ? 10 : 12);

  if (fallback || !info) return fallback;
  const unavailable = availabilityMessage(info, avail.live, avail.filer);
  if (unavailable) return <ViewMessage>{unavailable}</ViewMessage>;
  if (fin.isLoading) return <ViewLoading />;
  if (fin.error) return <ViewMessage tone="error">{errorText(fin.error)}</ViewMessage>;
  const data = fin.data?.data;
  if (!data || data.columns.length === 0)
    return <ViewMessage>No XBRL financial statements filed for {info.display}.</ViewMessage>;

  const lines = data.statements[statement] ?? [];
  const labels = data.columns.map((c) => c.label);
  const chartKey =
    selected && lines.some((l) => l.key === selected) ? selected : DEFAULT_ROW[statement];
  const chartLine = lines.find((l) => l.key === chartKey) ?? lines[0];

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={fin.data?.meta.source}
          asOf={labels[0]}
          note={fin.data?.meta.note ?? undefined}
        />
      }
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5">
        <span className="text-[0.8125rem] font-bold">{info.name}</span>
        <Tabs items={STATEMENT_TABS} value={statement} onChange={setStatement} />
        <div className="ml-auto flex gap-0.5">
          {(['annual', 'quarterly'] as const).map((p) => (
            <button
              key={p}
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`rounded-sm px-2 py-0.5 font-mono text-[0.6875rem] font-semibold capitalize ${
                period === p ? 'bg-amber-50 text-amber-text' : 'text-text-2 hover:bg-surface-2'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      {chartLine && <BarChart line={chartLine} labels={labels} ccy={data.currency} />}
      {lines.length === 0 ? (
        <ViewMessage>No {statement} data reported for these periods.</ViewMessage>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[0.75rem]">
            <thead className="sticky top-0 z-10 bg-surface">
              <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
                <th
                  scope="col"
                  className="sticky left-0 bg-surface px-3 py-1.5 text-left font-semibold"
                >
                  {data.currency} {period === 'quarterly' ? '· quarter ending' : ''}
                </th>
                {data.columns.map((c) => (
                  <th
                    key={c.end}
                    scope="col"
                    className="whitespace-nowrap px-3 py-1.5 text-right font-semibold"
                    title={`Period end ${c.end}`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular font-mono">
              {lines.map((line, i) => (
                <tr
                  key={line.key}
                  onClick={() => setSelected(line.key)}
                  className={`h-6 cursor-pointer hover:bg-amber-50 ${
                    line.key === chartKey ? 'bg-amber-50' : i % 2 ? 'bg-surface-2' : ''
                  }`}
                >
                  <th
                    scope="row"
                    className="sticky left-0 whitespace-nowrap bg-inherit px-3 text-left font-sans font-normal text-text"
                  >
                    {line.label}
                  </th>
                  {line.values.map((v, j) => (
                    <td
                      key={j}
                      className={`whitespace-nowrap px-3 text-right ${v !== null && v < 0 ? 'text-down' : ''}`}
                    >
                      {formatValue(v, line.unit, data.currency)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ViewShell>
  );
}

// ── CF: company filings ───────────────────────────────────────────────────────

const FILING_GROUPS = [
  { key: 'all', label: 'All' },
  { key: 'periodic', label: 'Annual & quarterly' },
  { key: 'current', label: 'Current (8-K)' },
  { key: 'ownership', label: 'Insider & ownership' },
  { key: 'proxy', label: 'Proxy' },
  { key: 'registration', label: 'Registration' },
  { key: 'other', label: 'Other' },
] as const;
type FilingGroup = (typeof FILING_GROUPS)[number]['key'];

/** 8-K item codes → plain-language event names. */
const ITEMS_8K: Record<string, string> = {
  '1.01': 'Material agreement',
  '1.02': 'Agreement terminated',
  '2.01': 'Acquisition/disposition',
  '2.02': 'Results of operations',
  '2.03': 'New obligation',
  '2.05': 'Restructuring costs',
  '2.06': 'Impairment',
  '3.01': 'Delisting notice',
  '3.02': 'Unregistered equity sale',
  '4.01': 'Auditor change',
  '5.02': 'Officer/director change',
  '5.03': 'Bylaws amendment',
  '5.07': 'Shareholder vote',
  '7.01': 'Reg FD disclosure',
  '8.01': 'Other events',
  '9.01': 'Exhibits',
};

function describeItems(items: string | null) {
  if (!items) return null;
  return items
    .split(',')
    .map((i) => ITEMS_8K[i.trim()] ?? `Item ${i.trim()}`)
    .filter((t) => t !== 'Exhibits')
    .join(' · ');
}

export function CfView({ panel }: { panel: PanelState }) {
  const { info, fallback } = useSecurityView(panel);
  const [group, setGroup] = useState<FilingGroup>('all');
  const [query, setQuery] = useState('');
  useMenuSelect(
    panel,
    FILING_GROUPS.map((g) => g.key),
    setGroup,
  );
  const avail = useFundamentalsAvailable(info);
  const res = useFilings(info);

  const rows = useMemo(() => {
    const all: ApiFiling[] = res.data?.data.filings ?? [];
    const q = query.trim().toLowerCase();
    return all.filter(
      (f) =>
        (group === 'all' || f.group === group) &&
        (!q ||
          f.form.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          (describeItems(f.items) ?? '').toLowerCase().includes(q)),
    );
  }, [res.data, group, query]);

  if (fallback || !info) return fallback;
  const unavailable = availabilityMessage(info, avail.live, avail.filer);
  if (unavailable) return <ViewMessage>{unavailable}</ViewMessage>;
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const counts = res.data?.data.groups ?? {};
  const total = res.data?.data.total ?? 0;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          note={`${rows.length} of ${total} filings · opens sec.gov in a new tab`}
        />
      }
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-1.5">
        <Tabs
          items={FILING_GROUPS.map((g) => ({
            ...g,
            count: g.key === 'all' ? total : (counts[g.key] ?? 0),
          }))}
          value={group}
          onChange={setGroup}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter: 10-K, results, director…"
          aria-label="Filter filings"
          className="ml-auto w-56 rounded-sm border border-line bg-surface px-2 py-0.5 font-mono text-[0.6875rem] outline-none focus:border-amber-500"
        />
      </div>
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            <th scope="col" className="px-3 py-1.5 text-left font-semibold">
              Filed
            </th>
            <th scope="col" className="px-3 py-1.5 text-left font-semibold">
              Form
            </th>
            <th scope="col" className="px-3 py-1.5 text-left font-semibold">
              Description
            </th>
            <th scope="col" className="hidden px-3 py-1.5 text-left font-semibold md:table-cell">
              Period
            </th>
            <th scope="col" className="px-3 py-1.5 text-right font-semibold">
              Links
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 400).map((f, i) => {
            const events = describeItems(f.items);
            return (
              <tr
                key={f.accession}
                className={`h-6 hover:bg-amber-50 ${i % 2 ? 'bg-surface-2' : ''}`}
              >
                <td className="whitespace-nowrap px-3 font-mono">{f.filing_date}</td>
                <td className="whitespace-nowrap px-3 font-mono font-semibold">{f.form}</td>
                <td className="max-w-0 truncate px-3 text-text" title={events ?? f.description}>
                  {events ?? f.description}
                </td>
                <td className="hidden whitespace-nowrap px-3 font-mono text-text-2 md:table-cell">
                  {f.report_date ?? ''}
                </td>
                <td className="whitespace-nowrap px-3 text-right font-mono">
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline"
                  >
                    Doc
                  </a>
                  <span className="text-text-3"> · </span>
                  <a
                    href={f.index_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:underline"
                  >
                    Index
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length > 400 && (
        <p className="px-3 py-2 text-[0.6875rem] text-text-3">
          Showing the 400 most recent; refine with the filter.
        </p>
      )}
      {rows.length === 0 && <ViewMessage>No filings match.</ViewMessage>}
    </ViewShell>
  );
}

// ── DES additions: SEC profile + key financials ───────────────────────────────

const pick = (lines: ApiStatementLine[] | undefined, key: string) =>
  lines?.find((l) => l.key === key)?.values ?? [];

export function DesFundamentals({
  info,
  quote,
}: {
  info: SecurityInfo;
  quote: DerivedQuote | null;
}) {
  const avail = useFundamentalsAvailable(info);
  const profile = useProfile(info);
  const fin = useFinancials(info, 'annual', 10);
  if (!avail.enabled) return null;

  const p = profile.data?.data;
  const f = fin.data?.data;
  const ccy = f?.currency ?? 'USD';
  const inc = f?.statements.income;
  const rat = f?.statements.ratios;
  const revenue = pick(inc, 'revenue')[0] ?? null;
  const netIncome = pick(inc, 'net_income')[0] ?? null;
  const eps = pick(inc, 'eps_diluted')[0] ?? null;
  const shares = p?.shares_outstanding ?? null;
  const price = quote?.last ?? null;
  const mktCap = price !== null && shares ? price * shares : null;
  const pe = price !== null && eps ? price / eps : null;

  const kpis: [string, string, string?][] = [
    [`Revenue (${f?.columns[0]?.label ?? 'FY'})`, formatValue(revenue, 'money', ccy)],
    ['Net income', formatValue(netIncome, 'money', ccy)],
    ['EPS (diluted)', formatValue(eps, 'per_share', ccy)],
    ['Net margin', formatValue(pick(rat, 'net_margin')[0] ?? null, 'pct', ccy)],
    ['Revenue growth', formatValue(pick(rat, 'revenue_growth')[0] ?? null, 'pct', ccy)],
    ['Return on equity', formatValue(pick(rat, 'roe')[0] ?? null, 'pct', ccy)],
    ['Free cash flow', formatValue(pick(rat, 'fcf')[0] ?? null, 'money', ccy)],
    ['Shares outstanding', formatValue(shares, 'shares', ccy), p?.shares_as_of ?? undefined],
    ...(mktCap !== null
      ? [['Market cap', formatValue(mktCap, 'money', ccy)] as [string, string]]
      : []),
    ...(pe !== null
      ? [['P/E (trailing FY)', formatNumber(pe, { decimals: 1 })] as [string, string]]
      : []),
    ...(p?.public_float
      ? [
          [
            'Public float',
            formatValue(p.public_float, 'money', 'USD'),
            p.public_float_as_of ?? undefined,
          ] as [string, string, string?],
        ]
      : []),
  ];

  const facts: [string, string | null | undefined][] = [
    ['Legal name', p?.legal_name],
    ['Industry (SIC)', p?.industry ? `${p.industry} (${p.sic})` : null],
    ['Filer category', p?.category],
    ['Fiscal year end', p?.fiscal_year_end],
    ['Incorporated', p?.state_of_incorporation],
    ['Headquarters', p?.business_address],
    ['Phone', p?.phone],
    ['EIN', p?.ein],
    [
      'Listings',
      p
        ? [...p.tickers].join(', ') + (p.exchanges.length ? ` (${p.exchanges.join(', ')})` : '')
        : null,
    ],
    [
      'Former names',
      p?.former_names.length
        ? p.former_names
            .map((n) => `${n.name}${n.until ? ` (until ${n.until.slice(0, 4)})` : ''}`)
            .join('; ')
        : null,
    ],
  ];

  return (
    <>
      <SectionLabel>Key financials · SEC filings</SectionLabel>
      {fin.isLoading ? (
        <ViewLoading />
      ) : fin.error ? (
        <ViewMessage tone="error">{errorText(fin.error)}</ViewMessage>
      ) : (
        <div className="grid grid-cols-2 border-l border-line sm:grid-cols-4">
          {kpis.map(([label, value, sub]) => (
            <KpiTile
              key={label}
              label={label}
              value={value}
              {...(sub
                ? { sub: <span className="text-[0.625rem] text-text-3">as of {sub}</span> }
                : {})}
            />
          ))}
        </div>
      )}
      <SectionLabel>Company profile · SEC EDGAR</SectionLabel>
      {profile.isLoading ? (
        <ViewLoading />
      ) : profile.error ? (
        <ViewMessage tone="error">{errorText(profile.error)}</ViewMessage>
      ) : (
        <dl className="grid grid-cols-[8.5rem_1fr] gap-y-1 px-3 text-[0.75rem]">
          {facts
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-text-3">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
      )}
    </>
  );
}

// ── DVD: dividends ────────────────────────────────────────────────────────────

const DPS_TABS = [
  { key: 'annual', label: 'By fiscal year' },
  { key: 'quarterly', label: 'By quarter' },
] as const;

/**
 * DVD: dividends per share as companies tag them in SEC filings: trailing amount, yield,
 * payout, growth and streaks, by fiscal year and quarter.
 */
export function DvdView({ panel }: { panel: PanelState }) {
  const { info, fallback } = useSecurityView(panel);
  const [tab, setTab] = useState<'annual' | 'quarterly'>(
    panel.args.period === 'quarterly' ? 'quarterly' : 'annual',
  );
  useMenuSelect(
    panel,
    DPS_TABS.map((t) => t.key),
    setTab,
  );
  const avail = useFundamentalsAvailable(info);
  const res = useDividends(info);

  if (fallback || !info) return fallback;
  const unavailable = availabilityMessage(info, avail.live, avail.filer);
  if (unavailable)
    return (
      <ViewMessage>
        {unavailable
          .replace('Fundamentals', 'Dividend history')
          .replace(': no fundamentals', ': no dividends')}
      </ViewMessage>
    );
  if (res.isLoading) return <ViewLoading />;
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const d = res.data!.data;
  const ccy = d.currency;
  const dps = (v: number | null) =>
    v === null ? '—' : `${formatNumber(v, { decimals: 2 })} ${ccy}`;
  const pct = (v: number | null) => formatPercent(v, { signed: false, decimals: 1 });

  if (d.annual.length === 0 && d.quarterly.length === 0)
    return (
      <ViewMessage>
        {info.display} has not reported a dividend per share in its SEC filings. Companies that
        return cash through buybacks only, or have never paid, show nothing here.
      </ViewMessage>
    );

  const rows: {
    end: string;
    label: string;
    dps: number;
    eps?: number | null;
    payout?: number | null;
  }[] = tab === 'annual' ? d.annual : d.quarterly;
  const chartRows = rows.slice(0, tab === 'annual' ? 15 : 20);
  const line: ApiStatementLine = {
    key: 'dps',
    label: 'Dividend per share',
    unit: 'per_share',
    values: chartRows.map((r) => r.dps),
  };

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of?.slice(0, 10)}
          note="Declared per share, by fiscal period · SEC data does not carry ex-dates · splits not adjusted"
        />
      }
    >
      <div className="grid grid-cols-2 @lg:grid-cols-5">
        <KpiTile
          label="Trailing dividend"
          value={dps(d.trailing_dps)}
          sub={
            <span className="text-text-3">{d.pays ? d.trailing_basis : 'No recent dividend'}</span>
          }
        />
        <KpiTile
          label="Yield"
          value={pct(d.yield)}
          sub={
            d.price !== null ? (
              <span className="text-text-3">
                on {formatNumber(d.price, { decimals: 2 })} ({d.price_date})
              </span>
            ) : (
              <span className="text-text-3">No price on file</span>
            )
          }
        />
        <KpiTile
          label="Payout ratio"
          value={pct(d.payout)}
          sub={<span className="text-text-3">of diluted EPS, last fiscal year</span>}
        />
        <KpiTile
          label="Growth a year"
          value={pct(d.growth_5y ?? d.growth_1y)}
          sub={
            <span className="text-text-3">
              {d.growth_5y !== null ? '5-year compound' : '1 year'}
              {d.growth_10y !== null && ` · 10y ${pct(d.growth_10y)}`}
            </span>
          }
        />
        <KpiTile
          label="Years of increases"
          value={String(d.years_of_increases)}
          sub={<span className="text-text-3">{d.years_without_cut} without a cut</span>}
        />
      </div>

      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <Tabs items={DPS_TABS} value={tab} onChange={setTab} />
      </div>
      <BarChart
        line={line}
        labels={chartRows.map((r) => r.label)}
        ccy={ccy}
        hint={`${ccy} per share`}
      />

      <table className="w-full font-mono text-[0.75rem] tabular">
        <thead>
          <tr className="h-6 border-b border-line text-right font-sans text-[0.625rem] uppercase tracking-[0.06em] text-text-3">
            <th scope="col" className="px-3 text-left font-semibold">
              {tab === 'annual' ? 'Fiscal year' : 'Quarter'}
            </th>
            <th scope="col" className="px-3 font-semibold">
              Dividend
            </th>
            <th scope="col" className="px-3 font-semibold">
              Change
            </th>
            {tab === 'annual' && (
              <>
                <th scope="col" className="px-3 font-semibold">
                  EPS (diluted)
                </th>
                <th scope="col" className="px-3 font-semibold">
                  Payout
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const prev = rows[i + (tab === 'annual' ? 1 : 4)]?.dps;
            const change = prev ? r.dps / prev - 1 : null;
            return (
              <tr key={r.end} className="h-6 border-b border-line text-right">
                <td className="px-3 text-left">
                  {r.label} <span className="text-text-3">{r.end}</span>
                </td>
                <td className="px-3">{formatNumber(r.dps, { decimals: 4 })}</td>
                <td
                  className={`px-3 ${change === null ? 'text-text-3' : change > 0.0001 ? 'text-up' : change < -0.0001 ? 'text-down' : ''}`}
                >
                  {change === null ? '—' : formatPercent(change, { decimals: 1 })}
                </td>
                {tab === 'annual' && (
                  <>
                    <td className="px-3">{formatNumber(r.eps, { decimals: 2 })}</td>
                    <td className="px-3">{pct(r.payout ?? null)}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {tab === 'quarterly' && (
        <p className="px-3 py-1.5 text-[0.6875rem] text-text-3">
          Change is against the same quarter a year earlier. A fourth quarter is the fiscal-year
          total less the three reported quarters.
        </p>
      )}
    </ViewShell>
  );
}

// ── MGMT: officers and board ─────────────────────────────────────────────────

function PeopleTable({
  people,
  role,
  onInsiders,
}: {
  people: ApiInsiderPerson[];
  role: (p: ApiInsiderPerson) => string;
  onInsiders: () => void;
}) {
  return (
    <table className="w-full text-[0.75rem]">
      <thead className="sr-only">
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Role</th>
          <th scope="col">Last filing</th>
        </tr>
      </thead>
      <tbody>
        {people.map((p) => (
          <tr key={p.cik} className="h-6 border-b border-line">
            <td className="px-3 font-semibold text-text">{p.name}</td>
            <td className="px-3 text-text-2">{role(p)}</td>
            <td className="px-3 text-right font-mono text-[0.6875rem] text-text-3 whitespace-nowrap">
              <button
                onClick={onInsiders}
                className="hover:text-blue-600"
                title="Open insider trades"
              >
                {p.last_filed} · {p.filings} filing{p.filings === 1 ? '' : 's'}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * MGMT: executive officers, directors and 10% owners, as named in their own SEC Forms 3, 4 and
 * 5 over the last two years.
 */
export function MgmtView({ panel }: { panel: PanelState }) {
  const { info, fallback } = useSecurityView(panel);
  const avail = useFundamentalsAvailable(info);
  const res = useManagement(info);
  const open = useOpenElsewhere(panel.id);

  if (fallback || !info) return fallback;
  const unavailable = availabilityMessage(info, avail.live, avail.filer);
  if (unavailable)
    return (
      <ViewMessage>
        {unavailable
          .replace('Fundamentals come', 'Management data comes')
          .replace(': no fundamentals', ': no management')
          .replace('Fundamentals currently cover', 'Management data covers')
          .replace('Indian company financials are', 'Indian company boards are')}
      </ViewMessage>
    );
  if (res.isLoading)
    return (
      <div>
        <p className="px-3 pt-3 text-[0.6875rem] text-text-3">
          Reading recent ownership filings from SEC EDGAR. The first look at a company takes a few
          seconds.
        </p>
        <ViewLoading />
      </div>
    );
  if (res.error) return <ViewMessage tone="error">{errorText(res.error)}</ViewMessage>;
  const d = res.data!.data;
  const insiders = () =>
    open(`${panel.security ? formatSecurity(panel.security) : info.display} HDS`);
  const empty = d.officers.length + d.directors.length + d.owners.length === 0;

  return (
    <ViewShell
      footer={
        <ViewFooter
          source={res.data?.meta.source}
          asOf={res.data?.meta.as_of?.slice(0, 10)}
          note={`From ${d.filings_read} recent Forms 3, 4 and 5 · insiders who file, not every manager`}
        />
      }
    >
      {empty ? (
        <p className="p-4 text-[0.75rem] text-text-2">
          No officers or directors have filed Forms 3, 4 or 5 for {info.display} in the last two
          years. Foreign private issuers are exempt from these filings.
        </p>
      ) : (
        <>
          <SectionLabel>Executive officers ({d.officers.length})</SectionLabel>
          <PeopleTable
            people={d.officers}
            role={(p) =>
              [p.title ?? 'Officer', p.director ? 'Director' : null].filter(Boolean).join(' · ')
            }
            onInsiders={insiders}
          />
          <SectionLabel>
            Board of directors ({d.directors.length + d.officers.filter((p) => p.director).length})
          </SectionLabel>
          <PeopleTable
            people={[...d.officers.filter((p) => p.director), ...d.directors]}
            role={(p) =>
              p.officer
                ? `Director, also ${p.title ?? 'an officer'}`
                : p.ten_percent
                  ? 'Director · 10% owner'
                  : 'Director'
            }
            onInsiders={insiders}
          />
          {d.owners.length > 0 && (
            <>
              <SectionLabel>10% owners ({d.owners.length})</SectionLabel>
              <PeopleTable
                people={d.owners}
                role={(p) => p.other ?? '10% owner'}
                onInsiders={insiders}
              />
            </>
          )}
        </>
      )}
      {d.proxy_url && (
        <p className="px-3 py-2 text-[0.6875rem]">
          Pay, ages and biographies are in the latest{' '}
          <a
            href={d.proxy_url}
            target="_blank"
            rel="noreferrer"
            className="text-blue-600 hover:underline"
          >
            proxy statement (DEF 14A) on sec.gov
          </a>
          .
        </p>
      )}
    </ViewShell>
  );
}
