'use client';

import { Button, Flag, SkeletonRows, SourceNote, Unavailable } from '@/features/site/ui';
import { tradingApi } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { Panel } from './parts';
import type { Go } from './trading-view';

export function Markets({ go }: { go: Go }) {
  const q = useQuery({
    queryKey: ['trading', 'markets'],
    queryFn: ({ signal }) => tradingApi.markets(signal),
    staleTime: 60 * 60_000,
  });
  if (q.isError)
    return (
      <Panel title="Market rules">
        <Unavailable what="Market rules" onRetry={() => void q.refetch()} />
      </Panel>
    );
  if (!q.data)
    return (
      <Panel title="Market rules">
        <SkeletonRows rows={8} />
      </Panel>
    );
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        {q.data.data.map((m) => (
          <Panel key={m.code}>
            <div className="flex items-center gap-3">
              {/^[a-z]{2}$/i.test(m.iso2) && <Flag iso2={m.iso2} name={m.name} size={28} />}
              <h2 className="font-serif text-[22px] text-site-ink">{m.name}</h2>
              <span className="ml-auto text-[13px] text-site-ink-muted">
                {m.paper ? 'Practice orders on' : 'Reference only'}
              </span>
            </div>
            <dl className="mt-4 grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 text-[14px]">
              {[
                ['Hours', `${m.hours} (${m.timezone.split('/').pop()!.replace('_', ' ')})`],
                ['Settles', m.settlement],
                ['Currency', m.currency],
                ['Benchmark', m.benchmark],
                [
                  'Options',
                  m.options
                    ? `${m.options.style === 'american' ? 'Exercise any day' : 'Exercise at expiry only'}. ${m.options.settlement}.`
                    : 'Not covered here',
                ],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-site-ink-muted">{k}</dt>
                  <dd className="text-site-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-4 text-[14px] font-semibold text-site-ink">Taxes and fees</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px] text-site-ink-muted">
              {m.taxes.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {m.notes.length > 0 && (
              <>
                <h3 className="mt-4 text-[14px] font-semibold text-site-ink">Good to know</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[14px] text-site-ink-muted">
                  {m.notes.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </>
            )}
            {m.fund && (
              <Button
                variant="white"
                size="sm"
                className="mt-4"
                onClick={() => go({ tab: 'stock', symbol: m.fund! })}
              >
                See its US-listed fund, {m.fund.split(' ')[0]}
              </Button>
            )}
            {m.sources.length > 0 && (
              <p className="mt-4 text-[12.5px] text-site-ink-muted">
                Sources:{' '}
                {m.sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && ', '}
                    <a href={s.url} target="_blank" rel="noreferrer" className="link-slide">
                      {s.name}
                    </a>
                  </span>
                ))}
              </p>
            )}
          </Panel>
        ))}
      </div>
      <SourceNote source={q.data.meta.source} asOf={q.data.meta.as_of} note={q.data.meta.note} />
    </div>
  );
}
