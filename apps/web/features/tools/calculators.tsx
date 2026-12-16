'use client';

import { useId, useMemo, useState } from 'react';
import { LoanCalculator } from '@/features/loans/loan-calculator';
import { affordability, BAND_TEXT, money, niceAmount } from '@/features/loans/math';
import { equivalent } from '@/features/rankings/rank';
import { useFx } from '@/features/site/hooks';
import { cx, Select, Skeleton, SourceNote, Unavailable } from '@/features/site/ui';
import { getIndicator } from '@/lib/indicators';
import { convert, localDefault } from './math';
import {
  CountrySelect,
  Figure,
  latest,
  NumberField,
  ToolSection,
  useCountryChoices,
  useLocalMoney,
} from './shared';

const CARD = 'rounded-card border border-site-hairline bg-white p-5 shadow-soft-md sm:p-7';
const pct1 = (f: number) => `${(f * 100).toFixed(1)}%`;

/** Money to two decimals, for conversions where cents matter. */
function moneyFine(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(v);
  } catch {
    return `${currency} ${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
}

// ── loan ──────────────────────────────────────────────────────────────────────

export function LoanTool() {
  const c = useCountryChoices('lending_rate');
  const [iso3, setIso3] = useState('IND');
  const country = c.byIso3.get(iso3);
  const local = useLocalMoney(iso3);
  const rate = latest(country, 'lending_rate');
  const year = country?.latest?.lending_rate?.year;
  return (
    <ToolSection
      id="loan"
      title="Loan and EMI"
      lede="The monthly payment on a fixed-rate loan, starting from the country’s average bank lending rate. Change the rate to the one your bank quotes."
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className={cx(CARD, 'self-start')}>
          <CountrySelect label="Country" value={iso3} onChange={setIso3} options={c.options} />
          {country && (
            <p className="mt-4 text-[13.5px] leading-relaxed text-site-ink-muted">
              Average bank lending rate in {country.name}:{' '}
              <span className="tabular font-semibold text-site-ink">
                {rate == null ? 'not reported' : getIndicator('lending_rate').format(rate)}
              </span>
              {year ? ` (${year})` : ''}.
            </p>
          )}
          {local.fallback && (
            <p className="mt-3 text-[12.5px] text-site-ink-faint">
              This country’s currency could not be loaded, so amounts are in US dollars.
            </p>
          )}
        </div>
        {!local.ready || c.isPending ? (
          <Skeleton className="min-h-[420px] w-full" style={{ borderRadius: 28 }} />
        ) : (
          <LoanCalculator
            key={`${iso3}-${local.code}`}
            currency={local.code}
            defaultAmount={niceAmount(100_000 * local.perUsd)}
            suggestedRate={Math.round((rate ?? 8) * 100) / 100}
            rateSource={
              rate == null
                ? 'a placeholder 8%, as this country reports no lending rate'
                : `${country?.name ?? 'the country'}’s average bank lending rate`
            }
          />
        )}
      </div>
      <SourceNote
        className="mt-5"
        source="KUBER calculation; lending rates from the World Bank"
        href="https://data.worldbank.org/indicator/FR.INR.LEND"
        note="Fixed rate, monthly payments, no fees or taxes"
        advice
      />
    </ToolSection>
  );
}

// ── property affordability ────────────────────────────────────────────────────

export function AffordTool() {
  const c = useCountryChoices();
  const [iso3, setIso3] = useState('IND');
  const local = useLocalMoney(iso3);
  return (
    <ToolSection
      id="afford"
      title="Can I afford this home?"
      lede="Put in a price, a deposit and your household income to see the monthly payment, its share of income and the price in years of income. Starting values are sized to the country’s average income."
    >
      <div className={cx(CARD, 'mb-5 max-w-md')}>
        <CountrySelect label="Country" value={iso3} onChange={setIso3} options={c.options} />
      </div>
      {!local.ready || c.isPending ? (
        <Skeleton className="h-[320px] w-full" style={{ borderRadius: 28 }} />
      ) : (
        <AffordForm
          key={`${iso3}-${local.code}`}
          currency={local.code}
          perUsd={local.perUsd}
          gdpPerHead={latest(c.byIso3.get(iso3), 'gdp_per_capita')}
          rate={latest(c.byIso3.get(iso3), 'lending_rate')}
        />
      )}
      <SourceNote
        className="mt-5"
        source="KUBER calculation"
        note="The 30% and 40% lines are common lender rules of thumb for housing costs against gross income. Taxes, insurance and fees are not included"
        advice
      />
    </ToolSection>
  );
}

function AffordForm({
  currency,
  perUsd,
  gdpPerHead,
  rate: suggested,
}: {
  currency: string;
  perUsd: number;
  gdpPerHead: number | null;
  rate: number | null;
}) {
  const id = useId();
  const income0 = localDefault(gdpPerHead, perUsd, 2.5);
  const [price, setPrice] = useState(String(niceAmount(income0 * 5)));
  const [income, setIncome] = useState(String(income0));
  const [down, setDown] = useState('20');
  const [rate, setRate] = useState(String(Math.round((suggested ?? 8) * 100) / 100));
  const [years, setYears] = useState('20');
  const r = affordability({
    price: Number(price),
    downPct: Number(down),
    annualIncome: Number(income),
    ratePct: Number(rate),
    years: Number(years),
  });
  const tone =
    r?.band === 'comfortable'
      ? 'text-site-leaf'
      : r?.band === 'stretched'
        ? 'text-[#a07a12]'
        : 'text-site-coral';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
      <div className={cx(CARD, 'grid gap-4 sm:grid-cols-2')}>
        <div className="sm:col-span-2">
          <NumberField
            id={`${id}-p`}
            label={`Home price (${currency})`}
            value={price}
            onChange={setPrice}
          />
        </div>
        <div className="sm:col-span-2">
          <NumberField
            id={`${id}-i`}
            label={`Household income a year, before tax (${currency})`}
            value={income}
            onChange={setIncome}
          />
        </div>
        <NumberField id={`${id}-d`} label="Deposit" value={down} onChange={setDown} suffix="%" />
        <NumberField
          id={`${id}-r`}
          label="Interest rate"
          value={rate}
          onChange={setRate}
          suffix="% a year"
        />
        <Select
          label="Years to repay"
          value={years}
          onChange={(e) => setYears(e.target.value)}
          options={['10', '15', '20', '25', '30'].map((y) => ({ value: y, label: `${y} years` }))}
        />
      </div>
      <div className={cx(CARD, 'flex flex-col justify-between gap-6')} aria-live="polite">
        {r ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Figure
                big
                label="Monthly payment"
                value={money(r.monthly, currency)}
                foot={`on a loan of ${money(r.loan, currency)}`}
              />
              <Figure
                big
                label="Share of monthly income"
                value={<span className={tone}>{pct1(r.share)}</span>}
                foot={BAND_TEXT[r.band]}
              />
              <Figure
                label="Price in years of income"
                value={`${r.priceToIncome.toFixed(1)} years`}
                foot="Many lenders become wary above about 5"
              />
              <Figure
                label="Interest over the whole loan"
                value={money(r.totalInterest, currency)}
              />
            </div>
            <div>
              <div className="relative h-2.5 overflow-hidden rounded-full bg-site-tint" aria-hidden>
                <span className="absolute inset-y-0 left-[30%] w-px bg-site-ink/30" />
                <span className="absolute inset-y-0 left-[40%] w-px bg-site-ink/30" />
                <span
                  className={cx(
                    'absolute inset-y-0 left-0 rounded-full',
                    r.band === 'comfortable'
                      ? 'bg-site-leaf'
                      : r.band === 'stretched'
                        ? 'bg-[#c9a227]'
                        : 'bg-site-coral',
                  )}
                  style={{ width: `${Math.min(100, r.share * 100)}%` }}
                />
              </div>
              <p className="mt-1.5 flex justify-between text-[11.5px] text-site-ink-faint">
                <span>0%</span>
                <span>30% and 40% of income marked</span>
                <span>100%</span>
              </p>
            </div>
          </>
        ) : (
          <p className="text-[14.5px] text-site-ink-muted">
            Enter a price, an income above zero and a deposit under 100% to see the result.
          </p>
        )}
      </div>
    </div>
  );
}

// ── salary equivalence ────────────────────────────────────────────────────────

export function SalaryTool() {
  const c = useCountryChoices('price_level');
  const [from, setFrom] = useState('IND');
  const [to, setTo] = useState('DEU');
  const fromMoney = useLocalMoney(from);
  const toMoney = useLocalMoney(to);
  const [amount, setAmount] = useState('1200000');
  const id = useId();
  const pl = (iso3: string) => latest(c.byIso3.get(iso3), 'price_level');
  const name = (iso3: string) => c.byIso3.get(iso3)?.name ?? iso3;
  const usd = Number(amount) / fromMoney.perUsd;
  const needUsd = equivalent(usd, pl(from), pl(to));
  const ready = fromMoney.ready && toMoney.ready;

  return (
    <ToolSection
      id="salary"
      title="What salary would I need there?"
      lede="Enter what you earn now in your own currency, and see what you would need in another country to live the same way, judged by each country’s general price level."
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <div className={cx(CARD, 'grid gap-4 sm:grid-cols-2')}>
          <CountrySelect label="I live in" value={from} onChange={setFrom} options={c.options} />
          <CountrySelect label="I might move to" value={to} onChange={setTo} options={c.options} />
          <div className="sm:col-span-2">
            <NumberField
              id={`${id}-s`}
              label={`My salary a year (${fromMoney.code})`}
              value={amount}
              onChange={setAmount}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              // Carry the answer across, so the swap reads the same sum the other way round.
              if (needUsd != null && usd > 0)
                setAmount(String(Math.round(needUsd * toMoney.perUsd)));
              setFrom(to);
              setTo(from);
            }}
            className="justify-self-start text-[13.5px] font-medium text-site-tide underline decoration-site-tide/30 underline-offset-4 hover:decoration-site-tide sm:col-span-2"
          >
            Swap the two countries
          </button>
        </div>
        <div className={CARD} aria-live="polite">
          {!ready ? (
            <Skeleton className="h-40 w-full" style={{ borderRadius: 16 }} />
          ) : needUsd == null || !(usd > 0) ? (
            <p className="text-[14.5px] text-site-ink-muted">
              Enter a salary above zero. Both countries need a published price level, which most do.
            </p>
          ) : (
            <div className="grid gap-5">
              <Figure
                big
                label={`You would need, in ${name(to)}`}
                value={money(needUsd * toMoney.perUsd, toMoney.code)}
                foot={
                  toMoney.code === 'USD'
                    ? 'a year'
                    : `a year, about ${money(needUsd, 'USD')} at today’s exchange rate`
                }
              />
              <p className="text-[14px] leading-relaxed text-site-ink-muted">
                Prices in {name(to)} run at{' '}
                <span className="tabular font-semibold text-site-ink">{Math.round(pl(to)!)}</span>{' '}
                against{' '}
                <span className="tabular font-semibold text-site-ink">{Math.round(pl(from)!)}</span>{' '}
                in {name(from)} (United States = 100). So {money(Number(amount), fromMoney.code)} in{' '}
                {name(from)} buys about what {money(needUsd * toMoney.perUsd, toMoney.code)} buys in{' '}
                {name(to)}.
              </p>
            </div>
          )}
        </div>
      </div>
      <SourceNote
        className="mt-5"
        source="World Bank price level ratio (PPP conversion factor over the market exchange rate)"
        href="https://data.worldbank.org/indicator/PA.NUS.PPPC.RF"
        note="A whole-economy average: rent in big cities, school fees and taxes can differ a lot from it"
      />
    </ToolSection>
  );
}

// ── currency converter ────────────────────────────────────────────────────────

const COMMON = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY', 'CNY', 'AUD', 'CAD', 'CHF'];

export function ConverterTool() {
  const q = useFx('USD');
  const id = useId();
  const [amount, setAmount] = useState('1000');
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('INR');
  const rates = useMemo(() => q.data?.data.rates ?? {}, [q.data]);
  const options = useMemo(() => {
    const names =
      typeof Intl !== 'undefined' && 'DisplayNames' in Intl
        ? new Intl.DisplayNames(['en'], { type: 'currency' })
        : null;
    const codes = [...new Set(['USD', ...Object.keys(rates)])].filter((c) => /^[A-Z]{3}$/.test(c));
    const label = (c: string) => `${c}, ${names?.of(c) ?? c}`;
    const common = COMMON.filter((c) => codes.includes(c));
    const rest = codes.filter((c) => !common.includes(c)).sort();
    return [
      { group: 'Common', options: common.map((c) => ({ value: c, label: label(c) })) },
      { group: 'All currencies', options: rest.map((c) => ({ value: c, label: label(c) })) },
    ];
  }, [rates]);
  const out = convert(Number(amount), from, to, rates);
  const unit = convert(1, from, to, rates);

  return (
    <ToolSection
      id="convert"
      title="Currency converter"
      lede="Convert between about 160 currencies at today’s reference rates."
    >
      {q.isError ? (
        <Unavailable what="Exchange rates" onRetry={() => void q.refetch()} />
      ) : (
        <div className={cx(CARD, 'grid items-end gap-4 md:grid-cols-[1fr_1fr_auto_1fr]')}>
          <NumberField id={`${id}-a`} label="Amount" value={amount} onChange={setAmount} />
          <Select
            label="From"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            options={options}
            disabled={q.isPending}
          />
          <button
            type="button"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            aria-label="Swap currencies"
            className="mb-0.5 grid size-11 place-items-center self-end rounded-full ring-1 ring-site-hairline transition-colors hover:bg-site-tint focus-visible:outline-2 focus-visible:outline-site-tide"
          >
            <svg viewBox="0 0 16 16" className="size-4 text-site-ink" aria-hidden>
              <path
                d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <Select
            label="To"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            options={options}
            disabled={q.isPending}
          />
          <div className="border-t border-site-hairline pt-4 md:col-span-4" aria-live="polite">
            {q.isPending ? (
              <Skeleton className="h-10 w-64" style={{ borderRadius: 10 }} />
            ) : out == null ? (
              <p className="text-[14.5px] text-site-ink-muted">
                Enter an amount; one of these currencies has no rate today.
              </p>
            ) : (
              <>
                <p className="tabular font-serif text-[34px] leading-tight text-site-ink">
                  {moneyFine(out, to)}
                </p>
                <p className="mt-1 text-[13px] text-site-ink-muted">
                  1 {from} = {unit!.toLocaleString('en-US', { maximumSignificantDigits: 6 })} {to}
                </p>
              </>
            )}
          </div>
        </div>
      )}
      <SourceNote
        className="mt-5"
        source="Reference exchange rates"
        asOf={q.data?.data.as_of?.slice(0, 10) ?? null}
        note="Banks, cards and transfer services add a margin, often 1% to 3%"
      />
    </ToolSection>
  );
}
