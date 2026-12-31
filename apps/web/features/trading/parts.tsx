'use client';

import { cx } from '@/features/site/ui';
import { api, type ApiSecurity } from '@/lib/api/client';
import type { Rule, View } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export const VIEW: Record<View, { label: string; meaning: string; cls: string; glyph: string }> = {
  shortlist: {
    label: 'Shortlist',
    meaning: 'Among the strongest in its group on the rules. Worth studying first.',
    cls: 'bg-site-leaf-soft text-site-leaf',
    glyph: '▲',
  },
  watch: {
    label: 'Watch',
    meaning: 'Above average, but something holds it back.',
    cls: 'bg-site-tide-soft text-site-tide',
    glyph: '●',
  },
  neutral: {
    label: 'Neutral',
    meaning: 'No clear strength on the rules.',
    cls: 'bg-site-cloud text-site-ink-muted',
    glyph: '■',
  },
  avoid: {
    label: 'Avoid',
    meaning: 'Among the weakest in its group on the rules.',
    cls: 'bg-site-coral-soft text-site-coral',
    glyph: '▼',
  },
};

export function ViewPill({ view }: { view: View | null }) {
  if (!view)
    return (
      <span
        className="rounded-full bg-site-cloud px-2.5 py-1 text-[12.5px] text-site-ink-muted"
        title="KUBER gives facts, not a view, on Indian shares"
      >
        Not rated
      </span>
    );
  const v = VIEW[view];
  return (
    <span
      title={v.meaning}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold whitespace-nowrap',
        v.cls,
      )}
    >
      <span aria-hidden className="text-[8px]">
        {v.glyph}
      </span>
      {v.label}
    </span>
  );
}

/** 0-100 score with a bar, so a column of them can be scanned. */
export function Score({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="h-1.5 w-14 overflow-hidden rounded-full bg-site-tint">
        <span
          className="block h-full rounded-full bg-site-ink/70"
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      </span>
      <span className="tabular w-7 text-right text-site-ink">{Math.round(value)}</span>
    </span>
  );
}

export function money(v: number | null | undefined, currency = 'USD', digits?: number): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const d = digits ?? (Math.abs(v) >= 1000 ? 0 : Math.abs(v) < 1 && v !== 0 ? 4 : 2);
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: d === 4 ? 2 : d,
      maximumFractionDigits: d,
    }).format(v);
  } catch {
    return `${v.toFixed(d)} ${currency}`;
  }
}

