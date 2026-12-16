import { describe, expect, it } from 'vitest';
import {
  newsHref,
  normalizeCountry,
  normalizeQuery,
  parseFilters,
  serializeFilters,
  toNewsRequest,
} from './filters';

describe('toNewsRequest', () => {
  it('defaults to top stories everywhere', () => {
    expect(toNewsRequest({ topic: 'top', q: '' })).toEqual({ category: 'top' });
  });

  it('passes plain categories and the country through', () => {
    expect(toNewsRequest({ country: 'IN', topic: 'business', q: '' })).toEqual({
      country: 'in',
      category: 'business',
    });
  });

  it('maps Economy to business + q=economy', () => {
    expect(toNewsRequest({ topic: 'economy', q: '' })).toEqual({
      category: 'business',
      q: 'economy',
    });
  });

  it('maps AI to technology + quoted phrase', () => {
    expect(toNewsRequest({ country: 'us', topic: 'ai', q: '' })).toEqual({
      country: 'us',
      category: 'technology',
      q: '"artificial intelligence"',
    });
  });

  it('combines a topic query with the reader search', () => {
    expect(toNewsRequest({ topic: 'economy', q: '  rate   cut ' })).toEqual({
      category: 'business',
      q: 'economy AND rate cut',
    });
  });

  it('searches every section when the topic is Top', () => {
    expect(toNewsRequest({ topic: 'top', q: 'rupee' })).toEqual({ q: 'rupee' });
  });

  it('ignores searches shorter than 3 characters', () => {
    expect(toNewsRequest({ topic: 'science', q: 'ai' })).toEqual({ category: 'science' });
  });

  it('drops invalid countries and caps q at 100 characters', () => {
    const req = toNewsRequest({ country: 'india', topic: 'world', q: 'x'.repeat(150) });
    expect(req.country).toBeUndefined();
    expect(req.q).toHaveLength(100);
  });

  it('falls back to top for an unknown topic', () => {
    // @ts-expect-error — runtime guard
    expect(toNewsRequest({ topic: 'sports', q: '' })).toEqual({ category: 'top' });
  });
});

describe('URL params', () => {
  it('parses and validates', () => {
    const p = new URLSearchParams('country=GB&category=ai&q=chips');
    expect(parseFilters(p)).toEqual({ country: 'gb', topic: 'ai', q: 'chips' });
    expect(parseFilters(new URLSearchParams('category=nope&country=123'))).toEqual({
      country: undefined,
      topic: 'top',
      q: '',
    });
  });

  it('serialises without defaults and round-trips', () => {
    expect(serializeFilters({ topic: 'top', q: '' })).toBe('');
    const f = { country: 'jp', topic: 'economy' as const, q: 'yen' };
    expect(serializeFilters(f)).toBe('country=jp&category=economy&q=yen');
    expect(parseFilters(new URLSearchParams(serializeFilters(f)))).toEqual(f);
  });

  it('builds hrefs', () => {
    expect(newsHref({})).toBe('/news');
    expect(newsHref({ country: 'de' })).toBe('/news?country=de');
  });
});

describe('normalisers', () => {
  it('normalizeCountry', () => {
    expect(normalizeCountry(' AE ')).toBe('ae');
    expect(normalizeCountry('usa')).toBeUndefined();
    expect(normalizeCountry(null)).toBeUndefined();
  });
  it('normalizeQuery', () => {
    expect(normalizeQuery('  oil  prices ')).toBe('oil prices');
    expect(normalizeQuery('ab')).toBe('');
  });
});
