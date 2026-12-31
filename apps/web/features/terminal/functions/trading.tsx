'use client';

import { formatCompact, formatNumber, formatPercent, type PanelState } from '@kuber/core';
import { SERIES_VARS } from '@kuber/ui';
import { DESKS, newRun, reduceRun, type AnalysisRun } from '@/features/trading/analysis';
import { pickCompanies, shortName, type Members } from '@/features/trading/companies';
import { verdict } from '@/features/trading/verdict';
import {
  streamAnalysis,
  tradingApi,
  type Analysis,
  type Effect,
  type Graded,
  type Group,
  type Market,
  type Rule,
  type Stats,
  type View,
} from '@/lib/api/trading';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCountries, useSecurity } from '../data/hooks';
import { useDataMode } from '../data/mode';
import { LineChart, type LineSpec } from './line-chart';
import { FIELD, Kpis, Note, Open, Table, Td, Th, Toolbar } from './table';
import {
  ChangeText,
  errorText,
  KpiTile,
  LiveOnly,
  Pills,
  SectionLabel,
  Sparkline,
  useOpenElsewhere,
  ViewFooter,
  ViewLoading,
  ViewMessage,
  ViewShell,
} from './ui';

const HOUR = 60 * 60_000;
const p0 = (v: number | null | undefined) => formatPercent(v, { decimals: 0, signed: false });
const p1 = (v: number | null | undefined) => formatPercent(v, { decimals: 1 });
const useLive = () => useDataMode((s) => s.mode) === 'live';

/** Shared states of a query view: sample mode, error, loading. Null when there is data. */
function state(mode: string | null, q: { error: unknown; data: unknown }): React.ReactNode {
  if (mode === 'sample') return <LiveOnly />;
  if (q.error) return <ViewMessage tone="error">{errorText(q.error)}</ViewMessage>;
  return q.data ? null : <ViewLoading />;
}

const VIEWS: Record<View, { label: string; cls: string; glyph: string }> = {
  shortlist: { label: 'Shortlist', cls: 'text-up', glyph: '▲' },
  watch: { label: 'Watch', cls: 'text-blue-600', glyph: '●' },
  neutral: { label: 'Neutral', cls: 'text-text-2', glyph: '■' },
  avoid: { label: 'Avoid', cls: 'text-down', glyph: '▼' },
};

function ViewText({ view }: { view: View | null }) {
  if (!view)
    return (
      <span className="text-text-3" title="KUBER gives facts, not a view, on Indian shares">
        Not rated
      </span>
    );
  const v = VIEWS[view];
  return (
    <span className={`whitespace-nowrap font-semibold ${v.cls}`}>
      <span aria-hidden className="mr-1 text-[0.5rem]">
        {v.glyph}
      </span>
      {v.label}
    </span>
  );
}

function Score({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="h-1.5 w-12 bg-line">
        <span className="block h-full bg-amber-500" style={{ width: `${v}%` }} />
      </span>
      <span className="tabular w-6 text-right font-mono">{Math.round(value)}</span>
    </span>
  );
}

