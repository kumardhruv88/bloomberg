'use client';

import { type UseQueryResult, useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { type CSSProperties, useEffect, useId, useMemo, useState } from 'react';
import { ordinal, REGION_SHORT } from '@/features/countries/catalog';
import { SERIES_COLORS, SiteLineChart, yearTime } from '@/features/countries/chart';
import { histories, useCountryRecords } from '@/features/countries/data';
import { band, type CountryRecord } from '@/features/countries/score';
import {
  Button,
  Container,
  cx,
  EmptyState,
  FilterChip,
  Flag,
  PageHeader,
  Segmented,
  Select,
  Skeleton,
  SkeletonRows,
  SourceNote,
  Unavailable,
} from '@/features/site/ui';
import { api, type ApiCountry, type ApiCountryDetail, type Envelope } from '@/lib/api/client';
import { formatByUnit, getIndicator, INDICATOR_CATEGORIES } from '@/lib/indicators';
import {
  addCode,
  compareCsv,
  compareRows,
  type CompareRow,
  DEFAULT_CODES,
  directionWords,
  GROUPS,
  leads,
  makeCompareScorer,
  MAX_COUNTRIES,
  parseCodes,
  rankingSummaries,
} from './compare';

const HOUR = 60 * 60_000;

/** A country chosen for the comparison, with its colour in the chart. */
interface Pick {
  code: string;
  country: ApiCountry;
  record: CountryRecord;
  color: string;
}

export function CompareView() {
  const q = useCountryRecords();
  const known = useMemo(() => new Set(q.countries.map((c) => c.iso3)), [q.countries]);
  const recordBy = useMemo(() => new Map(q.records.map((r) => [r.iso3, r])), [q.records]);

  // null until the link has been read, so the defaults never overwrite a shared comparison.
  const [codes, setCodes] = useState<string[] | null>(null);
  useEffect(() => {
    if (codes !== null || known.size === 0) return;
    const fromUrl = parseCodes(new URLSearchParams(window.location.search).get('c'), known);
    setCodes(fromUrl.length ? fromUrl : DEFAULT_CODES.filter((c) => known.has(c)));
  }, [codes, known]);
  useEffect(() => {
    if (codes === null) return;
    const url = new URL(window.location.href);
    if (codes.length) url.searchParams.set('c', codes.join(','));
    else url.searchParams.delete('c');
    window.history.replaceState(window.history.state, '', url);
  }, [codes]);

  const picks: Pick[] = useMemo(
    () =>
      (codes ?? []).flatMap((code, i) => {
        const country = q.byIso3.get(code);
        const record = recordBy.get(code);
        return country && record
          ? [{ code, country, record, color: SERIES_COLORS[i % SERIES_COLORS.length]! }]
          : [];
      }),
    [codes, q.byIso3, recordBy],
  );

  const scorer = useMemo(() => makeCompareScorer(q.records), [q.records]);
  const rows = useMemo(
    () =>
      compareRows(
        picks.map((p) => p.record),
        scorer,
      ),
    [picks, scorer],
  );
  const failed = q.isError || (!q.isLoading && q.countries.length === 0);
  const loading = q.isLoading || (codes === null && !failed);
  const names = picks.map((p) => p.country.name);

  return (
    <>
      <PageHeader
        eyebrow="Compare"
        title="Countries side by side"
        lede="Put up to four economies next to each other on every number KUBER holds: growth, prices, debt, jobs, governance, housing and the IMF outlook. The best of the group is marked on every row."
      />
      <Container size="nav" className="pb-24">
        {failed ? (
          <Unavailable className="mt-10" what="Country data" onRetry={() => void q.refetch()} />
        ) : loading ? (
          <div className="mt-10 space-y-6">
            <Skeleton className="h-28 w-full" style={{ borderRadius: 28 }} />
            <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
              <SkeletonRows rows={8} />
            </div>
          </div>
        ) : (
          <>
            <Picker
              picks={picks}
              countries={q.countries}
              onAdd={(c) => setCodes((cur) => addCode(cur ?? [], c))}
              onRemove={(c) => setCodes((cur) => (cur ?? []).filter((x) => x !== c))}
              onSet={(list) => setCodes(parseCodes(list.join(','), known))}
            />
            {picks.length === 0 ? (
              <EmptyState
                className="mt-8"
                title="Pick two to four countries"
                action={
                  <Button
                    variant="ink"
                    onClick={() => setCodes(DEFAULT_CODES.filter((c) => known.has(c)))}
                  >
                    Start with India, China and the US
                  </Button>
                }
              >
                Add countries above, or start from one of the groups.
              </EmptyState>
            ) : (
              <>
                {picks.length === 1 && (
                  <p className="mt-6 rounded-[16px] border border-site-hairline bg-white px-5 py-4 text-[14.5px] text-site-ink-muted">
                    Add at least one more country to see who is ahead on each row.
                  </p>
                )}
                <Overview picks={picks} />
                <RankingsSection picks={picks} records={q.records} />
                {picks.length > 1 && <LeadsSection picks={picks} rows={rows} />}
                <TableSection picks={picks} rows={rows} />
                <HistorySection picks={picks} />
              </>
            )}
            <SourceNote
              className="mt-10"
              source={q.meta?.source ?? 'World Bank, IMF and BIS data'}
              href="/methodology"
              note={`Latest reading of every indicator${names.length ? ` for ${names.join(', ')}` : ''}. The bars show how each number compares with every country that reports it. Rankings use each page’s balanced weights`}
              advice
            />
          </>
        )}
      </Container>
    </>
  );
}

// ── picker ────────────────────────────────────────────────────────────────────

function Picker({
  picks,
  countries,
  onAdd,
  onRemove,
  onSet,
}: {
  picks: Pick[];
  countries: ApiCountry[];
  onAdd: (code: string) => void;
  onRemove: (code: string) => void;
  onSet: (codes: string[]) => void;
}) {
  const full = picks.length >= MAX_COUNTRIES;
  const chosen = new Set(picks.map((p) => p.code));
  const options = useMemo(() => {
    const taken = new Set(picks.map((p) => p.code));
    const byRegion = new Map<string, { value: string; label: string }[]>();
    for (const c of countries) {
      if (taken.has(c.iso3)) continue;
      const region = c.region ? (REGION_SHORT[c.region] ?? c.region) : 'Other';
      const list = byRegion.get(region) ?? [];
      list.push({ value: c.iso3, label: c.name });
      byRegion.set(region, list);
    }
    return [...byRegion.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([group, opts]) => ({
        group,
        options: opts.sort((a, b) => a.label.localeCompare(b.label)),
      }));
  }, [countries, picks]);
  const activeGroup = GROUPS.find(
    (g) => g.codes.length === picks.length && g.codes.every((c) => chosen.has(c)),
  );

  return (
    <section
      aria-label="Countries to compare"
      className="relative z-10 -mt-6 rounded-card border border-site-hairline bg-white/95 p-5 shadow-soft-lg backdrop-blur sm:p-6"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <ul className="flex flex-wrap gap-2.5" aria-label="Chosen countries">
          {picks.map((p) => (
            <li
              key={p.code}
              className="flex items-center gap-2.5 rounded-full border border-site-hairline bg-site-surface py-1.5 pr-1.5 pl-2.5"
            >
              <span
                aria-hidden
                className="h-6 w-1.5 rounded-full"
                style={{ background: p.color }}
              />
              <Flag iso2={p.country.iso2} name={p.country.name} size={22} />
              <span className="text-[14.5px] font-medium text-site-ink">{p.country.name}</span>
              <button
                type="button"
                onClick={() => onRemove(p.code)}
                aria-label={`Remove ${p.country.name}`}
                className="grid size-8 place-items-center rounded-full text-site-ink-faint transition-colors hover:bg-site-ink/[0.06] hover:text-site-ink focus-visible:outline-2 focus-visible:outline-site-tide"
              >
                <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                  <path
                    d="M3 3l6 6M9 3l-6 6"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </li>
          ))}
          {picks.length === 0 && (
            <li className="py-2 text-[14px] text-site-ink-faint">No countries chosen yet.</li>
          )}
        </ul>
        <Select
          label={full ? 'Four is the most you can compare' : 'Add a country'}
          className="w-full lg:w-72"
          value=""
          disabled={full}
          onChange={(e) => {
            if (e.target.value) onAdd(e.target.value);
          }}
          options={[
            { group: 'Add a country', options: [{ value: '', label: 'Choose a country' }] },
            ...options,
          ]}
        />
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-site-hairline pt-4">
        <span className="mr-1 text-[13px] text-site-ink-faint">Or start from</span>
        {GROUPS.map((g) => (
          <FilterChip
            key={g.key}
            selected={activeGroup?.key === g.key}
            onClick={() => onSet([...g.codes])}
          >
            {g.label}
          </FilterChip>
        ))}
        {picks.length > 0 && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onSet([])}>
            Clear all
          </Button>
        )}
      </div>
    </section>
  );
}

