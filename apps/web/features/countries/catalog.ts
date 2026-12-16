/**
 * Country indicator catalog for the countries feature. The metadata now lives in the client-wide
 * catalog (lib/indicators.ts, mirrored from py/kuber_core/src/kuber_core/indicators.py); this
 * module adapts it to the shape the countries views already use (`blurb`, `formatIndicator`).
 */
import {
  INDICATOR_CATEGORIES,
  INDICATORS as CATALOG,
  formatByUnit,
  getIndicator,
  type Indicator,
  type IndicatorBetter,
  type IndicatorUnit,
} from '@/lib/indicators';

export type Unit = IndicatorUnit;
export type Better = IndicatorBetter;

export interface IndicatorDef extends Indicator {
  /** One plain-language line explaining what the number means for a person. */
  blurb: string;
}

const withBlurb = (i: Indicator): IndicatorDef => ({ ...i, blurb: i.description });

export const INDICATORS: IndicatorDef[] = CATALOG.map(withBlurb);

export const BY_KEY: Record<string, IndicatorDef> = Object.fromEntries(
  INDICATORS.map((i) => [i.key, i]),
);

export const CATEGORIES: string[] = INDICATOR_CATEGORIES.filter((c) =>
  INDICATORS.some((i) => i.category === c),
);

export function indicator(key: string): IndicatorDef {
  return BY_KEY[key] ?? withBlurb(getIndicator(key));
}

export function formatIndicator(v: number | null | undefined, unit: string): string {
  return formatByUnit(v, unit);
}

export const fmtKey = (key: string) => (v: number) => formatIndicator(v, indicator(key).unit);

/** Ordinal suffix: 1st, 2nd, 3rd, 4th, 11th… */
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

export const flagUrl = (iso2: string, w: 40 | 80 | 160 | 320 = 160) =>
  `https://flagcdn.com/w${w}/${iso2.toLowerCase()}.png`;

/** World Bank regions shortened for chips. */
export const REGION_SHORT: Record<string, string> = {
  'East Asia & Pacific': 'East Asia & Pacific',
  'Europe & Central Asia': 'Europe & Central Asia',
  'Latin America & Caribbean': 'Latin America',
  'Middle East, North Africa, Afghanistan & Pakistan': 'Middle East & N. Africa',
  'Middle East & North Africa': 'Middle East & N. Africa',
  'North America': 'North America',
  'South Asia': 'South Asia',
  'Sub-Saharan Africa': 'Sub-Saharan Africa',
};
export const regionShort = (r: string | null | undefined) => (r ? (REGION_SHORT[r] ?? r) : '—');

export const INCOME_ORDER = [
  'High income',
  'Upper middle income',
  'Lower middle income',
  'Low income',
];

export const SOURCE_WB = 'World Bank WDI and Worldwide Governance Indicators';