function Rules({ title, rules }: { title: string; rules: Rule[] }) {
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <ul className="space-y-1 px-3 pb-2 text-[0.75rem]">
        {rules.map((r) => (
          <li key={r.text} className="flex gap-2">
            <span aria-hidden className={`font-mono ${r.met ? 'text-text' : 'text-text-3'}`}>
              {r.met ? '☑' : '☐'}
            </span>
            <span className={r.met ? 'text-text' : 'text-text-2'}>
              {r.text}
              {r.level != null && ` (${formatNumber(r.level)})`}
              <span className="sr-only">{r.met ? ': true now' : ': not true now'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── TSIG ─────────────────────────────────────────────────────────────────────

const RISKS = ['conservative', 'moderate', 'aggressive'] as const;

export function TsigView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const open = useOpenElsewhere(panel.id);
  const security = useSecurity(panel.security);
  const symbol = security.data?.display;
  const [account, setAccount] = useState('100000');
  const [risk, setRisk] = useState<(typeof RISKS)[number]>('moderate');
  const money = Number(account) > 0 ? Number(account) : 100_000;
  const q = useQuery({
    queryKey: ['trading', 'signal', symbol, money, risk],
    queryFn: ({ signal }) => tradingApi.signal(symbol!, money, risk, signal),
    enabled: mode === 'live' && !!symbol,
    staleTime: 60_000,
    retry: 0,
    placeholderData: (old) => (old?.data.symbol === symbol ? old : undefined),
  });
  if (security.data === null) return <ViewMessage tone="error">No matching security.</ViewMessage>;
  const wait = state(mode, q);
  if (wait || !q.data) return wait;
  const s = q.data.data;
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data.meta.source ?? undefined}
          asOf={s.last_close_date}
          note={q.data.meta.note ?? undefined}
        />
      }
    >
      <Kpis>
        <KpiTile label="View" value={<ViewText view={s.view} />} sub={s.group_label} />
        <KpiTile
          label="Score out of 100"
          value={Math.round(s.score)}
          sub={`against ${s.ranked_against} others`}
        />
        <KpiTile
          label={s.price_is_live ? 'Price' : s.lagged ? 'Delayed close' : 'Last close'}
          value={formatNumber(s.price)}
          sub={s.currency}
        />
        <KpiTile label="Trend return" value={p1(s.raw.trend_return)} />
        <KpiTile label="Swings a year" value={p0(s.volatility)} />
        <KpiTile label="Worst fall, 1 year" value={p1(-s.max_drawdown_1y)} />
        <KpiTile label="RSI 14" value={s.rsi14 === null ? '—' : Math.round(s.rsi14)} />
        <KpiTile
          label="50 / 200 day average"
          value={`${formatNumber(s.sma50, { decimals: 0 })} / ${formatNumber(s.sma200, { decimals: 0 })}`}
        />
      </Kpis>
      {s.lagged && (
        <Note>
          Indian prices here are at least 30 days old, so KUBER shows facts only: no view, timing or
          position size.
        </Note>
      )}
      {s.cautions.length > 0 && (
        <>
          <SectionLabel>What holds it back</SectionLabel>
          <ul className="list-disc space-y-0.5 px-3 pl-7 text-[0.75rem] text-text">
            {s.cautions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      )}
      <SectionLabel>What makes up the score</SectionLabel>
      <ul className="grid gap-x-6 gap-y-1 px-3 pb-1 text-[0.75rem] @lg:grid-cols-2">
        {Object.entries(s.contributions).map(([k, v]) => (
          <li key={k} className="flex justify-between gap-2">
            <span className="text-text-2">{s.factor_labels[k] ?? k}</span>
            <span className="tabular font-mono">{v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2)}</span>
          </li>
        ))}
      </ul>
      {s.timing && (
        <div className="grid @2xl:grid-cols-2">
          <Rules title="Rules would buy when all are true" rules={s.timing.enter} />
          <Rules title="Rules would sell when any is true" rules={s.timing.leave} />
        </div>
      )}
      {s.plan && (
        <>
          <SectionLabel>Position size</SectionLabel>
          <div className="flex flex-wrap items-center gap-2 px-3 pb-2 text-[0.75rem]">
            <label className="flex items-center gap-1.5">
              Account, {s.currency}
              <input
                type="number"
                min={1}
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className={`${FIELD} w-28`}
              />
            </label>
            <Pills items={RISKS} value={risk} onChange={setRisk} label="Risk" />
          </div>
          <Kpis>
            <KpiTile label="Quantity" value={formatNumber(s.plan.quantity, { decimals: 0 })} />
            <KpiTile
              label="Value"
              value={formatNumber(s.plan.value, { decimals: 0 })}
              sub={`${p0(s.plan.weight)} of account`}
            />
            <KpiTile label="Stop at" value={formatNumber(s.plan.stop)} />
            <KpiTile
              label="Loss at stop"
              value={formatNumber(s.plan.loss_at_stop, { decimals: 0 })}
            />
          </Kpis>
        </>
      )}
      <div className="flex gap-4 px-3 py-2 text-[0.75rem]">
        <Open onClick={() => open(`${s.symbol} ANLT`)}>Ask the analyst team</Open>
        <Open onClick={() => open(`${s.symbol} OMON`)}>Option chain</Open>
      </div>
    </ViewShell>
  );
}

// ── RANK ─────────────────────────────────────────────────────────────────────

const GROUPS: { key: Group; label: string }[] = [
  { key: 'us_stocks', label: 'US stocks' },
  { key: 'india_stocks', label: 'India' },
  { key: 'country_funds', label: 'Countries' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'currencies', label: 'FX' },
];

export function RankView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const open = useOpenElsewhere(panel.id);
  const [group, setGroup] = useState<Group>(
    () => GROUPS.find((g) => g.key.startsWith(panel.args.group ?? '-'))?.key ?? 'us_stocks',
  );
  const q = useQuery({
    queryKey: ['trading', 'ideas', group, 50],
    queryFn: ({ signal }) => tradingApi.ideas(group, 50, signal),
    enabled: mode === 'live',
    staleTime: 10 * 60_000,
  });
  const wait = state(mode, q);
  const d = q.data?.data;
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data?.meta.source ?? undefined}
          asOf={q.data?.meta.as_of}
          note={q.data?.meta.note ?? undefined}
        />
      }
    >
      <Toolbar>
        <Pills items={GROUPS} value={group} onChange={setGroup} label="Group" />
        {d && <span className="ml-auto text-text-3">{d.count} ranked</span>}
      </Toolbar>
      {wait ?? (
        <Table
          head={
            <>
              <Th>#</Th>
              <Th left>Security</Th>
              <Th left>Score</Th>
              <Th left>View</Th>
              <Th>Last</Th>
              <Th>Trend</Th>
              <Th>Swings</Th>
              <Th>3 months</Th>
            </>
          }
        >
          {d!.items.map((i, n) => (
            <tr key={i.security_id} className="hover:bg-surface-2">
              <Td className="text-text-3">{n + 1}</Td>
              <Td left>
                <Open onClick={() => open(`${i.symbol} TSIG`)}>{i.symbol}</Open>
                <span className="block max-w-48 truncate text-[0.6875rem] text-text-2">
                  {shortName(i.name)}
                </span>
              </Td>
              <Td left>
                <Score value={i.score} />
              </Td>
              <Td left>
                <ViewText view={i.view} />
              </Td>
              <Td>{formatNumber(i.last, { decimals: i.last < 10 ? 4 : 2 })}</Td>
              <Td>
                <ChangeText pct={i.raw.trend_return} />
              </Td>
              <Td>{p0(i.raw.vol)}</Td>
              <Td>
                <Sparkline values={i.spark} width={64} />
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Note>
        A high score means a strong price trend for the risk taken, not a forecast. See BTST for how
        these rules did in the past.
      </Note>
    </ViewShell>
  );
}

// ── ANLT ─────────────────────────────────────────────────────────────────────

const MARK: Record<Effect, [string, string, string]> = {
  helps: ['+', 'text-up', 'Helps'],
  hurts: ['−', 'text-down', 'Hurts'],
  unclear: ['?', 'text-text-3', 'Unclear'],
};

export function AnltView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const client = useQueryClient();
  const security = useSecurity(panel.security);
  const symbol = security.data?.display;
  const key = useMemo(() => ['trading', 'analysis', symbol], [symbol]);
  const [run, setRun] = useState<AnalysisRun | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    // A finished report is kept, so coming back to the panel does not study the company again.
    setRun(client.getQueryData<AnalysisRun>(key) ?? null);
    return () => abort.current?.abort();
  }, [client, key]);

  if (mode === 'sample') return <LiveOnly />;
  if (security.data === null) return <ViewMessage tone="error">No matching security.</ViewMessage>;
  if (!symbol) return <ViewLoading />;

  const start = () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    let now = newRun();
    const show = (next: AnalysisRun) => {
      if (ctl.signal.aborted) return;
      now = next;
      setRun(next);
      if (next.result) client.setQueryData(key, next);
    };
    show(now);
    streamAnalysis({ symbol }, (e) => show(reduceRun(now, e)), ctl.signal)
      .then(() => show(reduceRun(now, { event: 'done', data: {} })))
      .catch((err: unknown) => show({ ...now, error: errorText(err) }));
  };
  const busy = !!run && !run.result && !run.error;
  const reading = run?.sources.find((s) => s.status === 'reading');
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={run?.result ? `${run.result.sources_read} sources, listed below` : 'KUBER AI'}
          asOf={run?.result?.studied_at.slice(0, 10)}
          note="Written by AI; check the sources"
        />
      }
    >
      <Toolbar>
        <span className="font-semibold">{security.data?.name}</span>
        <button
          onClick={start}
          disabled={busy}
          className="ml-auto h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? 'Working…' : run?.error ? 'Try again' : run ? 'Study again' : 'Start the study'}
        </button>
      </Toolbar>
      {!run && (
        <Note>
          Four AI analysts study the business, its rivals, its finances and the world around it.
          Then a lead weighs both sides. It takes up to a minute.
        </Note>
      )}
      {busy && (
        <>
          <ul className="grid grid-cols-2 border-l border-line @xl:grid-cols-4">
            {DESKS.map((d) => {
              const s = run.desks[d.key] ?? 'waiting';
              return (
                <li key={d.key} className="border-b border-r border-line px-3 py-2 text-[0.75rem]">
                  <p className="font-semibold">{d.name}</p>
                  <p className="text-text-2">{d.area}</p>
                  <p className={`mt-1 font-mono ${s === 'failed' ? 'text-down' : 'text-text-3'}`}>
                    {
                      {
                        waiting: 'Waiting',
                        working: 'Thinking…',
                        done: 'Reported',
                        failed: 'Could not finish',
                      }[s]
                    }
                  </p>
                </li>
              );
            })}
          </ul>
          <p role="status" className="px-3 py-2 text-[0.75rem] text-text-2">
            {run.lead === 'working'
              ? 'The lead is weighing both sides.'
              : reading
                ? `Reading ${reading.label}`
                : 'The analysts are working.'}
          </p>
        </>
      )}
      {run?.error && <ViewMessage tone="error">{run.error}</ViewMessage>}
      {run?.result && <Report a={run.result} />}
    </ViewShell>
  );
}

