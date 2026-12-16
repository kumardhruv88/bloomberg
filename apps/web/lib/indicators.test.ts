import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  INDICATOR_BY_KEY,
  INDICATOR_CATEGORIES,
  INDICATOR_SOURCES,
  INDICATORS,
  formatByUnit,
  getIndicator,
} from './indicators';

const PY = fileURLToPath(
  new URL('../../../py/kuber_core/src/kuber_core/indicators.py', import.meta.url),
);

/**
 * Parse the Python catalog's entries: `_i(key, code, label, unit, category, better?, wb_source?)`,
 * `_imf(key, code, label, unit, better)` and `_bis(key, label)`, resolving module constants such
 * as MONEY. Only calls that start a line inside the tuple are read (not the helper definitions).
 */
function pythonCatalog() {
  const src = readFileSync(PY, 'utf8');
  const consts = Object.fromEntries(
    [...src.matchAll(/^([A-Z_]+) = "([^"]*)"\s*$/gm)].map((m) => [m[1]!, m[2]!]),
  );
  const out: {
    key: string;
    code: string;
    unit: string;
    category: string;
    better: string;
    source: string;
  }[] = [];
  for (const m of src.matchAll(/^[ \t]+_(i|imf|bis)\(([\s\S]*?)\)\s*,[ \t]*(?:#.*)?$/gm)) {
    const args = [...m[2]!.matchAll(/"([^"]*)"|\b(\d+)\b|\b([A-Z_]{2,})\b/g)].map(
      (a) => a[1] ?? a[2] ?? consts[a[3]!] ?? a[3]!,
    );
    if (m[1] === 'bis') {
      const [key] = args;
      out.push({
        key: key!,
        code: key!,
        unit: 'pct',
        category: 'Housing',
        better: 'neutral',
        source: 'BIS',
      });
    } else if (m[1] === 'imf') {
      const [key, code, , unit, better] = args;
      out.push({
        key: key!,
        code: code!,
        unit: unit!,
        category: 'Outlook (IMF)',
        better: better!,
        source: 'IMF',
      });
    } else {
      const [key, code, , unit, category, better = 'neutral', wb = '2'] = args;
      out.push({
        key: key!,
        code: code!,
        unit: unit!,
        category: category!,
        better,
        source: wb === '3' ? 'WGI' : 'WDI',
      });
    }
  }
  return out;
}

describe('indicator catalog integrity', () => {
  it('has unique keys and codes', () => {
    const keys = INDICATORS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    const codes = INDICATORS.map((i) => i.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('gives every indicator a working formatter and complete metadata', () => {
    for (const i of INDICATORS) {
      expect(typeof i.format, i.key).toBe('function');
      expect(i.format(1.5), i.key).not.toBe('—');
      expect(i.format(null), i.key).toBe('—');
      expect(i.label.length, i.key).toBeGreaterThan(0);
      expect(i.short.length, `${i.key} short label`).toBeLessThanOrEqual(15);
      expect(i.description, i.key).toMatch(/\.$/);
      expect(INDICATOR_CATEGORIES, i.key).toContain(i.category);
      expect(INDICATOR_SOURCES[i.source], i.key).toBeDefined();
      expect(['higher', 'lower', 'neutral'], i.key).toContain(i.better);
    }
  });

  it('indexes every indicator by key', () => {
    expect(Object.keys(INDICATOR_BY_KEY)).toHaveLength(INDICATORS.length);
    expect(getIndicator('inflation').better).toBe('lower');
  });

  it('returns a safe placeholder for unknown keys', () => {
    const u = getIndicator('no_such_metric');
    expect(u.label).toBe('no_such_metric');
    expect(u.format(2)).toBe('2.0');
  });

  it('mirrors the Python catalog exactly', () => {
    const py = pythonCatalog();
    expect(py.length).toBeGreaterThan(40);
    expect(INDICATORS.map((i) => i.key)).toEqual(py.map((p) => p.key));
    for (const p of py) {
      const i = getIndicator(p.key);
      expect(i.code, p.key).toBe(p.code);
      expect(i.unit, p.key).toBe(p.unit);
      expect(i.category, p.key).toBe(p.category);
      expect(i.better, p.key).toBe(p.better);
      expect(i.source, p.key).toBe(p.source);
    }
  });
});

describe('formatByUnit', () => {
  it('formats each unit', () => {
    expect(formatByUnit(3.94e12, 'usd')).toBe('$3.94T');
    expect(formatByUnit(2480, 'usd')).toBe('$2,480');
    expect(formatByUnit(4.87, 'pct')).toBe('4.9%');
    expect(formatByUnit(-1.2, 'pct')).toBe('−1.2%');
    expect(formatByUnit(1_438_000_000, 'count')).toBe('1.4B');
    expect(formatByUnit(5321, 'count')).toBe('5,321');
    expect(formatByUnit(72.31, 'years')).toBe('72.3 yrs');
    expect(formatByUnit(0.42, 'score')).toBe('+0.42');
    expect(formatByUnit(-0.18, 'score')).toBe('−0.18');
    expect(formatByUnit(32.8, 'index')).toBe('32.8');
    expect(formatByUnit(7.25, 'months')).toBe('7.3 mo');
    expect(formatByUnit(1.05, 'ratio')).toBe('1.05×');
    expect(formatByUnit(undefined, 'pct')).toBe('—');
  });
});
