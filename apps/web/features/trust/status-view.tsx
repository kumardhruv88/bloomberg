'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  Badge,
  type BadgeTone,
  Container,
  PageHeader,
  SkeletonRows,
  SourceNote,
  Unavailable,
} from '@/features/site/ui';
import { api } from '@/lib/api/client';
import {
  AGING_DAYS,
  ageDays,
  agoWords,
  type Freshness,
  FRESHNESS_TEXT,
  freshness,
  jobName,
  sortRuns,
  STALE_DAYS,
  summariseRuns,
} from './status';

const TONE: Record<Freshness, BadgeTone> = {
  fresh: 'good',
  aging: 'warn',
  stale: 'bad',
  failed: 'bad',
  running: 'info',
};

const CARD = 'overflow-x-auto rounded-card border border-site-hairline bg-white shadow-soft-md';
const TH =
  'border-b border-site-hairline px-4 py-3 text-left text-[12.5px] font-medium text-site-ink-faint';
const TD = 'border-b border-site-hairline/70 px-4 py-3 align-top group-last:border-0';

export function StatusView() {
  const q = useQuery({
    queryKey: ['site', 'status'],
    queryFn: ({ signal }) => api.status(signal),
    staleTime: 60_000,
    retry: 1,
  });
  const health = useQuery({
    queryKey: ['site', 'health'],
    queryFn: ({ signal }) => api.health(signal),
    staleTime: 30_000,
    retry: 0,
  });
  // The clock is read after mount so the server and browser render the same markup.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), [q.dataUpdatedAt]);

  const runs = q.data?.data.runs ?? [];
  const counts = now != null ? summariseRuns(runs, now) : null;
  const problems = counts ? counts.failed + counts.stale : 0;

  return (
    <>
      <PageHeader
        eyebrow="Data status"
        title="Data status"
        lede="When each of KUBER’s data jobs last ran, whether it worked, and how much price history the database holds."
      />
      <Container size="nav" className="pb-24">
        <section
          aria-label="Overall status"
          className="relative z-10 -mt-6 rounded-card border border-site-hairline bg-white/95 p-6 shadow-soft-lg backdrop-blur"
        >
          {q.isPending || now == null ? (
            <SkeletonRows rows={2} />
          ) : q.isError ? (
            <p className="text-[16px] text-site-coral">
              The KUBER service is not answering, so pages that need fresh data will show a message
              instead. Try again in a few minutes.
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-serif text-[26px] leading-tight text-site-ink">
                  {problems === 0
                    ? 'Everything is up to date'
                    : `${problems} ${problems === 1 ? 'job needs' : 'jobs need'} attention`}
                </p>
                <p className="mt-1 text-[14px] text-site-ink-muted">
                  {counts!.fresh} up to date, {counts!.aging} a few days old, {counts!.stale} out of
                  date, {counts!.failed} failed
                  {counts!.running ? `, ${counts!.running} running now` : ''}.
                </p>
              </div>
              <p className="text-[13px] text-site-ink-faint">
                Service{' '}
                {health.isSuccess
                  ? `version ${health.data.version}, answering`
                  : health.isPending
                    ? 'checking'
                    : 'not answering'}
              </p>
            </div>
          )}
        </section>

        {q.isError ? (
          <Unavailable className="mt-10" what="Data status" onRetry={() => void q.refetch()} />
        ) : (
          <>
            <section aria-labelledby="runs-h" className="mt-14">
              <h2 id="runs-h" className="font-serif text-[clamp(26px,3vw,36px)] text-site-ink">
                Data jobs
              </h2>
              <p className="mt-2 mb-5 max-w-[64ch] text-[15px] leading-relaxed text-site-ink-muted">
                The latest run of each job, problems first. A job is a few days old after{' '}
                {AGING_DAYS} days and out of date after {STALE_DAYS}. Some sources, such as the
                World Bank, publish only once a year, so an older run is not always a problem.
              </p>
              {q.isPending || now == null ? (
                <div className="rounded-card border border-site-hairline bg-white p-6">
                  <SkeletonRows rows={6} />
                </div>
              ) : runs.length === 0 ? (
                <p className="rounded-card border border-site-hairline bg-white px-6 py-10 text-center text-[15px] text-site-ink-muted">
                  No data job has run yet.
                </p>
              ) : (
                <div className={CARD}>
                  <table className="w-full min-w-[680px] border-separate border-spacing-0 text-[14px]">
                    <caption className="sr-only">Latest run of each data job</caption>
                    <thead>
                      <tr>
                        {['Job', 'Source', 'State', 'Last run', 'Rows'].map((h) => (
                          <th key={h} scope="col" className={TH}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortRuns(runs, now).map((r) => {
                        const f = freshness(r, now);
                        return (
                          <tr key={`${r.job}-${r.provider}`} className="group">
                            <th scope="row" className={`${TD} text-left font-medium text-site-ink`}>
                              {jobName(r.job)}
                            </th>
                            <td className={`${TD} text-site-ink-muted`}>{r.provider}</td>
                            <td className={TD}>
                              <Badge tone={TONE[f]}>{FRESHNESS_TEXT[f]}</Badge>
                              {r.error && (
                                <span
                                  className="mt-1 block max-w-[34ch] truncate text-[12px] text-site-coral"
                                  title={r.error}
                                >
                                  {r.error}
                                </span>
                              )}
                            </td>
                            <td className={`${TD} text-site-ink-muted`}>
                              <time dateTime={r.finished_at ?? r.started_at}>
                                {agoWords(ageDays(r, now))}
                              </time>
                            </td>
                            <td className={`${TD} tabular text-right text-site-ink`}>
                              {r.rows.toLocaleString('en-US')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section aria-labelledby="cover-h" className="mt-14">
              <h2 id="cover-h" className="font-serif text-[clamp(26px,3vw,36px)] text-site-ink">
                Price history held
              </h2>
              <p className="mt-2 mb-5 max-w-[64ch] text-[15px] leading-relaxed text-site-ink-muted">
                Daily prices stored in KUBER’s own database, by source.
              </p>
              {q.isPending ? (
                <div className="rounded-card border border-site-hairline bg-white p-6">
                  <SkeletonRows rows={3} />
                </div>
              ) : (
                <div className={CARD}>
                  <table className="w-full min-w-[560px] border-separate border-spacing-0 text-[14px]">
                    <caption className="sr-only">Daily price coverage by source</caption>
                    <thead>
                      <tr>
                        {['Source', 'Securities', 'Daily prices', 'From', 'To'].map((h) => (
                          <th key={h} scope="col" className={TH}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(q.data?.data.coverage ?? []).map((c) => (
                        <tr key={c.source} className="group">
                          <th scope="row" className={`${TD} text-left font-medium text-site-ink`}>
                            {c.source}
                          </th>
                          <td className={`${TD} tabular`}>
                            {c.securities.toLocaleString('en-US')}
                          </td>
                          <td className={`${TD} tabular`}>{c.bars.toLocaleString('en-US')}</td>
                          <td className={`${TD} tabular text-site-ink-muted`}>
                            {c.first.slice(0, 10)}
                          </td>
                          <td className={`${TD} tabular text-site-ink-muted`}>
                            {c.last.slice(0, 10)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
        <SourceNote
          className="mt-10"
          source="KUBER ingest log"
          note="This page reads the same database the site does; it refreshes when you reload"
        />
      </Container>
    </>
  );
}
