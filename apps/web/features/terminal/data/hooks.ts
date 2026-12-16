'use client';

import type { SecurityRef } from '@kuber/core';
import { api, type FinancialPeriod } from '@/lib/api/client';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useDataMode } from './mode';
import {
  deriveQuote,
  sourceFor,
  type DataSource,
  type MoversQuery,
  type SecurityInfo,
} from './source';

export function useSource(): DataSource | null {
  const mode = useDataMode((s) => s.mode);
  return mode ? sourceFor(mode) : null;
}

export function useSecurity(ref: SecurityRef | undefined) {
  const source = useSource();
  return useQuery({
    queryKey: ['resolve', source?.mode, ref?.ticker, ref?.market, ref?.assetClass],
    queryFn: () => source!.resolve(ref!),
    enabled: !!source && !!ref,
    staleTime: 60 * 60_000,
  });
}

export function useBars(info: SecurityInfo | null | undefined, limit = 1000) {
  const source = useSource();
  return useQuery({
    queryKey: ['bars', source?.mode, info?.id, limit],
    queryFn: () => source!.bars(info!, limit),
    enabled: !!source && !!info,
    staleTime: 5 * 60_000,
  });
}

export function useSearch(query: string) {
  const source = useSource();
  const q = query.trim();
  return useQuery({
    queryKey: ['search', source?.mode, q.toUpperCase()],
    queryFn: () => source!.search(q, 8),
    enabled: !!source && q.length > 0,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
}

/** Everything a single-security view needs: resolved info, daily series and derived quote. */
export function useSecurityData(ref: SecurityRef | undefined) {
  const security = useSecurity(ref);
  const series = useBars(security.data);
  const quote = useMemo(() => (series.data ? deriveQuote(series.data.bars) : null), [series.data]);
  return {
    info: security.data ?? null,
    series: series.data ?? null,
    quote,
    isLoading: security.isLoading || (security.data != null && series.isLoading),
    notFound: security.isSuccess && security.data === null,
    error: security.error ?? series.error,
  };
}

/** Monitor rows for a fixed symbol list (watchlists, index monitor, ticker tape). */
export function useMonitor(symbols: readonly string[]) {
  const source = useSource();
  return useQuery({
    queryKey: ['monitor', source?.mode, symbols.join(',')],
    queryFn: () => source!.monitor([...symbols]),
    enabled: !!source && symbols.length > 0,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
  });
}

export function useMovers(query: MoversQuery) {
  const source = useSource();
  return useQuery({
    queryKey: ['movers', source?.mode, query.market, query.sort, query.limit, query.minValue],
    queryFn: () => source!.movers(query),
    enabled: !!source,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
}

// ── Fundamentals (SEC EDGAR via the KUBER API; live mode only) ────────────────

/** Fundamentals exist for SEC filers when the live API is in use. */
export function useFundamentalsAvailable(info: SecurityInfo | null | undefined) {
  const mode = useDataMode((s) => s.mode);
  return { live: mode === 'live', filer: !!info?.cik, enabled: mode === 'live' && !!info?.cik };
}

export function useProfile(info: SecurityInfo | null | undefined) {
  const { enabled } = useFundamentalsAvailable(info);
  return useQuery({
    queryKey: ['profile', info?.id],
    queryFn: () => api.profile(info!.id),
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useFinancials(
  info: SecurityInfo | null | undefined,
  period: FinancialPeriod,
  limit: number,
) {
  const { enabled } = useFundamentalsAvailable(info);
  return useQuery({
    queryKey: ['financials', info?.id, period, limit],
    queryFn: () => api.financials(info!.id, period, limit),
    enabled,
    staleTime: 60 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useManagement(info: SecurityInfo | null | undefined) {
  const { enabled } = useFundamentalsAvailable(info);
  return useQuery({
    queryKey: ['management', info?.id],
    queryFn: () => api.management(info!.id),
    enabled,
    staleTime: 6 * 60 * 60_000,
  });
}

export function useDividends(info: SecurityInfo | null | undefined) {
  const { enabled } = useFundamentalsAvailable(info);
  return useQuery({
    queryKey: ['dividends', info?.id],
    queryFn: () => api.dividends(info!.id),
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useFilings(info: SecurityInfo | null | undefined) {
  const { enabled } = useFundamentalsAvailable(info);
  return useQuery({
    queryKey: ['filings', info?.id],
    queryFn: () => api.filings(info!.id),
    enabled,
    staleTime: 30 * 60_000,
  });
}

// ── Analytics (live API) ──────────────────────────────────────────────────────

/** Daily closes for up to 20 symbols over `days` calendar days (live mode only). */
export function useCloses(symbols: readonly string[], days: number) {
  const mode = useDataMode((s) => s.mode);
  return useQuery({
    queryKey: ['closes', symbols.join(','), days],
    queryFn: () => api.closes([...symbols], days),
    enabled: mode === 'live' && symbols.length > 0,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useStatus() {
  const mode = useDataMode((s) => s.mode);
  return useQuery({
    queryKey: ['status'],
    queryFn: () => api.status(),
    enabled: mode === 'live',
    refetchInterval: 60_000,
  });
}

// ── Crypto, commodities, countries (live API) ─────────────────────────────────

function useLive() {
  return useDataMode((s) => s.mode) === 'live';
}

export function useCrypto() {
  const live = useLive();
  return useQuery({
    queryKey: ['crypto'],
    queryFn: () => api.crypto(),
    enabled: live,
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });
}

export function useCommodities() {
  const live = useLive();
  return useQuery({
    queryKey: ['commodities'],
    queryFn: () => api.commodities(),
    enabled: live,
    refetchInterval: 10 * 60_000,
    staleTime: 5 * 60_000,
  });
}

export function useCountries() {
  const live = useLive();
  return useQuery({
    queryKey: ['countries'],
    queryFn: () => api.countries(),
    enabled: live,
    staleTime: 60 * 60_000,
  });
}

export function useCountry(code: string | null) {
  const live = useLive();
  return useQuery({
    queryKey: ['country', code],
    queryFn: () => api.country(code!),
    enabled: live && !!code,
    staleTime: 60 * 60_000,
  });
}

/** Per-security screening snapshot for a market (one request feeds EQS, SECT and IMAP). */
export function useSnapshot(market: string) {
  const live = useLive();
  return useQuery({
    queryKey: ['snapshot', market],
    queryFn: () => api.snapshot(market),
    enabled: live,
    staleTime: 15 * 60_000,
  });
}
