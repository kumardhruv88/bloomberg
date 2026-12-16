import { describe, expect, it } from 'vitest';
import { INDICATOR_BY_KEY } from '@/lib/indicators';
import {
  activePreset,
  applyScreen,
  decodeState,
  domainFor,
  EMPTY_STATE,
  encodeState,
  fromSlider,
  funnel,
  missingCount,
  niceStep,
  passes,
  PRESETS,
  presetState,
  quantile,
  type ScreenCountry,
  type ScreenState,
  sliderValue,
  sortCountries,
  toCsv,
} from './filters';

const C = (
  iso3: string,
  name: string,
  values: ScreenCountry['values'],
  region = 'South Asia',
  income_level = 'Lower middle income',
): ScreenCountry => ({ iso3, name, region, income_level, values });

const WORLD: ScreenCountry[] = [
  C('IND', 'India', { gdp_growth: 7.6, inflation: 2.4, gdp: 3.9e12 }),
  C('VNM', 'Viet Nam', { gdp_growth: 6.5, inflation: 3.6, gdp: 4.3e11 }, 'East Asia & Pacific'),
  C(
    'USA',
    'United States',
    { gdp_growth: 2.8, inflation: 2.9, gdp: 2.9e13 },
    'North America',
    'High income',
  ),
  C(
    'ARG',
    'Argentina',
    { gdp_growth: -1.7, inflation: 219.9, gdp: 6.3e11 },
    'Latin America & Caribbean',
    'Upper middle income',
  ),
  C('CIV', "Côte d'Ivoire", { gdp_growth: 6.0 }, 'Sub-Saharan Africa'),
];

const state = (s: Partial<ScreenState>): ScreenState => ({ ...EMPTY_STATE, ...s });

describe('niceStep and quantile', () => {
  it('rounds to 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(0.13)).toBe(0.1);
    expect(niceStep(0.3)).toBe(0.2);
    expect(niceStep(4)).toBe(5);
    expect(niceStep(80)).toBe(100);
    expect(niceStep(0)).toBe(1);
  });
  it('interpolates quantiles', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([0, 10], 0.25)).toBe(2.5);
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });
});

describe('domainFor', () => {
  it('trims outliers to the 2nd–98th percentile on a nice grid', () => {
    const values = [...Array.from({ length: 98 }, (_, i) => i / 10), 500, 900];
    const d = domainFor(values)!;
    expect(d.min).toBe(0);
    expect(d.max).toBeLessThan(500);
    expect(d.count).toBe(100);
    expect(Number.isInteger(Math.round(d.max / d.step))).toBe(true);
  });
  it('handles a single value and no data', () => {
    expect(domainFor([3, 3])).toMatchObject({ min: 3 });
    expect(domainFor([null, undefined])).toBeNull();
  });
});

describe('sliders map to open-ended filters', () => {
  const d = { min: -5, max: 15, step: 0.5, count: 10 };
  it('opens a side when the thumb sits at the edge', () => {
    expect(fromSlider('gdp_growth', [-5, 15], d)).toEqual({
      key: 'gdp_growth',
      lo: null,
      hi: null,
    });
    expect(fromSlider('gdp_growth', [5, 15], d)).toEqual({ key: 'gdp_growth', lo: 5, hi: null });
    expect(sliderValue({ key: 'gdp_growth', lo: null, hi: 4 }, d)).toEqual([-5, 4]);
  });
});

describe('matching', () => {
  it('applies range filters inclusively and drops missing data', () => {
    expect(passes(WORLD[0]!, { key: 'gdp_growth', lo: 7.6, hi: null })).toBe(true);
    expect(passes(WORLD[4]!, { key: 'inflation', lo: null, hi: 5 })).toBe(false);
    expect(passes(WORLD[4]!, { key: 'inflation', lo: null, hi: null })).toBe(true);
  });
  it('combines filters, groups and accent-insensitive search', () => {
    const s = state({
      filters: [
        { key: 'gdp_growth', lo: 4, hi: null },
        { key: 'inflation', lo: null, hi: 5 },
      ],
    });
    expect(applyScreen(WORLD, s).map((c) => c.iso3)).toEqual(['IND', 'VNM']);
    expect(applyScreen(WORLD, { ...s, regions: ['South Asia'] }).map((c) => c.iso3)).toEqual([
      'IND',
    ]);
    expect(applyScreen(WORLD, state({ q: 'cote' })).map((c) => c.iso3)).toEqual(['CIV']);
    expect(applyScreen(WORLD, state({ q: 'usa' })).map((c) => c.iso3)).toEqual(['USA']);
  });
  it('builds the funnel step by step', () => {
    const s = state({
      incomes: ['Lower middle income'],
      filters: [
        { key: 'gdp_growth', lo: 4, hi: null },
        { key: 'inflation', lo: null, hi: 3 },
      ],
    });
    const f = funnel(WORLD, s, (k) => INDICATOR_BY_KEY[k]!.short);
    expect(f.map((x) => x.count)).toEqual([5, 3, 3, 1]);
    expect(f[1]!.label).toBe('Income group');
    expect(missingCount(WORLD, 'inflation')).toBe(1);
  });
});

