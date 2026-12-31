'use client';

import { useCountryRecords } from '@/features/countries/data';
import { Segmented, Select, SkeletonRows, SourceNote, Unavailable } from '@/features/site/ui';
import { tradingApi } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { AnalysisView } from './analysis-view';
import { pickCompanies, type Members, type Order } from './companies';
import { IndustryCard } from './industry-card';
import { INPUT, Panel } from './parts';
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
  const india = d?.country === 'IND';
  const [text, setText] = useState('');
  const [members, setMembers] = useState<Members>('all');
  const [picked, setOrder] = useState<Order>('size');
  const order = !india && picked === 'size' ? 'score' : picked;
  const rows = useMemo(
    () => pickCompanies(d?.ranked ?? [], { text, order, members: india ? members : 'all' }),
    [d, text, order, members, india],
  );
  const found = rows.reduce((n, r) => n + r.companies.length + (r.global?.length ?? 0), 0);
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
                <>
                  <div className="mb-5 flex flex-wrap items-end gap-3">
                    <label className="w-full sm:w-64">
                      <span className="mb-1.5 block text-[12.5px] font-medium text-site-ink-muted">
                        Find a company
                      </span>
                      <input
                        type="search"
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        placeholder={india ? 'Infosys, Godrej, PepsiCo…' : 'Company name'}
                        className={INPUT}
                      />
                    </label>
                    <Select
                      label="Order companies by"
                      className="w-full sm:w-52"
                      value={order}
                      onChange={(e) => setOrder(e.target.value as Order)}
                      options={[
                        ...(india ? [{ value: 'size', label: 'Biggest names' }] : []),
                        { value: 'score', label: 'Price score' },
                        { value: 'return', label: 'Return in a year' },
                      ]}
                    />
                    {india && (
                      <Segmented
                        label="Companies to show"
                        value={members}
                        onChange={setMembers}
                        options={[
                          { key: 'all', label: 'All' },
                          { key: 'SENSEX', label: 'Sensex' },
                          { key: 'NIFTY50', label: 'Nifty 50' },
                          { key: 'NIFTY500', label: 'Nifty 500' },
                        ]}
                      />
                    )}
                  </div>
                  <p className="mb-3 text-[13.5px] text-site-ink-muted" aria-live="polite">
                    {found === 1 ? '1 company' : `${found} companies`} in{' '}
                    {rows.length === 1 ? '1 industry' : `${rows.length} industries`}.
                    {india &&
                      !text &&
                      members === 'all' &&
                      ' EY, Deloitte, KPMG and PwC are private firms with no shares, so they are not listed.'}
                  </p>
                  <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {rows.map((r) => (
                      <IndustryCard
                        key={r.key}
                        row={r}
                        chosen={r.key === industry}
                        onStudy={() => open(r.key)}
                        onStock={(symbol) => go({ tab: 'stock', symbol })}
                      />
                    ))}
                  </ul>
                </>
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
