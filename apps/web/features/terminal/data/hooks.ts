'use client';

import type { SecurityRef } from '@kuber/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useDataMode } from './mode';
import { deriveQuote, sourceFor, type DataSource, type SecurityInfo } from './source';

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
