'use client';

import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { SiteLineChart } from '@/features/countries/chart';
import { histories, useCountryDetail } from '@/features/countries/data';
import { money } from '@/features/loans/math';
import { useWorldMarkets } from '@/features/site/hooks';
import { cx, Segmented, Select, Skeleton, SourceNote, Unavailable } from '@/features/site/ui';
import { api } from '@/lib/api/client';
import { daysBetween, deflate, invested, type Money, type Series, yearsBefore } from './math';
import { Figure, NumberField, ToolSection } from './shared';

const YEARS = [
  { key: '1', label: '1 year' },
  { key: '3', label: '3 years' },
  { key: '5', label: '5 years' },
  { key: '10', label: '10 years' },
] as const;
type Years = (typeof YEARS)[number]['key'];

const pct = (f: number | null | undefined, d = 1) =>
  f == null || !Number.isFinite(f)
    ? '—'
    : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(d)}%`;

function toSeries(s: { dates: string[]; closes: number[] } | undefined): Series | undefined {
  return s && s.dates.length
    ? { dates: s.dates.map((d) => d.slice(0, 10)), closes: s.closes }
    : undefined;
}

/** The API serves at most 3,650 days; ten years asks for a little more than that. */
const windowDays = (years: number) => Math.min(3650, years * 366 + 10);

export function InvestedTool() {
  const id = useId();
  const markets = useWorldMarkets();
  const funds = useMemo(
    () => (markets.data?.data ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)),
    [markets.data],
  );
  const [ticker, setTicker] = useState('INDA');
  const [years, setYears] = useState<Years>('5');
  const [currency, setCurrency] = useState<Money>('INR');
  const [amount, setAmount] = useState('100000');
  const fund = funds.find((f) => f.ticker === ticker) ?? funds[0];

  const days = windowDays(Number(years));
  const closes = useQuery({
    queryKey: ['tools', 'closes', fund?.ticker, days],
    queryFn: ({ signal }) => api.closes([fund!.ticker], days, signal),
    enabled: !!fund,
    staleTime: 60 * 60_000,
    retry: 1,
  });
  // Fetched on its own, so a missing rupee series can never break the dollar result.
  const fxq = useQuery({
    queryKey: ['tools', 'closes', 'USDINR', days],
    queryFn: ({ signal }) => api.closes(['USDINR'], days, signal),
    enabled: currency === 'INR',
    staleTime: 60 * 60_000,
    retry: 1,
  });
  // Inflation in the investor's home currency, for the "in today's money" figure.
  const home = useCountryDetail(currency === 'INR' ? 'IND' : 'USA');

  const f = useMemo(
    () => toSeries(closes.data?.data.find((s) => s.ticker === fund?.ticker)),
    [closes.data, fund?.ticker],
  );
  const fx = useMemo(() => toSeries(fxq.data?.data[0]), [fxq.data]);
  const lastDate = f?.dates.at(-1);
  const startIso = lastDate ? yearsBefore(lastDate, Number(years)) : null;
  // The fund must have existed at the start; allow two weeks for holidays and the 10-year cap.
  const tooYoung = !!(f && startIso && daysBetween(startIso, f.dates[0]!) > 14);
  const result = useMemo(
    () =>
      f && startIso && !tooYoung
        ? invested({ amount: Number(amount), money: currency, fund: f, usdinr: fx, startIso })
        : null,
    [f, fx, startIso, tooYoung, amount, currency],
  );
  const fxLoading = currency === 'INR' && fxq.isPending;

  const inflation = useMemo(() => {
    const h = histories(home.data?.data).inflation;
    const out: Record<number, number> = {};
    h?.years.forEach((y, i) => (out[y] = h.values[i]!));
    return out;
  }, [home.data]);
  const real =
    result && home.data
      ? deflate(
          result.value,
          inflation,
          Number(result.startDate.slice(0, 4)),
          Number(result.endDate.slice(0, 4)),
        )
      : null;

  const lines = useMemo(
    () =>
      result
        ? [
            {
              name: 'Value',
              color: '#16884a',
              points: result.path.map((p) => ({ time: p.date, value: p.value })),
            },
          ]
        : [],
    [result],
  );
  const fmt = useMemo(() => (v: number) => money(v, currency), [currency]);

  return (
    <ToolSection
      id="invested"
      title="What if I had invested?"
      lede="Pick a country’s stock market fund, an amount and a start date, and see what it would be worth now. Rupee amounts are converted at the exchange rate on both days, so the currency’s move is included."
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="grid content-start gap-4 rounded-card border border-site-hairline bg-white p-5 shadow-soft-md sm:p-7">
          <Select
            label="Country fund"
            value={fund?.ticker ?? ticker}
            onChange={(e) => setTicker(e.target.value)}
            disabled={!funds.length}
            options={
              funds.length
                ? funds.map((m) => ({ value: m.ticker, label: `${m.name} (${m.ticker})` }))
                : [{ value: ticker, label: markets.isPending ? 'Loading funds' : 'No funds' }]
            }
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">Invest in</span>
            <Segmented
              label="Currency invested"
              size="sm"
              value={currency}
              onChange={(c) => {
                setCurrency(c);
                setAmount(c === 'INR' ? '100000' : '1000');
              }}
              options={[
                { key: 'INR', label: 'Rupees' },
                { key: 'USD', label: 'Dollars' },
              ]}
            />
          </div>
          <NumberField
            id={`${id}-a`}
            label={`Amount (${currency === 'INR' ? '₹' : '$'})`}
            value={amount}
            onChange={setAmount}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-site-ink-muted">How long ago</span>
            <Segmented
              label="How long ago"
              size="sm"
              value={years}
              onChange={setYears}
              options={YEARS}
            />
          </div>
        </div>

        <div className="rounded-card border border-site-hairline bg-white p-5 shadow-soft-md sm:p-7">
          {markets.isError || closes.isError ? (
            <Unavailable
              what="Fund prices"
              onRetry={() => void (markets.isError ? markets.refetch() : closes.refetch())}
            />
          ) : markets.isPending || closes.isPending || fxLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-12 w-60" style={{ borderRadius: 10 }} />
              <Skeleton className="h-[260px] w-full" style={{ borderRadius: 18 }} />
            </div>
          ) : tooYoung && f ? (
            <p className="text-[14.5px] leading-relaxed text-site-ink-muted">
              KUBER’s prices for {fund?.ticker} start on {f.dates[0]}, less than {years} years ago.
              Try a shorter period.
            </p>
          ) : !result ? (
            <p className="text-[14.5px] leading-relaxed text-site-ink-muted">
              {!(Number(amount) > 0)
                ? 'Enter an amount above zero.'
                : currency === 'INR'
                  ? 'The rupee exchange rate for the start date is missing, so the rupee result cannot be worked out. Try dollars.'
                  : 'Not enough prices for this fund and period.'}
            </p>
          ) : (
            <div aria-live="polite">
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                <Figure
                  big
                  className="sm:col-span-2"
                  label={`Worth on ${result.endDate}`}
                  value={
                    <span className={result.multiple >= 1 ? 'text-site-leaf' : 'text-site-coral'}>
                      {money(result.value, currency)}
                    </span>
                  }
                  foot={`from ${money(Number(amount), currency)} on ${result.startDate}`}
                />
                <Figure
                  label="Change"
                  value={pct(result.multiple - 1)}
                  foot={`${result.multiple.toFixed(2)} times the money`}
                />
                <Figure
                  label="A year, on average"
                  value={result.cagr == null ? '—' : pct(result.cagr)}
                  foot="compound growth"
                />
              </div>
              <div className="mt-5">
                <SiteLineChart lines={lines} format={fmt} height={260} />
              </div>
              <dl className="mt-5 grid gap-4 border-t border-site-hairline pt-5 sm:grid-cols-3">
                <Figure
                  label="Worst fall on the way"
                  value={<span className="text-site-coral">{pct(result.maxDrawdown)}</span>}
                  foot="from a previous high"
                />
                <Figure
                  label={currency === 'INR' ? 'Where it came from' : `${fund?.ticker} in dollars`}
                  value={pct(result.fundReturnUsd)}
                  foot={
                    result.dollarMove == null
                      ? 'the fund’s price change'
                      : `the fund in dollars, and the dollar ${pct(result.dollarMove)} against the rupee`
                  }
                />
                <Figure
                  label={`In ${result.startDate.slice(0, 4)} money`}
                  value={real ? money(real.real, currency) : '—'}
                  foot={
                    real
                      ? real.missing.length
                        ? `after ${currency === 'INR' ? 'Indian' : 'US'} inflation; ${real.missing.join(', ')} not yet published`
                        : `after ${currency === 'INR' ? 'Indian' : 'US'} inflation`
                      : 'inflation data is loading'
                  }
                />
              </dl>
            </div>
          )}
        </div>
      </div>
      <SourceNote
        className={cx('mt-5')}
        source="KUBER price store: US-listed country funds and the USD/INR reference rate, daily closes; inflation from the World Bank"
        asOf={lastDate ?? null}
        note="Price return only: dividends, taxes, brokerage and the cost of converting money are not included, and past returns say nothing certain about future ones"
        advice
      />
    </ToolSection>
  );
}
