'use client';

import { Segmented, SkeletonRows, SourceNote, Unavailable } from '@/features/site/ui';
import { tradingApi, type Graded, type Stats, type View } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LineChart } from './line-chart';
import { Panel, pct, TD, TH, VIEW } from './parts';

const plain = (f: number, d = 1) => pct(f, d).replace('+', '');

/** One sentence that states the test result without flattering it. */
export function verdict(s: Stats, b: Stats, t: number): string {
  const gap = Math.abs(s.cagr - b.cagr) * 100;
  const side = s.cagr >= b.cagr ? 'more' : 'less';
  const sure =
    Math.abs(t) >= 2
      ? 'The gap is larger than chance usually explains.'
      : 'The gap is small enough to be chance.';
  return `The rules made ${gap.toFixed(1)} points a year ${side} than simply owning every member equally. ${sure}`;
}

export function Record() {
  return (
    <div className="space-y-6">
      <Tested />
      <Live />
      <Trained />
    </div>
  );
}

function Tested() {
  const [group, setGroup] = useState<'us_stocks' | 'country_funds'>('us_stocks');
  const q = useQuery({
    queryKey: ['trading', 'backtest', group],
    queryFn: ({ signal }) => tradingApi.backtest(group, signal),
    staleTime: 60 * 60_000,
  });
  const d = q.data?.data;
  const rows: [string, (s: Stats) => string][] = [
    ['Return a year', (s) => plain(s.cagr)],
    ['Swings a year', (s) => plain(s.volatility)],
    ['Return for the risk (Sharpe)', (s) => s.sharpe.toFixed(2)],
    ['Worst fall', (s) => plain(s.max_drawdown)],
  ];
  return (
    <Panel
      title="Would the rules have worked?"
      lede="Each month the rules bought the top fifth, using only prices known on that day, and paid trading costs."
      action={
        <Segmented
          label="Group"
          size="sm"
          value={group}
          onChange={setGroup}
          options={[
            { key: 'us_stocks', label: 'US stocks' },
            { key: 'country_funds', label: 'Country funds' },
          ]}
        />
      }
    >
      {q.isError ? (
        <Unavailable what="The backtest" onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkeletonRows rows={6} />
      ) : (
        <>
          <p className="max-w-[70ch] text-[16px] leading-relaxed text-site-ink">
            {verdict(d.strategy_stats, d.benchmark_stats, d.excess_t)}
          </p>
          <div className="mt-5">
            <LineChart
              x={d.dates}
              series={[
                { name: 'The rules', values: d.strategy, color: 'var(--site-leaf)' },
                {
                  name: 'Owning every member equally',
                  values: d.benchmark,
                  color: 'var(--site-ink-muted)',
                  dashed: true,
                },
              ]}
              formatX={(v) => String(v).slice(0, 7)}
              formatY={(v) => `${v.toFixed(v < 10 ? 1 : 0)}×`}
              label={`Growth of 1 from ${d.dates[0]} to ${d.dates.at(-1)}: the rules reached ${d.strategy.at(-1)}, owning everything reached ${d.benchmark.at(-1)}`}
            />
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[420px] text-[14px]">
              <thead className="border-b border-site-hairline">
                <tr>
                  <th className={`${TH} text-left`} />
                  <th className={`${TH} text-right`}>The rules</th>
                  <th className={`${TH} text-right`}>Everything equally</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([name, f]) => (
                  <tr key={name} className="border-b border-site-hairline/70">
                    <th scope="row" className={`${TD} text-left font-normal text-site-ink-muted`}>
                      {name}
                    </th>
                    <td className={`${TD} tabular text-right text-site-ink`}>
                      {f(d.strategy_stats)}
                    </td>
                    <td className={`${TD} tabular text-right text-site-ink`}>
                      {f(d.benchmark_stats)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <SourceNote
            source={q.data!.meta.source}
            asOf={q.data!.meta.as_of}
            note={q.data!.meta.note}
            advice
          />
        </>
      )}
    </Panel>
  );
}

function Live() {
  const q = useQuery({
    queryKey: ['trading', 'scorecard'],
    queryFn: ({ signal }) => tradingApi.scorecard(signal),
    staleTime: 10 * 60_000,
  });
  const d = q.data?.data;
  const graded = d?.horizons.filter((h) => h.sources.rules.graded || h.sources.analysts.graded);
  return (
    <Panel
      title="How past views turned out"
      lede="Every view is written down when it is published and cannot be changed. After one and three months it is graded against the average of its group."
    >
      {q.isError ? (
        <Unavailable what="The record" onRetry={() => void q.refetch()} />
      ) : !d ? (
        <SkeletonRows rows={3} />
      ) : !graded?.length ? (
        <p className="text-[15px] leading-relaxed text-site-ink">
          {d.calls
            ? `${d.calls.toLocaleString()} views on record since ${d.since}. None is old enough to grade yet: the first grades appear 22 trading days after a view.`
            : 'No views are on record yet. The first are written when the ranking next updates.'}
        </p>
      ) : (
        <div className="space-y-6">
          {graded.map((h) => (
            <div key={h.horizon}>
              <h3 className="text-[15px] font-semibold text-site-ink">
                After {h.horizon === 21 ? 'one month' : 'three months'}
              </h3>
              {!h.enough && (
                <p className="mt-1 text-[14px] text-site-gold">
                  Too few separate periods so far to tell skill from luck.
                </p>
              )}
              <Grades name="The rules" g={h.sources.rules} />
              <Grades name="The analysts" g={h.sources.analysts} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Grades({ name, g }: { name: string; g: Graded }) {
  const views = Object.entries(g.views) as [View, NonNullable<Graded['views'][View]>][];
  if (!views.length) return null;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[440px] text-[14px]">
        <caption className="pb-1 text-left text-[13.5px] text-site-ink-muted">
          {name}: {g.graded} graded over {g.days} days
          {g.rank_correlation != null &&
            `, rank correlation ${g.rank_correlation.toFixed(2)} (1 is perfect, 0 is chance)`}
        </caption>
        <thead className="border-b border-site-hairline">
          <tr>
            <th className={`${TH} text-left`}>View</th>
            <th className={`${TH} text-right`}>Count</th>
            <th className={`${TH} text-right`}>Beat its group</th>
            <th className={`${TH} text-right`}>Average gap</th>
          </tr>
        </thead>
        <tbody>
          {views.map(([v, r]) => (
            <tr key={v} className="border-b border-site-hairline/70">
              <td className={TD}>{VIEW[v].label}</td>
              <td className={`${TD} tabular text-right`}>{r.count}</td>
              <td className={`${TD} tabular text-right`}>{plain(r.beat_group, 0)}</td>
              <td className={`${TD} tabular text-right`}>{pct(r.average_excess)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Trained() {
  const q = useQuery({
    queryKey: ['trading', 'models'],
    queryFn: ({ signal }) => tradingApi.models(signal),
    staleTime: 60 * 60_000,
  });
  const d = q.data?.data;
  if (!d) return null;
  const f = d.volatility.tested.funds;
  const better = 1 - f.har.qlike / Math.min(f.ewma.qlike, f.last_quarter.qlike);
  const x = d.ranking.excess_per_year;
  return (
    <Panel
      title="Machine learning: what earned its place"
      lede="Models are trained on past years and tested on later ones they never saw. One that does not beat the simple method is not used."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-[18px] p-5 ring-1 ring-site-hairline">
          <h3 className="text-[16px] font-semibold text-site-ink">
            How much a price will swing: in use
          </h3>
          <p className="mt-2 text-[14.5px] leading-relaxed text-site-ink-muted">
            Its forecast score was {plain(better, 0)} better than the best simple method on tests
            since {d.volatility.tested.from}, mostly by being caught out less by sudden jumps. Its
            average miss was about the same. It sets position sizes and option prices for US names.
          </p>
        </div>
        <div className="rounded-[18px] p-5 ring-1 ring-site-hairline">
          <h3 className="text-[16px] font-semibold text-site-ink">Which will do best: not used</h3>
          <p className="mt-2 text-[14.5px] leading-relaxed text-site-ink-muted">
            Over {d.ranking.months} months of tests on {d.ranking.funds} funds, the two trained
            models returned {pct(x.ridge)} and {pct(x.LightGBM)} a year against their group. The
            fixed rules returned {pct(x['fixed rules'])}. So the fixed rules stay.
          </p>
        </div>
      </div>
    </Panel>
  );
}
