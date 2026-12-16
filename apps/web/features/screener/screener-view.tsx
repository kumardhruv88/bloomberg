'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { WorldMap } from '@/features/countries/world-map';
import { useCountriesAll } from '@/features/site/hooks';
import {
  Button,
  Container,
  cx,
  EmptyState,
  FilterChip,
  Flag,
  InfoTip,
  PageHeader,
  RangeSlider,
  Segmented,
  Select,
  SkeletonRows,
  SourceNote,
  Unavailable,
} from '@/features/site/ui';
import { histogram } from '@/features/site/ui/range';
import {
  getIndicator,
  INDICATOR_BY_KEY,
  INDICATOR_CATEGORIES,
  INDICATOR_SOURCES,
  INDICATORS,
  type Indicator,
} from '@/lib/indicators';
import {
  activePreset,
  applyScreen,
  decodeState,
  type Domain,
  domainFor,
  EMPTY_STATE,
  encodeState,
  fromSlider,
  funnel,
  INCOMES,
  isOpen,
  MAX_FILTERS,
  missingCount,
  PRESETS,
  presetState,
  type RangeFilter,
  REGIONS,
  type ScreenCountry,
  type ScreenState,
  sliderValue,
  sortCountries,
  toCsv,
  type View,
} from './filters';

/** Columns shown when no filter asks for others: the four questions most visitors bring. */
const DEFAULT_COLS = [
  'gdp_growth',
  'inflation',
  'gdp_per_capita_ppp',
  'unemployment',
  'imf_govt_debt',
];
const MAX_COLS = 6;
const PAGE = 50;
const BINS = 28;

const VIEWS = [
  { key: 'table', label: 'Table' },
  { key: 'map', label: 'Map' },
  { key: 'cards', label: 'Cards' },
] as const;

const regionShort = (name: string | null) =>
  REGIONS.find((r) => r.name === name)?.short ?? name ?? '';

/** "at least 5%", "up to 4%", "5% to 9%": how a filter reads in a sentence. */
export function describeFilter(f: RangeFilter, ind: Pick<Indicator, 'format'>): string {
  if (f.lo != null && f.hi != null) return `${ind.format(f.lo)} to ${ind.format(f.hi)}`;
  if (f.lo != null) return `at least ${ind.format(f.lo)}`;
  if (f.hi != null) return `up to ${ind.format(f.hi)}`;
  return 'any value';
}

// ── data ──────────────────────────────────────────────────────────────────────

function useScreenData() {
  const q = useCountriesAll();
  const countries = useMemo<ScreenCountry[]>(
    () =>
      (q.data?.data ?? []).map((c) => ({
        iso3: c.iso3,
        name: c.name,
        region: c.region,
        income_level: c.income_level,
        values: Object.fromEntries(Object.entries(c.latest).map(([k, v]) => [k, v.value])),
      })),
    [q.data],
  );
  const iso2 = useMemo(() => new Map((q.data?.data ?? []).map((c) => [c.iso3, c.iso2])), [q.data]);
  const domains = useMemo(() => {
    const out: Record<string, Domain> = {};
    for (const ind of INDICATORS) {
      const d = domainFor(countries.map((c) => c.values[ind.key]));
      if (d) out[ind.key] = d;
    }
    return out;
  }, [countries]);
  return { q, countries, iso2, domains };
}

/** Screen state mirrored into the URL (replaceState, so Back leaves the page, not the edit). */
function useUrlState() {
  const [state, setState] = useState<ScreenState>(EMPTY_STATE);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setState(decodeState(new URLSearchParams(window.location.search)));
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => {
      const qs = encodeState(state).toString();
      const url = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', url);
    }, 250);
    return () => window.clearTimeout(t);
  }, [state, ready]);
  return [state, setState, ready] as const;
}

// ── page ──────────────────────────────────────────────────────────────────────

