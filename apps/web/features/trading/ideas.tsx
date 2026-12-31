'use client';

import {
  Change,
  SkeletonRows,
  Segmented,
  SourceNote,
  Sparkline,
  Unavailable,
} from '@/features/site/ui';
import { tradingApi, type Group } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { money, Panel, Score, TD, TH, VIEW, ViewPill } from './parts';
import type { Go } from './trading-view';

const GROUPS: { key: Group; label: string }[] = [
  { key: 'us_stocks', label: 'US stocks' },
  { key: 'india_stocks', label: 'Indian stocks' },
  { key: 'country_funds', label: 'Country funds' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'currencies', label: 'Currencies' },
];
export const isGroup = (v: string | null): v is Group => GROUPS.some((g) => g.key === v);
const STEP = 25;

export function Ideas({ group, go }: { group: Group; go: Go }) {
  const [limit, setLimit] = useState(STEP);
  const q = useQuery({
    queryKey: ['trading', 'ideas', group],
    queryFn: ({ signal }) => tradingApi.ideas(group, 500, signal),
    staleTime: 10 * 60_000,
  });
  const d = q.data?.data;
  return (
    <Panel
      title="Ranked ideas"
      lede="Every member of a group scored by the same fixed rules: past-year strength, trend, closeness to its high, and calm trading. The score is a starting point for study, not a forecast."
    >
      <Segmented
        label="Group"
        size="sm"
        value={group}
        onChange={(g) => {
          setLimit(STEP);
          go({ tab: 'ideas', group: g });
        }}
        options={GROUPS}
      />
      <div className="mt-5">
        {q.isError ? (
          <Unavailable what="The ranking" onRetry={() => void q.refetch()} />
        ) : q.isPending ? (
          <SkeletonRows rows={8} />
        ) : (
          d && (
            <>
              {!d.rated && (
                <p className="mb-4 rounded-[12px] bg-site-gold-soft px-4 py-3 text-[14px] leading-relaxed text-site-ink">
                  Indian prices here are at least 30 days old and carry no buy or sell view, because
                  Indian rules require that for educational use. Open a share for the full study of
                  its business.
                </p>
              )}
              <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
                <table className="w-full min-w-[720px] text-[14px]">
                  <thead className="border-b border-site-hairline">
                    <tr>
                      <th className={`${TH} text-left`}>Name</th>
                      <th className={`${TH} text-left`}>View</th>
                      <th className={`${TH} text-left`}>Score</th>
                      <th className={`${TH} text-right`}>Last close</th>
                      <th className={`${TH} text-right`}>One year</th>
                      <th className={`${TH} text-left`}>Three months</th>
                      <th className={`${TH} text-left`}>Watch out for</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.slice(0, limit).map((i) => (
                      <tr key={i.security_id} className="border-b border-site-hairline/70">
                        <td className={`${TD} max-w-[230px]`}>
                          <button
                            type="button"
                            onClick={() => go({ tab: 'stock', symbol: i.symbol })}
                            className="block max-w-full text-left"
                          >
                            <span className="link-slide font-medium text-site-ink">{i.symbol}</span>
                            <span className="block truncate text-[12.5px] text-site-ink-muted">
                              {i.name}
                            </span>
                          </button>
                        </td>
                        <td className={TD}>
                          <ViewPill view={i.view} />
                        </td>
                        <td className={TD}>
                          <Score value={i.score} />
                        </td>
                        <td className={`${TD} tabular text-right text-site-ink`}>
                          {money(i.last, i.currency)}
                        </td>
                        <td className={`${TD} text-right`}>
                          <Change fraction={i.raw.trend_return} decimals={1} />
                        </td>
                        <td className={TD}>
                          <Sparkline values={i.spark} />
                        </td>
                        <td className={`${TD} max-w-[220px] text-[13px] text-site-ink-muted`}>
                          {i.cautions[0] ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {limit < d.items.length && (
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + 50)}
                  className="mt-4 min-h-[44px] text-[14px] font-medium text-site-tide"
                >
                  Show more ({d.items.length - limit} left)
                </button>
              )}
              {d.rated && (
                <dl className="mt-6 grid gap-x-8 gap-y-2 text-[13px] sm:grid-cols-2">
                  {Object.values(VIEW).map((v) => (
                    <div key={v.label} className="flex gap-2">
                      <dt className="w-[70px] shrink-0 font-medium text-site-ink">{v.label}</dt>
                      <dd className="text-site-ink-muted">{v.meaning}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <SourceNote
                source={q.data!.meta.source}
                asOf={q.data!.meta.as_of}
                note={q.data!.meta.note}
              />
            </>
          )
        )}
      </div>
    </Panel>
  );
}