export const pct = (f: number | null | undefined, d = 1): string =>
  f == null || !Number.isFinite(f)
    ? '—'
    : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(d)}%`;

export function Panel({
  title,
  lede,
  action,
  children,
  className,
}: {
  title?: string;
  lede?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={cx(
        'min-w-0 rounded-tile border border-site-hairline bg-white/95 p-5 shadow-soft-md sm:p-6',
        className,
      )}
    >
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={id} className="font-serif text-[22px] leading-tight text-site-ink">
                {title}
              </h2>
            )}
            {lede && (
              <p className="mt-1.5 max-w-[64ch] text-[14px] leading-relaxed text-site-ink-muted">
                {lede}
              </p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Fact({
  label,
  value,
  foot,
}: {
  label: string;
  value: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[12.5px] text-site-ink-faint">{label}</dt>
      <dd className="tabular mt-0.5 text-[17px] text-site-ink">{value}</dd>
      {foot && <dd className="text-[12px] text-site-ink-muted">{foot}</dd>}
    </div>
  );
}

export function RuleList({
  title,
  rules,
  currency,
  met,
  unmet,
}: {
  title: string;
  rules: Rule[];
  currency: string;
  met: string;
  unmet: string;
}) {
  return (
    <div>
      <h3 className="text-[14px] font-semibold text-site-ink">{title}</h3>
      <ul className="mt-2 space-y-2">
        {rules.map((r) => (
          <li key={r.text} className="flex gap-2.5 text-[14px] leading-snug">
            <span
              aria-hidden
              className={cx(
                'mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full text-[11px]',
                r.met
                  ? 'bg-site-ink text-white'
                  : 'text-site-ink-faint ring-1 ring-site-hairline-strong',
              )}
            >
              {r.met ? '✓' : ''}
            </span>
            <span className="text-site-ink-muted">
              <span className={r.met ? 'text-site-ink' : undefined}>{r.text}</span>
              {r.level != null && r.text.toLowerCase().includes('price') && (
                <> ({money(r.level, currency)})</>
              )}
              <span className="sr-only">: {r.met ? met : unmet}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TRADABLE = new Set(['equity', 'etf', 'crypto', 'fx']);
const inScope = (s: ApiSecurity) =>
  TRADABLE.has(s.asset_class) && (!s.market || s.market === 'US' || s.market === 'IN');

/** Type-ahead over every security KUBER lists. Arrow keys, Enter and Escape work. */
export function SymbolSearch({
  onPick,
  label = 'Find a stock, fund, coin or currency',
  placeholder = 'Apple, RELIANCE, BTCUSD…',
}: {
  onPick: (symbol: string) => void;
  label?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);
  const q = useQuery({
    queryKey: ['trading', 'search', query],
    queryFn: ({ signal }) => api.search(query, 12, signal),
    enabled: query.length > 0,
    staleTime: 5 * 60_000,
  });
  const hits = (q.data?.data ?? []).filter(inScope).slice(0, 8);
  const pick = (s: ApiSecurity) => {
    onPick(s.display);
    setText('');
    setOpen(false);
  };
  const shown = open && query.length > 0;
  return (
    <div
      ref={box}
      className="relative w-full max-w-[420px]"
      onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}
    >
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-medium text-site-ink-muted">
        {label}
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-activedescendant={shown && hits[at] ? `${id}-${at}` : undefined}
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setAt((i) => Math.min(hits.length - 1, i + 1));
          else if (e.key === 'ArrowUp') setAt((i) => Math.max(0, i - 1));
          else if (e.key === 'Enter' && hits[at]) pick(hits[at]);
          else if (e.key === 'Escape') setOpen(false);
          else return;
          e.preventDefault();
        }}
        className={INPUT}
      />
      {shown && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-30 mt-1.5 max-h-[320px] w-full overflow-auto rounded-[14px] bg-white p-1.5 shadow-soft-lg ring-1 ring-site-hairline"
        >
          {hits.map((s, i) => (
            <li key={s.security_id} id={`${id}-${i}`} role="option" aria-selected={i === at}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAt(i)}
                onClick={() => pick(s)}
                className={cx(
                  'flex w-full items-baseline justify-between gap-3 rounded-[10px] px-3 py-2 text-left text-[14px]',
                  i === at && 'bg-site-tint',
                )}
              >
                <span className="truncate text-site-ink">{s.name}</span>
                <span className="shrink-0 text-[12.5px] text-site-ink-muted">{s.display}</span>
              </button>
            </li>
          ))}
          {!hits.length && (
            <li className="px-3 py-2 text-[14px] text-site-ink-muted">
              {q.isFetching ? 'Searching…' : q.isError ? 'Search is unavailable' : 'No match'}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export const INPUT =
  'min-h-[44px] w-full rounded-[12px] bg-site-surface px-3.5 py-2 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none transition-shadow placeholder:text-site-ink-faint hover:ring-site-hairline-strong focus-visible:ring-2 focus-visible:ring-site-tide';

export function NumberField({
  label,
  value,
  onChange,
  min = 0,
  step = 'any',
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: number;
  step?: number | 'any';
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-medium text-site-ink-muted">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
      {hint && <p className="mt-1 text-[12px] text-site-ink-muted">{hint}</p>}
    </div>
  );
}

export const TH = 'px-3 py-2.5 text-[12.5px] font-medium whitespace-nowrap text-site-ink-muted';
export const TD = 'px-3 py-3 align-middle';

/** What a failed request said, in the reader's terms. */
export function errorText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}