export function ScreenerView() {
  const { q, countries, iso2, domains } = useScreenData();
  const [state, setState] = useUrlState();
  const [sheet, setSheet] = useState(false);
  const failed = q.isError || (!q.isLoading && countries.length === 0);

  const update = useCallback(
    (patch: Partial<ScreenState>) => setState((s) => ({ ...s, ...patch })),
    [setState],
  );

  const matched = useMemo(
    () => sortCountries(applyScreen(countries, state), state.sort),
    [countries, state],
  );
  const steps = useMemo(
    () => funnel(countries, state, (k) => getIndicator(k).short),
    [countries, state],
  );
  const columns = useMemo(() => {
    const keys = [
      ...state.filters.map((f) => f.key),
      ...(INDICATOR_BY_KEY[state.sort.key] ? [state.sort.key] : []),
      ...DEFAULT_COLS,
    ];
    return [...new Set(keys)].filter((k) => domains[k] || !countries.length).slice(0, MAX_COLS);
  }, [state.filters, state.sort.key, domains, countries.length]);

  const active =
    state.filters.filter((f) => !isOpen(f)).length +
    (state.regions.length ? 1 : 0) +
    (state.incomes.length ? 1 : 0);
  const preset = activePreset(state);

  return (
    <>
      <PageHeader
        eyebrow="Country screener"
        live={!failed && !q.isLoading}
        title="Find the economies that fit your plan"
        lede="Set a range on any of 50+ measures, from growth and inflation to house prices and the rule of law, and watch the world narrow down. Every number comes from the World Bank, the IMF or the BIS."
      >
        <div
          data-reveal
          style={{ '--i': 3 } as CSSProperties}
          className="mt-9 w-full max-w-[880px]"
        >
          <p className="mb-3 text-[13px] text-site-ink-muted">Start from a question</p>
          <div className="mask-fade-x -mx-2 flex gap-2 overflow-x-auto px-2 pb-1 [scrollbar-width:none] sm:flex-wrap sm:justify-center sm:overflow-visible">
            {PRESETS.map((p) => (
              <FilterChip
                key={p.id}
                selected={preset === p.id}
                onClick={() =>
                  setState((s) =>
                    preset === p.id ? { ...EMPTY_STATE, view: s.view } : presetState(p, s.view),
                  )
                }
              >
                <span title={p.blurb}>{p.label}</span>
              </FilterChip>
            ))}
          </div>
        </div>
      </PageHeader>

      <Container size="wide" className="pb-24">
        <Funnel steps={steps} matched={matched.length} loading={q.isLoading} />

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <aside
            aria-label="Filters"
            className="sticky top-[calc(var(--site-header-space)+16px)] hidden max-h-[calc(100dvh-var(--site-header-space)-32px)] overflow-y-auto rounded-card border border-site-hairline bg-white p-5 shadow-soft-md lg:block"
          >
            <FilterRail
              state={state}
              update={update}
              countries={countries}
              domains={domains}
              loading={q.isLoading}
            />
          </aside>

          <section aria-label="Results" className="min-w-0">
            <Toolbar
              state={state}
              update={update}
              matched={matched}
              columns={columns}
              active={active}
              onFilters={() => setSheet(true)}
            />
            <div className="mt-4">
              {failed ? (
                <Unavailable what="Country data" onRetry={() => void q.refetch()} />
              ) : q.isLoading ? (
                <div className="rounded-card border border-site-hairline bg-white p-6 shadow-soft-md">
                  <SkeletonRows rows={10} />
                </div>
              ) : matched.length === 0 ? (
                <EmptyState
                  title="No economy passes every filter"
                  action={
                    <Button
                      variant="white"
                      size="sm"
                      onClick={() => setState((s) => ({ ...EMPTY_STATE, view: s.view }))}
                    >
                      Clear all filters
                    </Button>
                  }
                >
                  Widen a range or remove the filter that cuts the most; the funnel above shows
                  which one that is.
                </EmptyState>
              ) : state.view === 'map' ? (
                <MapResults matched={matched} state={state} columns={columns} />
              ) : state.view === 'cards' ? (
                <CardResults matched={matched} columns={columns} iso2={iso2} />
              ) : (
                <TableResults
                  matched={matched}
                  columns={columns}
                  iso2={iso2}
                  state={state}
                  update={update}
                />
              )}
            </div>
            <SourceNote
              className="mt-5"
              source="World Bank WDI and WGI, IMF World Economic Outlook, BIS via FRED"
              href={INDICATOR_SOURCES.WDI.url}
              note="Latest value per country; years differ by country and measure. IMF values are the current-year estimate."
            />
          </section>
        </div>
      </Container>

      {sheet && (
        <FilterSheet onClose={() => setSheet(false)} count={matched.length}>
          <FilterRail
            state={state}
            update={update}
            countries={countries}
            domains={domains}
            loading={q.isLoading}
          />
        </FilterSheet>
      )}
    </>
  );
}

