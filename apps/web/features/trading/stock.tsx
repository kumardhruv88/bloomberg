'use client';

import { AreaChart } from '@/features/site/area-chart';
import { Button, Change, Segmented, Skeleton, SkeletonRows, SourceNote } from '@/features/site/ui';
import { tradingApi, type Signal } from '@/lib/api/trading';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AnalysisView } from './analysis-view';
import {
  errorText,
  Fact,
  money,
  NumberField,
  Panel,
  pct,
  Score,
  SymbolSearch,
  ViewPill,
} from './parts';
import { Ticket } from './ticket';
import type { Go } from './trading-view';

type Risk = 'conservative' | 'moderate' | 'aggressive';
const EXAMPLES = ['AAPL US', 'NVDA US', 'RELIANCE IN', 'BHARTIARTL IN', 'EWJ US', 'BTCUSD'];

export function Stock({ symbol, go }: { symbol: string | null; go: Go }) {
  const pick = (s: string) => go({ tab: 'stock', symbol: s });
  return (
    <div className="space-y-6">
      <Panel>
        <SymbolSearch onPick={pick} />
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-site-ink-muted">
          Try
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => pick(e)}
              className="min-h-[32px] rounded-full bg-white px-3 text-site-ink ring-1 ring-site-hairline hover:ring-site-ink"
            >
              {e}
            </button>
          ))}
        </p>
      </Panel>
      {symbol && <Detail key={symbol} symbol={symbol} go={go} />}
    </div>
  );
}

function Detail({ symbol, go }: { symbol: string; go: Go }) {
  const [account, setAccount] = useState('100000');
  const [debounced, setDebounced] = useState(100_000);
  const [risk, setRisk] = useState<Risk>('moderate');
  useEffect(() => {
    const t = setTimeout(() => Number(account) > 0 && setDebounced(Number(account)), 400);
    return () => clearTimeout(t);
  }, [account]);
  const q = useQuery({
    queryKey: ['trading', 'signal', symbol, debounced, risk],
    queryFn: ({ signal }) => tradingApi.signal(symbol, debounced, risk, signal),
    staleTime: 60_000,
    placeholderData: (old) => old,
    retry: 0,
  });
  const s = q.data?.data;
  const isIndia = symbol.endsWith(' IN');
  return (
    <>
      {q.isError ? (
        <Panel title={symbol}>
          <p role="alert" className="text-[15px] text-site-ink">
            {errorText(q.error, 'KUBER has no price signal for this.')}
          </p>
          <Button variant="white" size="sm" className="mt-3" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </Panel>
      ) : !s ? (
        <Panel title={symbol}>
          <Skeleton className="h-[220px]" style={{ borderRadius: 14 }} />
          <div className="mt-4">
            <SkeletonRows rows={3} />
          </div>
        </Panel>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Price s={s} source={q.data!.meta.source} />
          <div className="space-y-6">
            {s.view && (
              <Panel title="How much to risk">
                <div className="space-y-3">
                  <NumberField
                    label={`Account size (${s.currency})`}
                    value={account}
                    onChange={setAccount}
                  />
                  <Segmented
                    label="Risk"
                    size="sm"
                    value={risk}
                    onChange={setRisk}
                    options={[
                      { key: 'conservative', label: 'Low' },
                      { key: 'moderate', label: 'Medium' },
                      { key: 'aggressive', label: 'High' },
                    ]}
                  />
                </div>
                {s.plan ? (
                  <>
                    <dl className="mt-4 grid grid-cols-2 gap-4">
                      <Fact
                        label="Position"
                        value={s.plan.quantity.toLocaleString('en-US', {
                          maximumFractionDigits: 4,
                        })}
                        foot={`${money(s.plan.value, s.currency)}, ${pct(s.plan.weight)} of the account`.replace(
                          '+',
                          '',
                        )}
                      />
                      <Fact label="Stop" value={money(s.plan.stop, s.currency)} />
                      <Fact
                        label="Loss at the stop"
                        value={money(s.plan.loss_at_stop, s.currency)}
                      />
                      <Fact
                        label="Set by"
                        value={<span className="text-[14px]">{s.plan.limited_by}</span>}
                      />
                    </dl>
                    <p className="mt-3 text-[12.5px] leading-relaxed text-site-ink-muted">
                      A size calculation, not a suggestion to buy. A price can jump past a stop, so
                      the loss can be larger.
                    </p>
                  </>
                ) : (
                  <p className="mt-3 text-[14px] text-site-ink-muted">
                    There is not enough price history to size a position.
                  </p>
                )}
              </Panel>
            )}
            <Panel>
              {isIndia ? (
                <p className="text-[14px] leading-relaxed text-site-ink-muted">
                  Practice orders in Indian shares are switched off: SEBI has warned about apps that
                  simulate trading in them. You can still study the company below.
                </p>
              ) : (
                <Ticket
                  symbol={s.symbol}
                  currency={s.currency}
                  price={s.price}
                  suggested={s.plan?.quantity}
                />
              )}
              {(symbol.endsWith(' US') || isIndia) && (
                <Button
                  variant="ghost"
                  size="sm"
                  block
                  className="mt-3"
                  onClick={() => go({ tab: 'options', symbol })}
                >
                  See its options
                </Button>
              )}
            </Panel>
          </div>
        </div>
      )}
      <AnalysisView target={{ symbol }} title={s?.name ?? symbol} currency={s?.currency ?? 'USD'} />
    </>
  );
}