function Report({ a }: { a: Analysis }) {
  const order = new Map(a.citations.map((c, i) => [c.id, i + 1]));
  const point = (text: string, cite: string, effect: Effect) => {
    const [glyph, cls, label] = MARK[effect];
    return (
      <li key={text} className="flex gap-2">
        <span aria-label={label} className={`font-mono font-bold ${cls}`}>
          {glyph}
        </span>
        <span>
          {text}
          {order.has(cite) && (
            <span className="ml-1 font-mono text-[0.625rem] text-text-3">[{order.get(cite)}]</span>
          )}
        </span>
      </li>
    );
  };
  const list = 'space-y-1 px-3 pb-2 text-[0.75rem] leading-relaxed';
  return (
    <article>
      <div className="px-3 pt-3">
        {a.view && <ViewText view={a.view} />}
        <h2 className="text-[1rem] font-semibold leading-snug">{a.headline}</h2>
        <p className="mt-1.5 max-w-[80ch] leading-relaxed">{a.thesis}</p>
        {a.view_reason && <p className="mt-1.5 max-w-[80ch] text-text-2">{a.view_reason}</p>}
      </div>
      <div className="grid @2xl:grid-cols-2">
        <div>
          <SectionLabel>The case for</SectionLabel>
          <ul className={list}>{a.for.map((i) => point(i.text, i.cite, 'helps'))}</ul>
        </div>
        <div>
          <SectionLabel>The case against</SectionLabel>
          <ul className={list}>{a.against.map((i) => point(i.text, i.cite, 'hurts'))}</ul>
        </div>
      </div>
      {a.timing && (
        <div className="grid @2xl:grid-cols-2">
          <Rules title="Rules would buy when all are true" rules={a.timing.enter} />
          <Rules title="Rules would sell when any is true" rules={a.timing.leave} />
        </div>
      )}
      <SectionLabel>What decides it from here</SectionLabel>
      <div className={list}>
        <p>{a.decides}</p>
        <ul className="list-disc pl-4 text-text-2">
          {a.watch.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      </div>
      {a.desks.map((d) => (
        <details key={d.desk} className="border-t border-line">
          <summary className="cursor-pointer px-3 py-1.5 text-[0.75rem] font-semibold">
            {d.title}
          </summary>
          <p className="max-w-[80ch] px-3 pb-2 text-[0.75rem] leading-relaxed">{d.summary}</p>
          <ul className={list}>{d.points.map((p) => point(p.text, p.cite, p.effect))}</ul>
          {d.unknown.length > 0 && (
            <p className="px-3 pb-2 text-[0.75rem] text-text-2">
              Could not establish: {d.unknown.join('; ')}
            </p>
          )}
        </details>
      ))}
      {a.missing_desks.length > 0 && (
        <Note>No report from: {a.missing_desks.join(', ')}. Read the rest with that in mind.</Note>
      )}
      <SectionLabel>Sources</SectionLabel>
      <ol className="list-decimal space-y-0.5 px-3 pb-3 pl-9 text-[0.6875rem] text-text-2">
        {a.citations.map((c) => (
          <li key={c.id}>
            {c.url && /^https?:/.test(c.url) ? (
              <a
                href={c.url}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 hover:underline"
              >
                {c.label}
              </a>
            ) : (
              c.label
            )}
            {c.source && `, ${c.source}`}
            {c.as_of && `, ${c.as_of.slice(0, 10)}`}
          </li>
        ))}
      </ol>
    </article>
  );
}

// ── INDS and MEMB ────────────────────────────────────────────────────────────

function useIndustries(country: string) {
  const live = useLive();
  return useQuery({
    queryKey: ['trading', 'industries', country],
    queryFn: ({ signal }) => tradingApi.industries(country, signal),
    enabled: live,
    staleTime: HOUR,
    placeholderData: (old) => old,
  });
}

/** Accepts IND, IN or a name such as South_Africa. */
export function CountryPick({
  value,
  onChange,
}: {
  value: string;
  onChange: (iso3: string) => void;
}) {
  const res = useCountries();
  const all = useMemo(
    () => [...(res.data?.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [res.data],
  );
  return (
    <select
      aria-label="Country"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${FIELD} max-w-48`}
    >
      {!all.some((c) => c.iso3 === value) && <option>{value}</option>}
      {all.map((c) => (
        <option key={c.iso3} value={c.iso3}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

const cr = (v: number | null, india: boolean) =>
  v === null ? '—' : formatCompact(v, { decimals: 1, system: india ? 'indian' : 'intl' });

export function IndsView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const open = useOpenElsewhere(panel.id);
  const [country, setCountry] = useState(panel.args.country?.toUpperCase() ?? 'IND');
  const [text, setText] = useState(panel.args.q?.replace(/[_+]/g, ' ') ?? '');
  const q = useIndustries(country);
  const d = q.data?.data;
  const rows = useMemo(
    () => pickCompanies(d?.ranked ?? [], { text, members: 'all', order: 'size' }),
    [d, text],
  );
  const wait = state(mode, q);
  const india = d?.country === 'IND';
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data?.meta.source ?? undefined}
          asOf={q.data?.meta.as_of}
          note={q.data?.meta.note ?? undefined}
        />
      }
    >
      <Toolbar>
        <CountryPick value={country} onChange={setCountry} />
        <input
          aria-label="Find a company"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Find a company"
          className={`${FIELD} w-40`}
        />
        {d && rows.length > 0 && (
          <span className="ml-auto text-text-3">
            {rows.length} industries, {rows.reduce((n, r) => n + r.companies.length, 0)} companies
          </span>
        )}
      </Toolbar>
      {wait ??
        rows.map((r) => (
          <details key={r.key} open={!!text} className="border-b border-line">
            <summary className="flex cursor-pointer items-center gap-3 px-3 py-1.5 text-[0.75rem] hover:bg-surface-2">
              <span className="min-w-0 flex-1 truncate font-semibold">{r.label}</span>
              <span className="tabular font-mono text-text-3">{r.companies.length}</span>
              <span className="w-20 text-right">
                <ChangeText pct={r.median_return_1y} decimals={1} />
              </span>
              <Score value={r.median_score} />
            </summary>
            <p className="px-3 pb-1 text-[0.6875rem] text-text-2">Driven by {r.drivers}</p>
            <Table
              head={
                <>
                  <Th left>Company</Th>
                  <Th>1 year</Th>
                  <Th>Traded a day</Th>
                  <Th>Score</Th>
                </>
              }
            >
              {r.companies.map((c) => (
                <tr key={c.symbol}>
                  <Td left>
                    <Open onClick={() => open(`${c.symbol} DES`)}>{shortName(c.name)}</Open>
                  </Td>
                  <Td>
                    <ChangeText pct={c.return_1y} />
                  </Td>
                  <Td>{cr(c.traded, india)}</Td>
                  <Td>{Math.round(c.score)}</Td>
                </tr>
              ))}
            </Table>
            {!!r.global?.length && (
              <p className="flex flex-wrap gap-x-3 px-3 py-1.5 text-[0.75rem]">
                <span className="text-text-2">Global companies active here:</span>
                {r.global.map((g) => (
                  <Open key={g.symbol} onClick={() => open(`${g.symbol} DES`)}>
                    {g.name}
                  </Open>
                ))}
              </p>
            )}
          </details>
        ))}
      {!wait && d && rows.length === 0 && (
        <Note>
          {text
            ? 'No company matches.'
            : `KUBER has no share prices for companies in ${d.country_name}. Its industries: ${d.others.map((o) => o.label).join(', ')}.`}
        </Note>
      )}
    </ViewShell>
  );
}

const INDEXES: { key: Exclude<Members, 'all'>; label: string }[] = [
  { key: 'SENSEX', label: 'Sensex' },
  { key: 'NIFTY50', label: 'NIFTY 50' },
  { key: 'NIFTY500', label: 'NIFTY 500' },
];
type MembSort = 'name' | 'return_1y' | 'traded' | 'score';

export function MembView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const open = useOpenElsewhere(panel.id);
  const [index, setIndex] = useState<Exclude<Members, 'all'>>(
    INDEXES.find((i) => i.key === panel.args.index?.toUpperCase())?.key ?? 'SENSEX',
  );
  const [sort, setSort] = useState<MembSort>('traded');
  const q = useIndustries('IND');
  const rows = useMemo(
    () =>
      (q.data?.data.ranked ?? [])
        .flatMap((r) => r.companies.map((c) => ({ ...c, industry: r.label })))
        .filter((c) => c.indices.includes(index))
        .sort((a, b) =>
          sort === 'name' ? a.name.localeCompare(b.name) : (b[sort] ?? 0) - (a[sort] ?? 0),
        ),
    [q.data, index, sort],
  );
  const wait = state(mode, q);
  const up = rows.filter((r) => r.return_1y > 0).length;
  const head = (key: MembSort, label: string) => (
    <button
      onClick={() => setSort(key)}
      aria-pressed={sort === key}
      className={`uppercase hover:text-text ${sort === key ? 'text-text' : ''}`}
    >
      {label}
      {sort === key && ' ▼'}
    </button>
  );
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data?.meta.source ?? undefined}
          asOf={q.data?.meta.as_of}
          note={q.data?.meta.note ?? undefined}
        />
      }
    >
      <Toolbar>
        <Pills items={INDEXES} value={index} onChange={setIndex} label="Index" />
        {rows.length > 0 && (
          <span className="ml-auto text-text-3">
            {rows.length} companies, {up} up over a year
          </span>
        )}
      </Toolbar>
      {wait ?? (
        <Table
          head={
            <>
              <Th left>{head('name', 'Company')}</Th>
              <Th left>Industry</Th>
              <Th>{head('return_1y', '1 year')}</Th>
              <Th>{head('traded', 'Traded a day')}</Th>
              <Th>{head('score', 'Score')}</Th>
            </>
          }
        >
          {rows.map((c) => (
            <tr key={c.symbol} className="hover:bg-surface-2">
              <Td left>
                <Open onClick={() => open(`${c.symbol} DES`)}>{shortName(c.name)}</Open>
              </Td>
              <Td left className="text-text-2">
                {c.industry}
              </Td>
              <Td>
                <ChangeText pct={c.return_1y} />
              </Td>
              <Td>{cr(c.traded, true)}</Td>
              <Td>{Math.round(c.score)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </ViewShell>
  );
}

// ── MKTS ─────────────────────────────────────────────────────────────────────

function localTime(tz: string, now: Date): string {
  try {
    return now.toLocaleTimeString('en-GB', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function MktsView({ panel }: { panel: PanelState }) {
  const mode = useDataMode((s) => s.mode);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const q = useQuery({
    queryKey: ['trading', 'markets'],
    queryFn: ({ signal }) => tradingApi.markets(signal),
    enabled: mode === 'live',
    staleTime: HOUR,
  });
  const wait = state(mode, q);
  if (wait || !q.data) return wait;
  const want = panel.args.country?.toUpperCase();
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data.meta.source ?? undefined}
          asOf={q.data.meta.as_of}
          note="Rules change; check the linked source"
        />
      }
    >
      {q.data.data.map((m) => (
        <MarketRow
          key={m.code}
          m={m}
          time={localTime(m.timezone, now)}
          open={want === m.code || want === m.iso2.toUpperCase()}
        />
      ))}
    </ViewShell>
  );
}

function MarketRow({ m, time, open }: { m: Market; time: string; open: boolean }) {
  return (
    <details open={open} className="border-b border-line">
      <summary className="grid cursor-pointer grid-cols-[1fr_auto_auto] items-center gap-3 px-3 py-1.5 text-[0.75rem] hover:bg-surface-2">
        <span className="min-w-0">
          <span className="font-semibold">{m.name}</span>
          <span className="ml-2 text-text-3">{m.benchmark}</span>
        </span>
        <span className="tabular font-mono text-text-2">{m.hours}</span>
        <span className="tabular w-20 text-right font-mono">{time}</span>
      </summary>
      <dl className="grid grid-cols-[6rem_1fr] gap-y-1 px-3 pb-2 text-[0.75rem]">
        <dt className="text-text-3">Settles</dt>
        <dd>{m.settlement}</dd>
        <dt className="text-text-3">Currency</dt>
        <dd>{m.currency}</dd>
        <dt className="text-text-3">Taxes, fees</dt>
        <dd>
          {m.taxes.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </dd>
        {m.notes.length > 0 && (
          <>
            <dt className="text-text-3">Know</dt>
            <dd>
              {m.notes.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </dd>
          </>
        )}
        <dt className="text-text-3">Sources</dt>
        <dd className="flex flex-wrap gap-x-3">
          {m.sources.map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 hover:underline"
            >
              {s.name}
            </a>
          ))}
        </dd>
      </dl>
    </details>
  );
}

// ── BTST ─────────────────────────────────────────────────────────────────────

export function BtstView() {
  const mode = useDataMode((s) => s.mode);
  const [group, setGroup] = useState<'us_stocks' | 'country_funds'>('us_stocks');
  const q = useQuery({
    queryKey: ['trading', 'backtest', group],
    queryFn: ({ signal }) => tradingApi.backtest(group, signal),
    enabled: mode === 'live',
    staleTime: HOUR,
  });
  const d = q.data?.data;
  const lines = useMemo<LineSpec[]>(
    () =>
      d
        ? [
            {
              name: 'The rules',
              color: SERIES_VARS[0]!,
              points: d.dates.map((t, i) => ({ time: t, value: d.strategy[i]! })),
            },
            {
              name: 'All equally',
              color: SERIES_VARS[1]!,
              points: d.dates.map((t, i) => ({ time: t, value: d.benchmark[i]! })),
            },
          ]
        : [],
    [d],
  );
  const wait = state(mode, q);
  const rows: [string, (s: Stats) => string][] = [
    ['Return a year', (s) => p1(s.cagr)],
    ['Swings a year', (s) => formatPercent(s.volatility, { decimals: 1, signed: false })],
    ['Return for the risk (Sharpe)', (s) => s.sharpe.toFixed(2)],
    ['Worst fall', (s) => p1(-s.max_drawdown)],
    ['Total return', (s) => p0(s.total_return)],
  ];
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data?.meta.source ?? undefined}
          asOf={q.data?.meta.as_of}
          note={q.data?.meta.note ?? undefined}
        />
      }
    >
      <Toolbar>
        <Pills
          items={[
            { key: 'us_stocks', label: 'US stocks' },
            { key: 'country_funds', label: 'Country funds' },
          ]}
          value={group}
          onChange={setGroup}
          label="Group"
        />
      </Toolbar>
      {wait ??
        (d && (
          <>
            <Note>{verdict(d.strategy_stats, d.benchmark_stats, d.excess_t)}</Note>
            <LineChart lines={lines} height={240} format={growth} />
            <Table
              head={
                <>
                  <Th left>Growth of 1, after costs</Th>
                  <Th>The rules</Th>
                  <Th>All equally</Th>
                </>
              }
            >
              {rows.map(([name, f]) => (
                <tr key={name}>
                  <Td left className="text-text-2">
                    {name}
                  </Td>
                  <Td>{f(d.strategy_stats)}</Td>
                  <Td>{f(d.benchmark_stats)}</Td>
                </tr>
              ))}
            </Table>
            <Note>
              Each month the rules bought the top fifth of {d.group_size}, using only prices known
              that day. A backtest is not a promise.
            </Note>
          </>
        ))}
    </ViewShell>
  );
}
const growth = (v: number) => `${v.toFixed(2)}×`;

// ── SCOR ─────────────────────────────────────────────────────────────────────

export function ScorView() {
  const mode = useDataMode((s) => s.mode);
  const live = mode === 'live';
  const q = useQuery({
    queryKey: ['trading', 'scorecard'],
    queryFn: ({ signal }) => tradingApi.scorecard(signal),
    enabled: live,
    staleTime: 10 * 60_000,
  });
  const models = useQuery({
    queryKey: ['trading', 'models'],
    queryFn: ({ signal }) => tradingApi.models(signal),
    enabled: live,
    staleTime: HOUR,
  });
  const wait = state(mode, q);
  if (wait || !q.data) return wait;
  const d = q.data.data;
  const graded = d.horizons.filter((h) => h.sources.rules.graded || h.sources.analysts.graded);
  const m = models.data?.data;
  const f = m?.volatility.tested.funds;
  return (
    <ViewShell
      footer={
        <ViewFooter
          source={q.data.meta.source ?? undefined}
          asOf={q.data.meta.as_of}
          note="Views are recorded when published and never edited"
        />
      }
    >
      <SectionLabel>How past views turned out</SectionLabel>
      <Note>
        {!d.calls
          ? 'No views are on record yet. The first are written when the ranking next updates.'
          : `${d.calls.toLocaleString()} views on record since ${d.since}.`}
        {!!d.calls && !graded.length && ' None is old enough to grade: that takes 22 trading days.'}
      </Note>
      {graded.map((h) => (
        <div key={h.horizon}>
          <SectionLabel>After {h.horizon} trading days</SectionLabel>
          {!h.enough && <Note>Too few separate periods so far to tell skill from luck.</Note>}
          <Grades name="Rules" g={h.sources.rules} />
          <Grades name="Analysts" g={h.sources.analysts} />
        </div>
      ))}
      {m && f && (
        <>
          <SectionLabel>How the trained models tested</SectionLabel>
          <Table
            head={
              <>
                <Th left>Forecast of price swings</Th>
                <Th>Error (lower is better)</Th>
              </>
            }
          >
            {(
              [
                ['Trained model, in use', f.har],
                ['Weighted average', f.ewma],
                ['Last quarter', f.last_quarter],
              ] as const
            ).map(([name, l]) => (
              <tr key={name}>
                <Td left>{name}</Td>
                <Td>{l.qlike.toFixed(3)}</Td>
              </tr>
            ))}
          </Table>
          <Table
            head={
              <>
                <Th left>Picking which will do best</Th>
                <Th>Return a year against its group</Th>
              </>
            }
          >
            {Object.entries(m.ranking.excess_per_year).map(([name, v]) => (
              <tr key={name}>
                <Td left>{name}</Td>
                <Td>{p1(v)}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </ViewShell>
  );
}

function Grades({ name, g }: { name: string; g: Graded }) {
  const views = Object.entries(g.views) as [View, NonNullable<Graded['views'][View]>][];
  if (!views.length) return null;
  return (
    <Table
      head={
        <>
          <Th left>{name}</Th>
          <Th>Count</Th>
          <Th>Beat its group</Th>
          <Th>Average gap</Th>
        </>
      }
    >
      {views.map(([v, r]) => (
        <tr key={v}>
          <Td left>
            <ViewText view={v} />
          </Td>
          <Td>{r.count}</Td>
          <Td>{p0(r.beat_group)}</Td>
          <Td>{p1(r.average_excess)}</Td>
        </tr>
      ))}
    </Table>
  );
}
