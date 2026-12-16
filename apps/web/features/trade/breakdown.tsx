'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatIndicator } from '@/features/countries/catalog';
import { isNotFound, useCountryTrade } from '@/features/countries/data';
import { hhiWords, restShare } from '@/features/countries/pillars-math';
import { Quiet } from '@/features/countries/ui';
import { cx, Flag, Segmented, Skeleton, SourceNote, Unavailable } from '@/features/site/ui';
import type { ApiTradeFlow } from '@/lib/api/site';

const FLOWS = [
  { key: 'exports', label: 'Exports' },
  { key: 'imports', label: 'Imports' },
] as const;

/** A fraction as a percent: 0.253 → "25%", 0.042 → "4.2%". */
export const share = (f: number | null | undefined) =>
  f == null || !Number.isFinite(f) ? '—' : `${(f * 100).toFixed(f < 0.1 ? 1 : 0)}%`;

const CARD = 'rounded-card border border-site-hairline bg-white shadow-soft-md';

/**
 * One country's goods trade from UN Comtrade: totals, balance, dependence on China, the US
 * and the EU, and the top partners and product groups for exports or imports.
 */
export function TradeBreakdown({
  iso3,
  name,
  iso2ByIso3,
}: {
  iso3: string;
  name: string;
  /** Flags and profile links for partners KUBER knows. */
  iso2ByIso3: ReadonlyMap<string, string>;
}) {
  const q = useCountryTrade(iso3);
  const t = q.data?.data;
  const [flow, setFlow] = useState<'exports' | 'imports'>('exports');
  const f: ApiTradeFlow | undefined = t?.[flow];

  if (q.isLoading) {
    return (
      <div className="grid gap-5" aria-busy="true">
        <Skeleton className="h-[120px] w-full" style={{ borderRadius: 28 }} />
        <Skeleton className="h-[380px] w-full" style={{ borderRadius: 28 }} />
        <p className="text-[13px] text-site-ink-faint">
          Fetching customs data from UN Comtrade; the first load can take up to half a minute.
        </p>
      </div>
    );
  }
  if (q.isError && isNotFound(q.error)) {
    return <Quiet>UN Comtrade has no recent goods-trade data reported by {name}.</Quiet>;
  }
  if (q.isError || !t || !f) {
    return <Unavailable what="Trade partner data" onRetry={() => void q.refetch()} />;
  }

  const top10 = (xs: { share: number }[]) => restShare(xs.slice(0, 10).map((x) => x.share));
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={`Goods exports, ${t.year}`}
          value={formatIndicator(t.exports.total, 'usd')}
          sub={`${hhiWords(t.exports.partner_hhi).toLowerCase()} buyers`}
        />
        <Stat
          label={`Goods imports, ${t.year}`}
          value={formatIndicator(t.imports.total, 'usd')}
          sub={`${hhiWords(t.imports.partner_hhi).toLowerCase()} suppliers`}
        />
        <Stat
          label="Goods trade balance"
          value={`${t.balance >= 0 ? '+' : '−'}${formatIndicator(Math.abs(t.balance), 'usd')}`}
          tone={t.balance >= 0 ? 'text-site-leaf' : 'text-site-coral'}
          sub={t.balance >= 0 ? 'Sells more goods than it buys' : 'Buys more goods than it sells'}
        />
        <div className="rounded-panel border border-site-hairline bg-white p-5">
          <p className="text-[13px] text-site-ink-muted">Share of {flow} with</p>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                ['China', f.share_china],
                ['US', f.share_us],
                ['EU-27', f.share_eu27],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-[12px] text-site-ink-faint">{k}</dt>
                <dd className="tabular font-serif text-[22px] leading-tight text-site-ink">
                  {share(v)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className={cx(CARD, 'mt-5 p-5 sm:p-7')}>
        <Segmented label="Flow" size="sm" value={flow} onChange={setFlow} options={FLOWS} />
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2">
          <ShareList
            title={flow === 'exports' ? 'Top buyers' : 'Top suppliers'}
            rows={f.partners.slice(0, 10).map((p) => ({
              key: String(p.code),
              label: p.name,
              value: p.value,
              share: p.share,
              iso2: p.iso3 ? (iso2ByIso3.get(p.iso3) ?? null) : null,
              href: p.iso3 && iso2ByIso3.has(p.iso3) ? `/countries/${p.iso3}` : undefined,
            }))}
            rest={top10(f.partners)}
          />
          <ShareList
            title={flow === 'exports' ? 'Top products sold' : 'Top products bought'}
            rows={f.products.slice(0, 10).map((p) => ({
              key: p.code,
              label: p.name,
              value: p.value,
              share: p.share,
              code: p.code,
            }))}
            rest={top10(f.products)}
          />
        </div>
      </div>
      <SourceNote
        className="mt-5"
        source="UN Comtrade"
        href="https://comtradeplus.un.org"
        asOf={String(t.year)}
        note="Goods only, as reported by this country. Products are HS chapters; partner concentration uses the Herfindahl index"
      />
    </>
  );
}

function Stat({
  label,
  value,
  sub,
  tone = 'text-site-ink',
}: {
  label: string;
  value: string;
  sub: string;
  tone?: string;
}) {
  return (
    <div className="rounded-panel border border-site-hairline bg-white p-5">
      <p className="text-[13px] leading-snug text-site-ink-muted">{label}</p>
      <p className={cx('tabular mt-2 font-serif text-[32px] leading-none', tone)}>{value}</p>
      <p className="mt-2 text-[12.5px] text-site-ink-faint">{sub}</p>
    </div>
  );
}

function ShareList({
  title,
  rows,
  rest,
}: {
  title: string;
  rows: {
    key: string;
    label: string;
    value: number;
    share: number;
    iso2?: string | null;
    href?: string;
    code?: string;
  }[];
  rest: number;
}) {
  const max = Math.max(...rows.map((r) => r.share), 0.0001);
  return (
    <div>
      <h3 className="text-[15px] font-semibold text-site-ink">{title}</h3>
      <ol className="mt-3 space-y-2.5">
        {rows.map((r) => {
          const label = (
            <span className="flex min-w-0 items-center gap-2">
              {r.iso2 !== undefined &&
                (r.iso2 ? (
                  <Flag iso2={r.iso2} name={r.label} size={20} />
                ) : (
                  <span className="h-[14px] w-5 shrink-0 rounded-[3px] bg-site-tint" aria-hidden />
                ))}
              {r.code && (
                <span className="tabular w-6 shrink-0 text-[12px] text-site-ink-faint">
                  {r.code}
                </span>
              )}
              <span className="truncate">{r.label}</span>
            </span>
          );
          return (
            <li key={r.key} className="text-[14px]">
              <div className="flex items-baseline justify-between gap-3">
                {r.href ? (
                  <Link
                    href={r.href}
                    className="min-w-0 text-site-ink hover:underline hover:underline-offset-4"
                  >
                    {label}
                  </Link>
                ) : (
                  <span className="min-w-0 text-site-ink">{label}</span>
                )}
                <span className="tabular shrink-0 text-site-ink-muted">
                  {formatIndicator(r.value, 'usd')}{' '}
                  <span className="font-semibold text-site-ink">{share(r.share)}</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-site-tint">
                <div
                  className="h-full rounded-full bg-site-leaf/80"
                  style={{ width: `${(r.share / max) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      {rest > 0.001 && (
        <p className="mt-3 text-[12.5px] text-site-ink-faint">All others: {share(rest)}</p>
      )}
    </div>
  );
}