// ── funnel: the world narrowing, filter by filter ─────────────────────────────

function Funnel({
  steps,
  matched,
  loading,
}: {
  steps: ReturnType<typeof funnel>;
  matched: number;
  loading: boolean;
}) {
  const total = steps[0]?.count || 1;
  return (
    <div
      className="relative -mt-6 rounded-card border border-site-hairline bg-white/90 px-5 py-5 shadow-soft-md backdrop-blur sm:px-7"
      aria-label="How the filters narrow the list"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p
          className="font-serif text-[clamp(22px,2.4vw,30px)] leading-tight text-site-ink"
          aria-live="polite"
        >
          {loading ? (
            'Loading 217 economies'
          ) : (
            <>
              <span className="tabular">{matched.toLocaleString('en-US')}</span>{' '}
              {matched === 1 ? 'economy matches' : 'economies match'}
            </>
          )}
        </p>
        <p className="text-[13px] text-site-ink-faint">
          {steps.length > 1
            ? 'Each bar is what is left after that filter'
            : 'Add a filter and see how many economies it leaves'}
        </p>
      </div>
      <ol className="mt-4 flex gap-4 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {steps.map((s, i) => {
          const dropped = i > 0 ? steps[i - 1]!.count - s.count : 0;
          return (
            <li
              key={`${s.label}-${i}`}
              className="flex min-w-[92px] flex-1 flex-col gap-1.5"
              title={i > 0 ? `${s.label}: ${dropped} removed, ${s.count} left` : undefined}
            >
              <div className="h-12 overflow-hidden rounded-[10px] bg-site-tint">
                <div
                  className={cx(
                    'h-full origin-left rounded-[10px] transition-[width] duration-500 ease-out-expo',
                    i === steps.length - 1 ? 'bg-site-leaf' : 'bg-site-sage',
                  )}
                  style={{ width: `${Math.max(2, (s.count / total) * 100)}%` }}
                />
              </div>
              <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                <span className="truncate text-site-ink-muted">{s.label}</span>
                <span className="tabular shrink-0 font-semibold text-site-ink">{s.count}</span>
              </div>
              <span className="tabular text-[11.5px] text-site-ink-faint">
                {i === 0 ? 'start' : dropped ? `−${dropped}` : 'no change'}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ── filter rail ───────────────────────────────────────────────────────────────

function FilterRail({
  state,
  update,
  countries,
  domains,
  loading,
}: {
  state: ScreenState;
  update: (p: Partial<ScreenState>) => void;
  countries: ScreenCountry[];
  domains: Record<string, Domain>;
  loading: boolean;
}) {
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const setFilter = (key: string, f: RangeFilter) =>
    update({ filters: state.filters.map((x) => (x.key === key ? f : x)) });
  const remove = (key: string) => update({ filters: state.filters.filter((x) => x.key !== key) });
  const add = (key: string) => update({ filters: [...state.filters, { key, lo: null, hi: null }] });
  const anything = state.filters.length || state.regions.length || state.incomes.length || state.q;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-[22px] text-site-ink">Filters</h2>
        {anything ? (
          <button
            type="button"
            onClick={() => update({ filters: [], regions: [], incomes: [], q: '' })}
            className="rounded-md px-2 py-1 text-[13px] text-site-ink-muted underline-offset-4 hover:text-site-ink hover:underline focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
          >
            Clear all
          </button>
        ) : null}
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-[12.5px] font-medium text-site-ink-muted">Country name</span>
        <input
          type="search"
          value={state.q}
          onChange={(e) => update({ q: e.target.value.slice(0, 60) })}
          placeholder="e.g. Vietnam"
          className="min-h-[44px] rounded-[12px] bg-site-surface px-3.5 text-[14px] text-site-ink ring-1 ring-site-hairline outline-none placeholder:text-site-ink-faint focus-visible:ring-2 focus-visible:ring-site-tide"
        />
      </label>

      <fieldset>
        <legend className="mb-2 text-[12.5px] font-medium text-site-ink-muted">Region</legend>
        <div className="flex flex-wrap gap-1.5">
          {REGIONS.map((r) => (
            <FilterChip
              key={r.code}
              selected={state.regions.includes(r.name)}
              onClick={() => update({ regions: toggle(state.regions, r.name) })}
            >
              {r.short}
            </FilterChip>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-[12.5px] font-medium text-site-ink-muted">
          Income group (World Bank)
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {INCOMES.map((r) => (
            <FilterChip
              key={r.code}
              selected={state.incomes.includes(r.name)}
              onClick={() => update({ incomes: toggle(state.incomes, r.name) })}
            >
              {r.short}
            </FilterChip>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-3">
        <p className="text-[12.5px] font-medium text-site-ink-muted">Measures</p>
        {state.filters.length === 0 && (
          <p className="rounded-panel bg-site-tint/70 px-4 py-3 text-[13.5px] leading-relaxed text-site-ink-muted">
            Add a measure, then drag its range. The shaded bars show where the world&rsquo;s
            economies sit.
          </p>
        )}
        {state.filters.map((f) => (
          <RangeFilterCard
            key={f.key}
            filter={f}
            domain={domains[f.key]}
            countries={countries}
            onChange={(nf) => setFilter(f.key, nf)}
            onRemove={() => remove(f.key)}
          />
        ))}
        <AddMeasure
          taken={state.filters.map((f) => f.key)}
          domains={domains}
          disabled={loading || state.filters.length >= MAX_FILTERS}
          full={state.filters.length >= MAX_FILTERS}
          onAdd={add}
        />
      </div>
    </div>
  );
}

function RangeFilterCard({
  filter,
  domain,
  countries,
  onChange,
  onRemove,
}: {
  filter: RangeFilter;
  domain: Domain | undefined;
  countries: ScreenCountry[];
  onChange: (f: RangeFilter) => void;
  onRemove: () => void;
}) {
  const ind = getIndicator(filter.key);
  const bins = useMemo(
    () =>
      domain
        ? histogram(
            countries.map((c) => c.values[filter.key]),
            BINS,
            domain,
          )
        : [],
    [countries, filter.key, domain],
  );
  const missing = useMemo(() => missingCount(countries, filter.key), [countries, filter.key]);
  return (
    <div className="rounded-panel bg-site-surface p-4 ring-1 ring-site-hairline">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[14px] font-semibold text-site-ink">
            <span className="truncate">{ind.label}</span>
            <InfoTip label={`About ${ind.short}`}>{ind.description}</InfoTip>
          </p>
          <p className="mt-0.5 text-[12.5px] text-site-leaf">{describeFilter(filter, ind)}</p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${ind.short} filter`}
          className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-site-ink-faint transition-colors hover:bg-site-ink/[0.06] hover:text-site-ink focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
        >
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
            <path
              d="M4 4l8 8M12 4l-8 8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      {domain ? (
        <RangeSlider
          className="mt-3"
          label={ind.short}
          hideHeader
          min={domain.min}
          max={domain.max}
          step={domain.step}
          value={sliderValue(filter, domain)}
          onChange={(v) => onChange(fromSlider(filter.key, v, domain))}
          format={(v) =>
            v <= domain.min
              ? `${ind.format(v)} or less`
              : v >= domain.max
                ? `${ind.format(v)} or more`
                : ind.format(v)
          }
          bins={bins}
        />
      ) : (
        <p className="mt-3 text-[13px] text-site-ink-faint">No data loaded for this measure yet.</p>
      )}
      {missing > 0 && !isOpen(filter) && (
        <p className="mt-2 text-[12px] text-site-ink-faint">
          {missing} {missing === 1 ? 'economy has' : 'economies have'} no data for this and{' '}
          {missing === 1 ? 'is' : 'are'} left out.
        </p>
      )}
    </div>
  );
}

function AddMeasure({
  taken,
  domains,
  disabled,
  full,
  onAdd,
}: {
  taken: string[];
  domains: Record<string, Domain>;
  disabled: boolean;
  full: boolean;
  onAdd: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  const t = text.trim().toLowerCase();
  const groups = INDICATOR_CATEGORIES.map((cat) => ({
    cat,
    items: INDICATORS.filter(
      (i) =>
        i.category === cat &&
        domains[i.key] &&
        (!t ||
          i.label.toLowerCase().includes(t) ||
          i.short.toLowerCase().includes(t) ||
          cat.toLowerCase().includes(t)),
    ),
  })).filter((g) => g.items.length);

  return (
    <div>
      <Button
        variant="white"
        size="sm"
        block
        disabled={disabled}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
      >
        {full ? `Up to ${MAX_FILTERS} measures` : open ? 'Close the list' : 'Add a measure'}
      </Button>
      {open && (
        <div id={listId} className="mt-2 rounded-panel bg-white p-2 ring-1 ring-site-hairline">
          <input
            ref={input}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
            }}
            placeholder="Search measures, e.g. debt"
            aria-label="Search measures"
            className="min-h-[40px] w-full rounded-[10px] bg-site-tint/70 px-3 text-[14px] text-site-ink outline-none placeholder:text-site-ink-faint focus-visible:ring-2 focus-visible:ring-site-tide"
          />
          <div className="mt-2 max-h-[320px] overflow-y-auto">
            {groups.length === 0 && (
              <p className="px-2 py-3 text-[13px] text-site-ink-faint">
                No measure matches “{text}”.
              </p>
            )}
            {groups.map((g) => (
              <div key={g.cat} className="py-1">
                <p className="px-2 pt-1 pb-1 text-[11.5px] font-medium text-site-ink-faint">
                  {g.cat}
                </p>
                <ul>
                  {g.items.map((i) => {
                    const used = taken.includes(i.key);
                    return (
                      <li key={i.key}>
                        <button
                          type="button"
                          disabled={used}
                          onClick={() => {
                            onAdd(i.key);
                            setOpen(false);
                            setText('');
                          }}
                          className="flex w-full items-baseline justify-between gap-3 rounded-[8px] px-2 py-1.5 text-left text-[13.5px] text-site-ink hover:bg-site-tint focus-visible:bg-site-tint focus-visible:outline-none disabled:cursor-default disabled:text-site-ink-faint disabled:hover:bg-transparent"
                        >
                          <span>{i.label}</span>
                          <span className="tabular shrink-0 text-[11.5px] text-site-ink-faint">
                            {used ? 'added' : domains[i.key]!.count}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function FilterSheet({
  children,
  onClose,
  count,
}: {
  children: React.ReactNode;
  onClose: () => void;
  count: number;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] lg:hidden">
      <button
        type="button"
        aria-label="Close filters"
        className="absolute inset-0 bg-site-ink/30 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
        tabIndex={-1}
        className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-white shadow-soft-lg outline-none"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-site-hairline-strong" aria-hidden />
        <div className="flex-1 overflow-y-auto px-5 pt-3 pb-4">{children}</div>
        <div className="border-t border-site-hairline p-4">
          <Button variant="ink" block onClick={onClose}>
            Show {count} {count === 1 ? 'economy' : 'economies'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── toolbar ───────────────────────────────────────────────────────────────────

function Toolbar({
  state,
  update,
  matched,
  columns,
  active,
  onFilters,
}: {
  state: ScreenState;
  update: (p: Partial<ScreenState>) => void;
  matched: ScreenCountry[];
  columns: string[];
  active: number;
  onFilters: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const sortOptions = [
    { value: 'name', label: 'Name' },
    ...[...new Set([...columns, 'gdp', 'population'])]
      .filter((k) => INDICATOR_BY_KEY[k])
      .map((k) => ({ value: k, label: getIndicator(k).label })),
  ];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  const download = () => {
    const csv = toCsv(
      matched,
      columns.map((k) => {
        const i = getIndicator(k);
        return { key: k, label: `${i.label} [${i.unit}]` };
      }),
    );
    const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kuber-countries-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Button variant="ink" size="sm" className="lg:hidden" onClick={onFilters}>
        Filters{active ? ` (${active})` : ''}
      </Button>
      <Segmented<View>
        label="View"
        size="sm"
        options={VIEWS}
        value={state.view}
        onChange={(view) => update({ view })}
      />
      <div className="flex items-end gap-1.5">
        <Select
          label="Sort by"
          hideLabel
          value={state.sort.key}
          onChange={(e) =>
            update({
              sort: { key: e.target.value, dir: e.target.value === 'name' ? 'asc' : 'desc' },
            })
          }
          options={sortOptions}
          className="w-[min(240px,52vw)]"
        />
        <button
          type="button"
          onClick={() =>
            update({ sort: { ...state.sort, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' } })
          }
          aria-label={
            state.sort.dir === 'asc'
              ? 'Sorted low to high; switch to high to low'
              : 'Sorted high to low; switch to low to high'
          }
          className="grid size-11 place-items-center rounded-[12px] bg-site-surface text-site-ink ring-1 ring-site-hairline hover:ring-site-hairline-strong focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
        >
          <svg
            viewBox="0 0 16 16"
            className={cx('size-4 transition-transform', state.sort.dir === 'asc' && 'rotate-180')}
            aria-hidden
          >
            <path
              d="M8 3v10M4 9l4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div className="ml-auto flex gap-2">
        <Button variant="white" size="sm" onClick={() => void copy()} aria-live="polite">
          {copied ? 'Link copied' : 'Copy link'}
        </Button>
        <Button variant="white" size="sm" onClick={download} disabled={!matched.length}>
          Download CSV
        </Button>
      </div>
    </div>
  );
}

// ── results ───────────────────────────────────────────────────────────────────

function TableResults({
  matched,
  columns,
  iso2,
  state,
  update,
}: {
  matched: ScreenCountry[];
  columns: string[];
  iso2: Map<string, string>;
  state: ScreenState;
  update: (p: Partial<ScreenState>) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const filtered = new Set(state.filters.map((f) => f.key));
  const rows = matched.slice(0, limit);
  const sortBy = (key: string) =>
    update({
      sort:
        state.sort.key === key
          ? { key, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: key === 'name' ? 'asc' : 'desc' },
    });
  const aria = (key: string) =>
    state.sort.key === key ? (state.sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <div className="overflow-hidden rounded-card border border-site-hairline bg-white shadow-soft-md">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-[14px]">
          <caption className="sr-only">
            {matched.length} economies matching the filters, sorted by{' '}
            {state.sort.key === 'name' ? 'name' : getIndicator(state.sort.key).label}
          </caption>
          <thead>
            <tr className="border-b border-site-hairline text-left">
              <th
                scope="col"
                aria-sort={aria('name')}
                className="sticky left-0 z-[1] bg-white py-3 pr-3 pl-5"
              >
                <SortButton
                  active={state.sort.key === 'name'}
                  dir={state.sort.dir}
                  onClick={() => sortBy('name')}
                >
                  Country
                </SortButton>
              </th>
              {columns.map((k) => {
                const ind = getIndicator(k);
                return (
                  <th
                    key={k}
                    scope="col"
                    aria-sort={aria(k)}
                    className={cx(
                      'px-3 py-3 text-right align-bottom',
                      filtered.has(k) && 'bg-site-tint/60',
                    )}
                  >
                    <SortButton
                      align="right"
                      active={state.sort.key === k}
                      dir={state.sort.dir}
                      onClick={() => sortBy(k)}
                      title={ind.label}
                    >
                      {ind.short}
                    </SortButton>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr
                key={c.iso3}
                className="group border-b border-site-hairline/70 last:border-0 hover:bg-site-tint/50"
              >
                <th
                  scope="row"
                  className="sticky left-0 z-[1] bg-white py-2.5 pr-3 pl-5 text-left font-normal group-hover:bg-[#f4f7f5]"
                >
                  <Link
                    href={`/countries/${c.iso3}`}
                    className="flex items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
                  >
                    <Flag iso2={iso2.get(c.iso3)} name={c.name} size={24} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-site-ink group-hover:underline group-hover:underline-offset-4">
                        {c.name}
                      </span>
                      <span className="block truncate text-[12px] text-site-ink-faint">
                        {regionShort(c.region)}
                      </span>
                    </span>
                  </Link>
                </th>
                {columns.map((k) => {
                  const v = c.values[k];
                  return (
                    <td
                      key={k}
                      className={cx(
                        'tabular px-3 py-2.5 text-right whitespace-nowrap',
                        filtered.has(k)
                          ? 'bg-site-tint/40 font-semibold text-site-ink'
                          : 'text-site-ink-muted',
                      )}
                    >
                      {v == null ? (
                        <span className="text-site-ink-faint">—</span>
                      ) : (
                        getIndicator(k).format(v)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {matched.length > limit && (
        <div className="border-t border-site-hairline p-4 text-center">
          <Button variant="white" size="sm" onClick={() => setLimit(matched.length)}>
            Show all {matched.length}
          </Button>
        </div>
      )}
    </div>
  );
}

function SortButton({
  children,
  active,
  dir,
  onClick,
  align = 'left',
  title,
}: {
  children: React.ReactNode;
  active: boolean;
  dir: 'asc' | 'desc';
  onClick: () => void;
  align?: 'left' | 'right';
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cx(
        'inline-flex items-center gap-1 rounded-md text-[12.5px] font-medium focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none',
        align === 'right' && 'flex-row-reverse',
        active ? 'text-site-ink' : 'text-site-ink-muted hover:text-site-ink',
      )}
    >
      <span>{children}</span>
      <span aria-hidden className={cx('text-[10px]', !active && 'opacity-0')}>
        {dir === 'asc' ? '▲' : '▼'}
      </span>
    </button>
  );
}

function MapResults({
  matched,
  state,
  columns,
}: {
  matched: ScreenCountry[];
  state: ScreenState;
  columns: string[];
}) {
  const router = useRouter();
  const options = columns.map((k) => ({ value: k, label: getIndicator(k).label }));
  const initial = INDICATOR_BY_KEY[state.sort.key] ? state.sort.key : (columns[0] ?? 'gdp_growth');
  const [key, setKey] = useState(initial);
  const shown = columns.includes(key) ? key : initial;
  const ind = getIndicator(shown);
  const values = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of matched) {
      const v = c.values[shown];
      if (v != null) out[c.iso3] = v;
    }
    return out;
  }, [matched, shown]);
  return (
    <div className="rounded-card border border-site-hairline bg-white p-4 shadow-soft-md sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-[52ch] text-[14px] leading-relaxed text-site-ink-muted">
          Only the {matched.length} matching economies are coloured. Click one to open its profile.
        </p>
        <Select
          label="Colour by"
          value={shown}
          onChange={(e) => setKey(e.target.value)}
          options={options}
          className="w-[min(260px,100%)]"
        />
      </div>
      <WorldMap
        className="mt-4"
        values={values}
        format={(v) => ind.format(v)}
        better={ind.better}
        onSelect={(iso3) => {
          if (values[iso3] != null || matched.some((c) => c.iso3 === iso3))
            router.push(`/countries/${iso3}`);
        }}
        height={460}
      />
    </div>
  );
}

function CardResults({
  matched,
  columns,
  iso2,
}: {
  matched: ScreenCountry[];
  columns: string[];
  iso2: Map<string, string>;
}) {
  const [limit, setLimit] = useState(24);
  const stats = columns.slice(0, 3);
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {matched.slice(0, limit).map((c) => (
          <li key={c.iso3}>
            <Link
              href={`/countries/${c.iso3}`}
              className="group flex h-full flex-col rounded-card border border-site-hairline bg-white p-5 shadow-soft-sm transition-[box-shadow,translate] duration-300 ease-out-expo hover:-translate-y-0.5 hover:shadow-soft-md focus-visible:ring-2 focus-visible:ring-site-tide focus-visible:outline-none"
            >
              <span className="flex items-center gap-3">
                <Flag iso2={iso2.get(c.iso3)} name={c.name} size={32} />
                <span className="min-w-0">
                  <span className="block truncate font-serif text-[21px] leading-tight text-site-ink">
                    {c.name}
                  </span>
                  <span className="block truncate text-[12.5px] text-site-ink-faint">
                    {regionShort(c.region)}
                    {c.income_level ? `, ${c.income_level.toLowerCase()}` : ''}
                  </span>
                </span>
              </span>
              <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-site-hairline pt-4">
                {stats.map((k) => {
                  const i = getIndicator(k);
                  const v = c.values[k];
                  return (
                    <div key={k} className="min-w-0">
                      <dt className="truncate text-[12px] text-site-ink-faint" title={i.label}>
                        {i.short}
                      </dt>
                      <dd className="tabular mt-0.5 truncate text-[15px] font-semibold text-site-ink">
                        {v == null ? '—' : i.format(v)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Link>
          </li>
        ))}
      </ul>
      {matched.length > limit && (
        <div className="mt-6 text-center">
          <Button variant="white" size="sm" onClick={() => setLimit(matched.length)}>
            Show all {matched.length}
          </Button>
        </div>
      )}
    </>
  );
}
