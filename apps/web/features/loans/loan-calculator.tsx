'use client';

import { useId, useState } from 'react';
import { cx } from '@/features/site/ui';
import { cleanNumber, emi, money } from './math';

export const LOAN_YEARS = ['5', '10', '15', '20', '25', '30'] as const;

/**
 * Loan (EMI) calculator on a forest card. The rate starts at `suggestedRate` and the amount at
 * `defaultAmount`; remount with a new `key` when the country (currency) changes.
 */
export function LoanCalculator({
  currency,
  defaultAmount,
  suggestedRate,
  rateSource,
}: {
  currency: string;
  defaultAmount: number;
  suggestedRate: number;
  rateSource: string;
}) {
  const id = useId();
  const [amount, setAmount] = useState(String(defaultAmount));
  const [rate, setRate] = useState<string | null>(null);
  const [years, setYears] = useState<(typeof LOAN_YEARS)[number]>('20');
  const r = rate ?? String(suggestedRate);
  const res = emi(Number(amount), Number(r), Number(years));
  const field =
    'tabular min-h-[44px] w-full rounded-[12px] bg-white/10 px-3.5 text-[15px] text-white ring-1 ring-white/15 outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-site-leaf-bright';
  return (
    <div className="bg-forest relative overflow-hidden rounded-card p-6 text-white shadow-card sm:p-7">
      <h3 className="font-serif text-[24px] leading-tight">Loan calculator</h3>
      <p className="mt-1 text-[13px] leading-relaxed text-white/60">
        Rate starts at {rateSource}. Banks price each loan differently, so treat this as a guide.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-a`} className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-[12.5px] text-white/70">Amount ({currency})</span>
          <input
            id={`${id}-a`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(cleanNumber(e.target.value))}
            className={field}
          />
        </label>
        <label htmlFor={`${id}-r`} className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-white/70">Interest rate (% a year)</span>
          <input
            id={`${id}-r`}
            inputMode="decimal"
            value={r}
            onChange={(e) => setRate(cleanNumber(e.target.value, 6))}
            className={field}
          />
        </label>
        <label htmlFor={`${id}-y`} className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-white/70">Term</span>
          <select
            id={`${id}-y`}
            value={years}
            onChange={(e) => setYears(e.target.value as (typeof LOAN_YEARS)[number])}
            className={cx(field, 'cursor-pointer appearance-none')}
          >
            {LOAN_YEARS.map((y) => (
              <option key={y} value={y} className="text-site-ink">
                {y} years
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-6 border-t border-white/12 pt-5" aria-live="polite">
        {res ? (
          <>
            <p className="text-[13px] text-white/60">Monthly payment</p>
            <p className="tabular font-serif text-[40px] leading-none">
              {money(res.monthly, currency)}
            </p>
            <p className="mt-3 text-[13px] text-white/70">
              Total interest {money(res.totalInterest, currency)} over {years} years; you repay{' '}
              {money(res.totalPaid, currency)} in all.
            </p>
          </>
        ) : (
          <p className="text-[14px] text-white/70">
            Enter an amount above zero and a rate to see the payment.
          </p>
        )}
      </div>
    </div>
  );
}
