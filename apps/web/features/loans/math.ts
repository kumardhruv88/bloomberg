/**
 * Loan and affordability maths shared by the country profile, /housing and /rates.
 * Pure; unit-tested in math.test.ts. Rates are in percent a year (8.5 = 8.5%).
 */

import { emi, type LoanResult } from '@/features/countries/pillars-math';

export { emi, type LoanResult };

/** Currency amount with no decimals; falls back to "CODE 1,234" for unknown codes. */
export function money(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(v);
  } catch {
    return `${currency} ${Math.round(v).toLocaleString('en-US')}`;
  }
}

/** Round to two significant digits, for a friendly default amount. */
export function niceAmount(v: number): number {
  if (!(v > 0) || !Number.isFinite(v)) return 100_000;
  const p = 10 ** (Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

/** A user-typed number: digits and one dot; anything else is dropped. */
export function cleanNumber(raw: string, maxLen = 14): string {
  const s = raw.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  const one = dot < 0 ? s : s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  return one.slice(0, maxLen);
}

export type AffordBand = 'comfortable' | 'stretched' | 'hard';

export interface Affordability {
  loan: number;
  monthly: number;
  /** Monthly payment as a share of monthly gross income (0.3 = 30%). */
  share: number;
  /** House price in years of gross income. */
  priceToIncome: number;
  totalInterest: number;
  band: AffordBand;
}

/**
 * What a home would cost to buy with a loan, against a household income.
 * The 30% and 40% thresholds are the common lender rules of thumb for housing costs.
 */
export function affordability({
  price,
  downPct,
  annualIncome,
  ratePct,
  years,
}: {
  price: number;
  downPct: number;
  annualIncome: number;
  ratePct: number;
  years: number;
}): Affordability | null {
  if (!(price > 0) || !(annualIncome > 0) || !(downPct >= 0) || downPct >= 100) return null;
  const loan = price * (1 - downPct / 100);
  const r = emi(loan, ratePct, years);
  if (!r) return null;
  const share = (r.monthly * 12) / annualIncome;
  return {
    loan,
    monthly: r.monthly,
    share,
    priceToIncome: price / annualIncome,
    totalInterest: r.totalInterest,
    band: share <= 0.3 ? 'comfortable' : share <= 0.4 ? 'stretched' : 'hard',
  };
}

export const BAND_TEXT: Record<AffordBand, string> = {
  comfortable: 'Within the usual guide of 30% of income',
  stretched: 'Stretched: between 30% and 40% of income',
  hard: 'Hard to afford: over 40% of income',
};