describe('sortCountries', () => {
  it('sorts by value with missing values last, either direction', () => {
    const desc = sortCountries(WORLD, { key: 'inflation', dir: 'desc' }).map((c) => c.iso3);
    expect(desc).toEqual(['ARG', 'VNM', 'USA', 'IND', 'CIV']);
    const asc = sortCountries(WORLD, { key: 'inflation', dir: 'asc' }).map((c) => c.iso3);
    expect(asc.at(-1)).toBe('CIV');
    expect(sortCountries(WORLD, { key: 'name', dir: 'asc' })[0]!.iso3).toBe('ARG');
  });
});

describe('URL state', () => {
  it('round-trips', () => {
    const s = state({
      filters: [
        { key: 'gdp_growth', lo: 5, hi: null },
        { key: 'inflation', lo: null, hi: 4.5 },
        { key: 'govt_debt', lo: 10, hi: 60 },
      ],
      regions: ['South Asia', 'East Asia & Pacific'],
      incomes: ['High income'],
      sort: { key: 'inflation', dir: 'asc' },
      view: 'map',
      q: 'in',
    });
    const p = encodeState(s);
    expect(p.get('f')).toBe('gdp_growth:5~,inflation:~4.5,govt_debt:10~60');
    expect(p.get('r')).toBe('SA,EAP');
    expect(decodeState(new URLSearchParams(p.toString()))).toEqual(s);
  });
  it('keeps the default state out of the URL', () => {
    expect(encodeState(EMPTY_STATE).toString()).toBe('');
  });
  it('drops unknown, duplicate and malformed parts and orders bounds', () => {
    const s = decodeState(
      new URLSearchParams(
        'f=nope:1~2,gdp_growth:x~2,inflation:9~3,inflation:1~2&r=ZZ,sa&s=-bogus&v=globe',
      ),
    );
    expect(s.filters).toEqual([{ key: 'inflation', lo: 3, hi: 9 }]);
    expect(s.regions).toEqual(['South Asia']);
    expect(s.sort).toEqual(EMPTY_STATE.sort);
    expect(s.view).toBe('table');
  });
});

describe('toCsv', () => {
  it('writes raw values and escapes text', () => {
    const csv = toCsv([WORLD[4]!, WORLD[0]!], [{ key: 'gdp_growth', label: 'GDP growth (%)' }]);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('Country,ISO3,Region,Income group,GDP growth (%)');
    expect(lines[1]).toBe("Côte d'Ivoire,CIV,Sub-Saharan Africa,Lower middle income,6");
    expect(lines[2]).toBe('India,IND,South Asia,Lower middle income,7.6');
    expect(toCsv([C('X', 'A, "B"', {})], [])).toContain('"A, ""B"""');
  });
});

describe('presets', () => {
  it('only use metrics from the catalog', () => {
    for (const p of PRESETS) {
      for (const f of p.filters) expect(INDICATOR_BY_KEY[f.key], `${p.id}:${f.key}`).toBeDefined();
      expect(INDICATOR_BY_KEY[p.sort.key], p.id).toBeDefined();
    }
  });
  it('are recognised once applied, and survive the URL', () => {
    for (const p of PRESETS) {
      const s = presetState(p, 'cards');
      expect(activePreset(s)).toBe(p.id);
      expect(activePreset(decodeState(encodeState(s)))).toBe(p.id);
    }
    expect(activePreset(EMPTY_STATE)).toBeNull();
  });
});