function Price({ s, source }: { s: Signal; source: string | null }) {
  const parts = Object.entries(s.contributions).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const widest = Math.max(...parts.map(([, v]) => Math.abs(v)), 0.01);
  return (
    <Panel className="self-start">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] text-site-ink-muted">{s.symbol}</p>
          <h2 className="font-serif text-[28px] leading-tight text-site-ink">{s.name}</h2>
          <p className="tabular mt-2 text-[24px] text-site-ink">{money(s.price, s.currency)}</p>
          <p className="text-[13px] text-site-ink-muted">
            {s.price_is_live ? 'Live price' : `Close on ${s.last_close_date}`}
            {s.lagged && ', delayed on purpose for Indian shares'}
            {' · '}
            <Change fraction={s.raw.trend_return} decimals={1} /> in a year
          </p>
        </div>
        <div className="text-right">
          <ViewPill view={s.view} />
          <p className="mt-2 text-[13px] text-site-ink-muted">Score</p>
          <Score value={s.score} />
          {s.ranked_against > 0 && (
            <p className="mt-1 text-[12.5px] text-site-ink-muted">
              Against {s.ranked_against} in {s.group_label}
            </p>
          )}
        </div>
      </div>
      <div className="mt-5">
        <AreaChart
          dates={s.dates}
          values={s.closes}
          color="--site-tide"
          height={230}
          label={`${s.name} over the past year, from ${money(s.closes[0], s.currency)} to ${money(s.closes.at(-1), s.currency)}`}
        />
      </div>
      {s.cautions.length > 0 && (
        <ul className="mt-4 space-y-1.5 rounded-[14px] bg-site-gold-soft px-4 py-3 text-[14px] text-site-ink">
          {s.cautions.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Fact
          label="Expected swings"
          value={pct(s.volatility).replace('+', '')}
          foot={s.volatility_method === 'trained model' ? 'a year, trained model' : 'a year'}
        />
        <Fact label="Worst fall, one year" value={pct(-s.max_drawdown_1y)} />
        <Fact label="200-day average" value={money(s.sma200, s.currency)} />
        <Fact
          label="RSI, 14 days"
          value={s.rsi14 == null ? '—' : Math.round(s.rsi14)}
          foot="over 70 is stretched"
        />
      </dl>
      <h3 className="mt-6 text-[15px] font-semibold text-site-ink">What makes up the score</h3>
      <ul className="mt-3 space-y-2">
        {parts.map(([k, v]) => (
          <li
            key={k}
            className="grid grid-cols-[minmax(0,1fr)_120px_44px] items-center gap-3 text-[14px]"
          >
            <span className="truncate text-site-ink-muted">{s.factor_labels[k] ?? k}</span>
            <span aria-hidden className="relative h-2 rounded-full bg-site-tint">
              <span className="absolute inset-y-0 left-1/2 w-px bg-site-ink-faint" />
              <span
                className={`absolute inset-y-0 rounded-full ${v >= 0 ? 'left-1/2 bg-site-leaf' : 'right-1/2 bg-site-coral'}`}
                style={{ width: `${(Math.abs(v) / widest) * 50}%` }}
              />
            </span>
            <span className="tabular text-right text-site-ink">
              {v > 0 ? '+' : v < 0 ? '−' : ''}
              {Math.abs(v).toFixed(2)}
            </span>
          </li>
        ))}
      </ul>
      <SourceNote source={source ?? 'KUBER'} asOf={s.last_close_date} advice />
    </Panel>
  );
}
