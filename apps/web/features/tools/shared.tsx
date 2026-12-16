'use client';

import { type ReactNode, useMemo } from 'react';
import { useCountryLive, useCountryRecords } from '@/features/countries/data';
import { cleanNumber } from '@/features/loans/math';
import { cx, Select } from '@/features/site/ui';
import type { ApiCountry } from '@/lib/api/client';

/** Countries for a select, optionally only those reporting an indicator. */
export function useCountryChoices(requireKey?: string) {
  const q = useCountryRecords();
  const options = useMemo(
    () =>
      q.countries
        .filter((c) => !requireKey || c.latest?.[requireKey] != null)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ value: c.iso3, label: c.name })),
    [q.countries, requireKey],
  );
  return { ...q, options };
}

export function CountrySelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (iso3: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <Select
      label={label}
      className={cx('w-full', className)}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={options.length ? options : [{ value, label: 'Loading countries' }]}
      disabled={!options.length}
    />
  );
}

/** A country's currency (code and units per dollar), falling back to dollars. */
export function useLocalMoney(iso3: string | undefined) {
  const live = useCountryLive(iso3);
  const c = live.data?.data.currency;
  const ok = !!c?.code && c.per_usd != null && c.per_usd > 0;
  return {
    code: ok ? c!.code : 'USD',
    perUsd: ok ? c!.per_usd! : 1,
    /** True once we know; false while loading. */
    ready: !live.isPending || !iso3,
    /** The country's own currency could not be found, so amounts are in dollars. */
    fallback: !live.isPending && !ok,
  };
}

export function latest(c: ApiCountry | undefined, key: string): number | null {
  const v = c?.latest?.[key]?.value;
  return v == null || !Number.isFinite(v) ? null : v;
}

/** A labelled number input that only accepts digits and one dot. */
export function NumberField({
  id,
  label,
  value,
  onChange,
  suffix,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  hint?: ReactNode;
}) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1.5">
      <span className="text-[12.5px] font-medium text-site-ink-muted">{label}</span>
      <span className="relative">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(cleanNumber(e.target.value))}
          className={cx(
            'tabular min-h-[44px] w-full rounded-[12px] bg-site-surface px-3.5 text-[15px] text-site-ink ring-1 ring-site-hairline outline-none hover:ring-site-hairline-strong focus-visible:ring-2 focus-visible:ring-site-tide',
            suffix && 'pr-14',
          )}
        />
        {suffix && (
          <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[13px] text-site-ink-faint">
            {suffix}
          </span>
        )}
      </span>
      {hint && <span className="text-[12px] text-site-ink-faint">{hint}</span>}
    </label>
  );
}

/** One calculator: heading, short lede, then the tool. */
export function ToolSection({
  id,
  title,
  lede,
  children,
}: {
  id: string;
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-40 pt-14">
      <h2
        id={`${id}-h`}
        className="font-serif text-[clamp(26px,3vw,36px)] leading-tight text-site-ink"
      >
        {title}
      </h2>
      <p className="mt-2 mb-6 max-w-[64ch] text-[15px] leading-relaxed text-site-ink-muted">
        {lede}
      </p>
      {children}
    </section>
  );
}

/** A result figure: label over a big number. */
export function Figure({
  label,
  value,
  foot,
  big = false,
  className,
}: {
  label: string;
  value: ReactNode;
  foot?: ReactNode;
  big?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('min-w-0', className)}>
      <p className="text-[12.5px] text-site-ink-faint">{label}</p>
      <p
        className={cx(
          'tabular mt-0.5 truncate text-site-ink',
          big ? 'font-serif text-[34px] leading-tight' : 'text-[19px] font-semibold',
        )}
      >
        {value}
      </p>
      {foot && <p className="mt-0.5 text-[12.5px] text-site-ink-muted">{foot}</p>}
    </div>
  );
}
