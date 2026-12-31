'use client';

import { useCountryRecords } from '@/features/countries/data';
import { Button, Change, Select, SkeletonRows, SourceNote, Unavailable } from '@/features/site/ui';
import { tradingApi } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { AnalysisView } from './analysis-view';
import { Panel, Score } from './parts';
import type { Go } from './trading-view';

export function Industries({
  country,
  industry,
  go,
}: {
  country: string;
  industry: string | null;
  go: Go;
}) {
  const { countries } = useCountryRecords();
  const options = useMemo(
    () =>
      [...countries]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ value: c.iso3, label: c.name })),
    [countries],
  );
  const q = useQuery({
    queryKey: ['trading', 'industries', country],
    queryFn: ({ signal }) => tradingApi.industries(country, signal),
    staleTime: 30 * 60_000,
  });
  const d = q.data?.data;
  const all = [...(d?.ranked ?? []), ...(d?.others ?? [])];
  const chosen = all.find((i) => i.key === industry);
  const open = (key: string) => go({ tab: 'industries', country, industry: key });

  return (
    <div className="space-y-6">
      <Panel
        title="Industries by country"
        lede="Pick a country, then an industry. Four analysts read the latest pages and data on it and report what is working, what is not and what to watch."
        action={
          <Select
            label="Country"
            className="w-full sm:w-64"
            value={country}
            onChange={(e) => go({ tab: 'industries', country: e.target.value })}
            options={options.length ? options : [{ value: country, label: country }]}
          />
        }
      >
        {q.isError ? (
          <Unavailable what="Industries" onRetry={() => void q.refetch()} />
        ) : q.isPending ? (
          <SkeletonRows rows={6} />
        ) : (
          d && (
            <>
              {d.ranked.length > 0 && (
                <ul className="grid gap-3 md:grid-cols-2">
                  {d.ranked.map((r) => (
                    <li
                      key={r.key}
                      className={`rounded-[18px] p-4 ring-1 ${r.key === industry ? 'bg-site-tint ring-site-ink' : 'ring-site-hairline'}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-[16px] font-semibold text-site-ink">{r.label}</h3>
                        <Score value={r.median_score} />
                      </div>
                      <p className="mt-1 text-[13.5px] text-site-ink-muted">
                        {r.count === 1 ? 'One company' : `Middle of ${r.count} companies`}:{' '}
                        <Change fraction={r.median_return_1y} decimals={1} /> in a year.{' '}
                        {Math.round(r.share_rising * 100)}% rose.
                      </p>
                      <p className="mt-3 flex flex-wrap gap-1.5">
                        {r.companies.slice(0, 5).map((c) => (
                          <button
                            key={c.symbol}
                            type="button"
                            title={c.name}
                            onClick={() => go({ tab: 'stock', symbol: c.symbol })}
                            className="min-h-[32px] rounded-full bg-white px-3 text-[13px] text-site-ink ring-1 ring-site-hairline hover:ring-site-ink"
                          >
                            {c.symbol.split(' ')[0]}
                          </button>
                        ))}
                      </p>
                      <Button
                        variant="white"
                        size="sm"
                        className="mt-3"
                        onClick={() => open(r.key)}
                      >
                        Study this industry
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {d.others.length > 0 && (
                <>
                  {d.ranked.length > 0 && (
                    <h3 className="mt-7 text-[15px] font-semibold text-site-ink">
                      No ranked companies here, but the analysts can still study them
                    </h3>
                  )}
                  <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {d.others.map((o) => (
                      <li key={o.key}>
                        <button
                          type="button"
                          onClick={() => open(o.key)}
                          className={`h-full w-full rounded-[16px] p-4 text-left ring-1 transition-shadow hover:shadow-soft-md ${o.key === industry ? 'bg-site-tint ring-site-ink' : 'ring-site-hairline'}`}
                        >
                          <span className="block text-[15px] font-medium text-site-ink">
                            {o.label}
                          </span>
                          <span className="mt-1 block text-[13px] leading-snug text-site-ink-muted">
                            Moved by {o.drivers}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {d.fund && (
                <p className="mt-5 text-[14px] text-site-ink-muted">
                  One US-listed fund holds this whole market:{' '}
                  <button
                    type="button"
                    className="link-slide font-medium text-site-tide"
                    onClick={() => go({ tab: 'stock', symbol: d.fund!.symbol })}
                  >
                    {d.fund.name}
                  </button>
                </p>
              )}
              <SourceNote
                source={q.data!.meta.source}
                asOf={q.data!.meta.as_of}
                note={q.data!.meta.note}
                advice
              />
            </>
          )
        )}
      </Panel>
      {chosen && d && (
        <AnalysisView
          key={`${country}-${chosen.key}`}
          target={{ country, industry: chosen.key }}
          title={`${chosen.label} in ${d.country_name}`}
          currency="USD"
          scrollTo
        />
      )}
    </div>
  );
}
