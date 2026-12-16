'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api, ApiError, type ApiCountry, type ApiCountryDetail } from '@/lib/api/client';
import { siteApi } from '@/lib/api/site';
import type { CountryRecord, History } from './score';

const MIN = 60_000;

export type CountriesPayload = Awaited<ReturnType<typeof api.countries>>;

/**
 * Every country with the latest value of every indicator. Shares its cache key with the
 * homepage; falls back to the list endpoint (fewer indicators) if `keys=all` is not live.
 */
export function useCountriesAll() {
  return useQuery({
    queryKey: ['site', 'countries-all'],
    queryFn: async ({ signal }): Promise<CountriesPayload> => {
      try {
        return await siteApi.countriesAll(signal);
      } catch {
        return await api.countries(signal);
      }
    },
    staleTime: 60 * MIN,
  });
}

export function toRecord(c: ApiCountry): CountryRecord {
  const values: CountryRecord['values'] = {};
  const years: NonNullable<CountryRecord['years']> = {};
  for (const [k, v] of Object.entries(c.latest ?? {})) {
    values[k] = v.value;
    years[k] = v.year;
  }
  return {
    iso3: c.iso3,
    name: c.name,
    region: c.region,
    income_level: c.income_level,
    values,
    years,
  };
}

/** Countries plus scorer-ready records, memoised. */
export function useCountryRecords() {
  const q = useCountriesAll();
  const countries = useMemo(() => q.data?.data ?? [], [q.data]);
  const records = useMemo(() => countries.map(toRecord), [countries]);
  const byIso3 = useMemo(() => new Map(countries.map((c) => [c.iso3, c])), [countries]);
  /** distinct indicator keys present in the payload */
  const keys = useMemo(() => {
    const s = new Set<string>();
    countries.forEach((c) => Object.keys(c.latest ?? {}).forEach((k) => s.add(k)));
    return s;
  }, [countries]);
  return { ...q, countries, records, byIso3, keys, meta: q.data?.meta };
}

export function useCountryDetail(code: string) {
  return useQuery({
    queryKey: ['countries', 'detail', code.toUpperCase()],
    queryFn: ({ signal }) => api.country(code, signal),
    staleTime: 60 * MIN,
    retry: (n, err) => n < 1 && !(err instanceof Error && /not found/i.test(err.message)),
  });
}

export function useCountryLive(code: string | undefined) {
  return useQuery({
    queryKey: ['countries', 'live', code],
    queryFn: ({ signal }) => siteApi.countryLive(code!, signal),
    enabled: !!code,
    staleTime: 5 * MIN,
    retry: 0,
  });
}

export function useWiki(code: string | undefined) {
  return useQuery({
    queryKey: ['countries', 'wiki', code],
    queryFn: ({ signal }) => siteApi.wiki(code!, signal),
    enabled: !!code,
    staleTime: 24 * 60 * MIN,
    retry: 0,
  });
}

/** Series of a detail payload keyed by indicator, as scorer histories. */
export function histories(detail: ApiCountryDetail | undefined): Record<string, History> {
  const out: Record<string, History> = {};
  detail?.series.forEach((s) => {
    const years: number[] = [];
    const values: number[] = [];
    s.years.forEach((y, i) => {
      const v = s.values[i];
      if (v != null && Number.isFinite(v)) {
        years.push(y);
        values.push(v);
      }
    });
    out[s.key] = { years, values };
  });
  return out;
}

/**
 * Merge the detail payload's latest values into a list record (the list endpoint may carry
 * only a subset of indicators until `keys=all` is live).
 */
export function enrichRecord(
  rec: CountryRecord | undefined,
  detail: ApiCountryDetail,
): CountryRecord {
  const base: CountryRecord = rec ?? {
    iso3: detail.iso3,
    name: detail.name,
    region: detail.region,
    income_level: detail.income_level,
    values: {},
    years: {},
  };
  const values = { ...base.values };
  const years = { ...(base.years ?? {}) };
  for (const [k, h] of Object.entries(histories(detail))) {
    if (h.values.length === 0) continue;
    if (values[k] == null) {
      values[k] = h.values.at(-1)!;
      years[k] = h.years.at(-1)!;
    }
  }
  return { ...base, values, years };
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

const notFound = (err: unknown) => err instanceof ApiError && err.status === 404;

/** IMF WEO history and projections. */
export function useCountryOutlook(code: string | undefined) {
  return useQuery({
    queryKey: ['countries', 'outlook', code],
    queryFn: ({ signal }) => siteApi.countryOutlook(code!, signal),
    enabled: !!code,
    staleTime: 6 * 60 * MIN,
    retry: (n, err) => n < 1 && !notFound(err),
  });
}

/** BIS house prices; a 404 means BIS has no index for the country (not an error to show). */
export function useCountryHousing(code: string | undefined) {
  return useQuery({
    queryKey: ['countries', 'housing', code],
    queryFn: ({ signal }) => siteApi.countryHousing(code!, signal),
    enabled: !!code,
    staleTime: 6 * 60 * MIN,
    retry: (n, err) => n < 1 && !notFound(err),
  });
}

/** UN Comtrade partners and products (a cold request takes 10–30 s; the API caches 30 days). */
export function useCountryTrade(code: string | undefined) {
  return useQuery({
    queryKey: ['countries', 'trade', code],
    queryFn: ({ signal }) => siteApi.countryTrade(code!, signal),
    enabled: !!code,
    staleTime: 24 * 60 * MIN,
    retry: (n, err) => n < 1 && !notFound(err),
  });
}

/** The US 30-year mortgage rate, from the rates board. */
export function useUsMortgage(enabled: boolean) {
  return useQuery({
    queryKey: ['rates', 'board'],
    queryFn: ({ signal }) => siteApi.rates(signal),
    enabled,
    staleTime: 60 * MIN,
    retry: 0,
    select: (d) => d.data.us_mortgage_30y,
  });
}

export { notFound as isNotFound };