// ── overview cards ────────────────────────────────────────────────────────────

const OVERVIEW = ['gdp', 'gdp_per_capita_ppp', 'population'] as const;

function Overview({ picks }: { picks: Pick[] }) {
  return (
    <ul
      className={cx(
        'mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2',
        picks.length >= 3 && 'lg:grid-cols-3',
        picks.length === 4 && 'xl:grid-cols-4',
      )}
    >
      {picks.map((p, i) => (
        <li
          key={p.code}
          data-reveal
          style={{ '--i': i } as CSSProperties}
          className="relative overflow-hidden rounded-tile border border-site-hairline bg-white p-5 shadow-soft-md"
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1"
            style={{ background: p.color }}
          />
          <div className="flex items-center gap-3">
            <Flag iso2={p.country.iso2} name={p.country.name} size={40} />
            <div className="min-w-0">
              <h2 className="truncate font-serif text-[22px] leading-tight text-site-ink">
                {p.country.name}
              </h2>
              <p className="truncate text-[12.5px] text-site-ink-faint">
                {[
                  p.country.region ? (REGION_SHORT[p.country.region] ?? p.country.region) : null,
                  p.country.income_level,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            {OVERVIEW.map((k) => {
              const ind = getIndicator(k);
              return (
                <div key={k} className="min-w-0">
                  <dt className="truncate text-[11.5px] text-site-ink-faint">{ind.short}</dt>
                  <dd className="tabular truncate text-[15px] font-semibold text-site-ink">
                    {ind.format(p.record.values[k])}
                  </dd>
                </div>
              );
            })}
          </dl>
          <Link
            href={`/countries/${p.code}`}
            className="link-slide mt-4 inline-block text-[13.5px] font-medium text-site-tide"
          >
            Full profile
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ── the five rankings ─────────────────────────────────────────────────────────

function scoreColor(s: number): string {
  if (s >= 60) return 'var(--site-leaf)';
  if (s >= 45) return '#c9a227';
  return 'var(--site-coral)';
}

function SectionTitle({ id, title, lede }: { id: string; title: string; lede: string }) {
  return (
    <div className="mb-5">
      <h2 id={id} className="font-serif text-[clamp(26px,3vw,36px)] leading-tight text-site-ink">
        {title}
      </h2>
      <p className="mt-2 max-w-[64ch] text-[15px] leading-relaxed text-site-ink-muted">{lede}</p>
    </div>
  );
}

/** Header cells naming each country, reused by both tables. */
function CountryHeads({ picks }: { picks: Pick[] }) {
  return (
    <>
      {picks.map((p) => (
        <th
          key={p.code}
          scope="col"
          className="border-b border-site-hairline px-4 py-3 text-right align-bottom font-normal"
        >
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className="h-4 w-1 rounded-full" style={{ background: p.color }} />
            <Flag iso2={p.country.iso2} name={p.country.name} size={20} />
            <span className="text-[13.5px] font-medium whitespace-nowrap text-site-ink">
              {p.country.name}
            </span>
          </span>
        </th>
      ))}
    </>
  );
}

function RankingsSection({ picks, records }: { picks: Pick[]; records: CountryRecord[] }) {
  const id = useId();
  const codes = picks.map((p) => p.code).join(',');
  const summaries = useMemo(() => rankingSummaries(records, codes.split(',')), [records, codes]);
  return (
    <section aria-labelledby={id} className="mt-14">
      <SectionTitle
        id={id}
        title="How they rank"
        lede="Each country’s score and world rank in KUBER’s five rankings, at balanced weights. Open a ranking to set your own weights."
      />
      <div className="overflow-x-auto rounded-card border border-site-hairline bg-white shadow-soft-md">
        <table className="w-full min-w-[560px] border-separate border-spacing-0">
          <caption className="sr-only">Scores out of 100 and world ranks in each ranking</caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 border-b border-site-hairline bg-white px-4 py-3 text-left text-[12.5px] font-medium text-site-ink-faint"
              >
                Ranking
              </th>
              <CountryHeads picks={picks} />
            </tr>
          </thead>
          <tbody>
            {summaries.map((s) => (
              <tr key={s.key} className="group">
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-site-hairline/70 bg-white px-4 py-3.5 text-left font-normal group-last:border-0"
                >
                  <Link
                    href={s.href}
                    className="link-slide text-[14.5px] font-medium text-site-ink"
                  >
                    {s.label}
                  </Link>
                  <span className="block text-[11.5px] text-site-ink-faint">
                    {s.of} countries ranked
                  </span>
                </th>
                {s.entries.map((e, i) => {
                  const best = s.best.includes(i);
                  return (
                    <td
                      key={picks[i]!.code}
                      className={cx(
                        'border-b border-site-hairline/70 px-4 py-3.5 text-right align-top group-last:border-0',
                        best && 'bg-site-leaf-soft/45',
                      )}
                    >
                      {e ? (
                        <>
                          <span className="inline-flex items-baseline gap-1.5">
                            <span
                              className="tabular text-[20px] leading-none font-semibold"
                              style={{ color: scoreColor(e.score) }}
                            >
                              {Math.round(e.score)}
                            </span>
                            <span className="text-[12px] text-site-ink-faint">/ 100</span>
                          </span>
                          {best && <span className="sr-only"> (highest of these)</span>}
                          <span className="mt-1 block text-[12px] text-site-ink-muted">
                            {ordinal(e.rank)} of {s.of}
                          </span>
                          <span className="block text-[11.5px] text-site-ink-faint">
                            {band(e.score)}
                            {e.limited ? ', limited data' : ''}
                          </span>
                        </>
                      ) : (
                        <span className="text-[12.5px] text-site-ink-faint">
                          {s.key === 'buyProperty' ? 'No house-price index' : 'Too little data'}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── where each one is ahead ───────────────────────────────────────────────────

function LeadsSection({ picks, rows }: { picks: Pick[]; rows: CompareRow[] }) {
  const id = useId();
  const list = useMemo(() => leads(rows, picks.length, 4), [rows, picks.length]);
  return (
    <section aria-labelledby={id} className="mt-14">
      <SectionTitle
        id={id}
        title="Where each one is ahead"
        lede="The numbers on which a country is furthest ahead of the others here, measured against every country in the world so that different units can be compared."
      />
      <ul
        className={cx(
          'grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2',
          picks.length >= 3 && 'lg:grid-cols-3',
          picks.length === 4 && 'xl:grid-cols-4',
        )}
      >
        {picks.map((p, i) => (
          <li key={p.code} className="rounded-tile border border-site-hairline bg-white p-5">
            <p className="flex items-center gap-2 text-[15px] font-medium text-site-ink">
              <span aria-hidden className="h-4 w-1 rounded-full" style={{ background: p.color }} />
              {p.country.name}
            </p>
            {list[i]!.length ? (
              <ul className="mt-3 space-y-2.5">
                {list[i]!.map((l) => {
                  const ind = getIndicator(l.key);
                  return (
                    <li key={l.key} className="text-[13.5px] leading-snug">
                      <span className="text-site-ink">{ind.label}</span>
                      <span className="tabular block text-site-ink-muted">
                        {ind.format(l.value)}, ahead by {Math.round(l.margin)} percentile points
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-[13.5px] text-site-ink-faint">
                No clear lead over the others on any number.
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── every number, side by side ────────────────────────────────────────────────

function TableSection({ picks, rows }: { picks: Pick[]; rows: CompareRow[] }) {
  const id = useId();
  const [cat, setCat] = useState<string>('all');
  const [complete, setComplete] = useState(false);
  const cats = INDICATOR_CATEGORIES.filter((c) => rows.some((r) => r.indicator.category === c));
  const shown = rows.filter(
    (r) =>
      (cat === 'all' || r.indicator.category === cat) &&
      (!complete || r.cells.every((c) => c.value != null)),
  );
  const groups = (cat === 'all' ? cats : cats.filter((c) => c === cat))
    .map((c) => ({ cat: c, rows: shown.filter((r) => r.indicator.category === c) }))
    .filter((g) => g.rows.length);

  const download = () => {
    const csv = compareCsv(
      picks.map((p) => ({ iso3: p.code, name: p.country.name })),
      rows,
    );
    const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kuber-compare-${picks.map((p) => p.code).join('-')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section aria-labelledby={id} className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionTitle
          id={id}
          title="Every number, side by side"
          lede="The latest reading of each indicator. Green marks the best of these countries; the bar under a number shows how it compares with every country that reports it."
        />
        <Button variant="white" size="sm" className="mb-5" onClick={download}>
          Download as CSV
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">
          <Segmented
            label="Category"
            size="sm"
            value={cat}
            onChange={setCat}
            options={[
              { key: 'all', label: 'All' },
              ...cats.map((c) => ({ key: c as string, label: c })),
            ]}
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-site-ink">
          <input
            type="checkbox"
            checked={complete}
            onChange={(e) => setComplete(e.target.checked)}
            className="size-4 accent-[var(--site-leaf)]"
          />
          Only rows every country reports
        </label>
      </div>
      {groups.length === 0 ? (
        <p className="rounded-card border border-site-hairline bg-white px-6 py-12 text-center text-[15px] text-site-ink-muted">
          No indicator in this category is reported by every country here.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-site-hairline bg-white shadow-soft-md">
          <table className="w-full min-w-[640px] border-separate border-spacing-0">
            <caption className="sr-only">
              Latest value of each indicator for {picks.map((p) => p.country.name).join(', ')}
            </caption>
            <thead>
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 w-[34%] border-b border-site-hairline bg-white px-4 py-3 text-left text-[12.5px] font-medium text-site-ink-faint"
                >
                  Indicator
                </th>
                <CountryHeads picks={picks} />
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.cat}>
                {cat === 'all' && (
                  <tr>
                    <th
                      scope="rowgroup"
                      colSpan={picks.length + 1}
                      className="border-b border-site-hairline bg-site-tint/60 px-4 py-2 text-left text-[12.5px] font-semibold text-site-ink-muted"
                    >
                      {g.cat}
                    </th>
                  </tr>
                )}
                {g.rows.map((r) => (
                  <ValueRow key={r.indicator.key} row={r} picks={picks} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </section>
  );
}

function ValueRow({ row, picks }: { row: CompareRow; picks: Pick[] }) {
  const ind = row.indicator;
  const hint = directionWords(row.direction);
  return (
    <tr className="group">
      <th
        scope="row"
        className="sticky left-0 z-10 border-b border-site-hairline/70 bg-white px-4 py-3 text-left align-top font-normal"
      >
        <span className="block text-[14px] text-site-ink">{ind.label}</span>
        <span className="block text-[11.5px] text-site-ink-faint">
          {[row.commonYear, hint].filter(Boolean).join('. ')}
        </span>
      </th>
      {row.cells.map((c, i) => (
        <td
          key={picks[i]!.code}
          className={cx(
            'border-b border-site-hairline/70 px-4 py-3 text-right align-top',
            c.best && 'bg-site-leaf-soft/45',
          )}
        >
          <span
            className={cx(
              'tabular text-[14.5px]',
              c.value == null
                ? 'text-site-ink-faint'
                : c.best
                  ? 'font-semibold text-site-leaf'
                  : 'text-site-ink',
            )}
          >
            {ind.format(c.value)}
          </span>
          {c.best && <span className="sr-only"> (best of these)</span>}
          {row.commonYear == null && c.year != null && (
            <span className="block text-[11px] text-site-ink-faint">{c.year}</span>
          )}
          {c.score != null && (
            <span className="mt-1.5 ml-auto block h-1 w-16 overflow-hidden rounded-full bg-site-tint">
              <span
                className="block h-full rounded-full bg-site-leaf/70"
                style={{ width: `${Math.max(3, c.score)}%` }}
              />
              <span className="sr-only">Better than {Math.round(c.score)}% of countries</span>
            </span>
          )}
        </td>
      ))}
    </tr>
  );
}

// ── history, overlaid ─────────────────────────────────────────────────────────

type DetailResult = UseQueryResult<Envelope<ApiCountryDetail>>;

/** Stable, so react-query can keep the combined result between renders. */
function combineDetails(results: DetailResult[]) {
  return {
    details: results.map((r) => r.data?.data),
    loading: results.some((r) => r.isPending),
    failed: results.map((r) => r.isError),
  };
}

const RANGES = [
  { key: '10', label: '10 years' },
  { key: '20', label: '20 years' },
  { key: 'all', label: 'All' },
] as const;
type Range = (typeof RANGES)[number]['key'];

function HistorySection({ picks }: { picks: Pick[] }) {
  const id = useId();
  const { details, loading, failed } = useQueries({
    queries: picks.map((p) => ({
      queryKey: ['countries', 'detail', p.code],
      queryFn: ({ signal }: { signal: AbortSignal }) => api.country(p.code, signal),
      staleTime: HOUR,
      retry: 1,
    })),
    combine: combineDetails,
  });
  const hist = useMemo(() => details.map((d) => (d ? histories(d) : undefined)), [details]);

  const options = useMemo(() => {
    const keys = new Set<string>();
    hist.forEach((h) =>
      Object.entries(h ?? {}).forEach(([k, s]) => s.values.length > 1 && keys.add(k)),
    );
    return INDICATOR_CATEGORIES.map((c) => ({
      group: c,
      options: [...keys]
        .map((k) => getIndicator(k))
        .filter((ind) => ind.category === c)
        .map((ind) => ({ value: ind.key, label: ind.label })),
    })).filter((g) => g.options.length);
  }, [hist]);

  const [key, setKey] = useState('gdp_growth');
  const [range, setRange] = useState<Range>('20');
  const available = options.some((g) => g.options.some((o) => o.value === key));
  const active = available ? key : (options[0]?.options[0]?.value ?? key);
  const ind = getIndicator(active);

  const lines = useMemo(() => {
    const last = Math.max(
      ...hist.flatMap((h) => (h?.[active]?.years.length ? [h[active]!.years.at(-1)!] : [])),
    );
    const from = range === 'all' || !Number.isFinite(last) ? -Infinity : last - Number(range);
    return picks.flatMap((p, i) => {
      const h = hist[i]?.[active];
      if (!h) return [];
      const points = h.years
        .map((y, j) => ({ y, v: h.values[j]! }))
        .filter((x) => x.y > from)
        .map((x) => ({ time: yearTime(x.y), value: x.v }));
      return points.length ? [{ name: p.country.name, color: p.color, points }] : [];
    });
  }, [hist, picks, active, range]);
  const fmt = useMemo(() => (v: number) => formatByUnit(v, ind.unit), [ind.unit]);
  const missing = picks.filter((_, i) => failed[i]).map((p) => p.country.name);

  return (
    <section aria-labelledby={id} className="mt-14">
      <SectionTitle
        id={id}
        title="History, overlaid"
        lede="Pick any indicator to see how these countries got here, year by year."
      />
      <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-md sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Select
            label="Indicator"
            className="w-full sm:w-80"
            value={active}
            onChange={(e) => setKey(e.target.value)}
            disabled={!options.length}
            options={
              options.length
                ? options
                : [{ value: active, label: loading ? 'Loading indicators' : ind.label }]
            }
          />
          <Segmented
            label="Years shown"
            size="sm"
            value={range}
            onChange={setRange}
            options={RANGES}
          />
        </div>
        <p className="mt-3 text-[13px] text-site-ink-faint">{ind.description}</p>
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2" aria-label="Legend">
          {lines.map((l) => (
            <li key={l.name} className="flex items-center gap-2 text-[13px] text-site-ink">
              <span aria-hidden className="h-1 w-5 rounded-full" style={{ background: l.color }} />
              {l.name}
            </li>
          ))}
        </ul>
        <div className="mt-4">
          {loading ? (
            <Skeleton className="h-[320px] w-full" style={{ borderRadius: 18 }} />
          ) : lines.some((l) => l.points.length > 1) ? (
            <SiteLineChart lines={lines} format={fmt} height={320} />
          ) : (
            <p className="grid h-[200px] place-items-center text-[14px] text-site-ink-faint">
              Not enough yearly readings to chart {ind.label.toLowerCase()} for these countries.
            </p>
          )}
        </div>
        {missing.length > 0 && (
          <p className="mt-3 text-[13px] text-site-coral">
            History for {missing.join(', ')} did not load. The other lines are unaffected.
          </p>
        )}
      </div>
    </section>
  );
}
