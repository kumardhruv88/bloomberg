'use client';

import {
  terminalApi,
  type CalendarUniverse,
  type MarketNewsTopic,
  type NewsTopic,
} from '@/lib/api/terminal';
import { useQuery } from '@tanstack/react-query';
import { isCompanyCovered } from './company';
import { useDataMode } from './mode';
import type { SecurityInfo } from './source';

function useLive() {
  return useDataMode((s) => s.mode) === 'live';
}

/** Whether company data can be requested for this security, and why not. */
export function useCompanyAvailability(info: SecurityInfo | null | undefined) {
  const mode = useDataMode((s) => s.mode);
  const live = mode === 'live';
  const covered = !!info && isCompanyCovered(info);
  let reason: string | null = null;
  if (!live)
    reason =
      mode === null
        ? 'Connecting to the KUBER API…'
        : 'Company data comes from Finnhub through the KUBER API, which is offline. Start the API or set SET → Market data to Auto.';
  else if (info && !covered)
    reason = `${info.display} is not covered: company data (Finnhub free tier) covers US-listed stocks and ETFs. Indian company data is on the roadmap.`;
  return { live, covered, enabled: live && covered, reason };
}

export function useCompanyNews(info: SecurityInfo | null | undefined, days: number) {
  const { enabled } = useCompanyAvailability(info);
  return useQuery({
    queryKey: ['company-news', info?.id, days],
    queryFn: ({ signal }) => terminalApi.companyNews(info!.id, days, signal),
    enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
  });
}

export function useEarnings(info: SecurityInfo | null | undefined) {
  const { enabled } = useCompanyAvailability(info);
  return useQuery({
    queryKey: ['earnings', info?.id],
    queryFn: ({ signal }) => terminalApi.earnings(info!.id, signal),
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useEarningsCalendar(from: string, to: string, universe: CalendarUniverse) {
  const live = useLive();
  return useQuery({
    queryKey: ['earnings-calendar', from, to, universe],
    queryFn: ({ signal }) => terminalApi.earningsCalendar({ from, to, universe }, signal),
    enabled: live,
    staleTime: 30 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useIpoCalendar(from: string, to: string) {
  const live = useLive();
  return useQuery({
    queryKey: ['ipo-calendar', from, to],
    queryFn: ({ signal }) => terminalApi.ipoCalendar({ from, to }, signal),
    enabled: live,
    staleTime: 60 * 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useInsiders(info: SecurityInfo | null | undefined) {
  const { enabled } = useCompanyAvailability(info);
  return useQuery({
    queryKey: ['insiders', info?.id],
    queryFn: ({ signal }) => terminalApi.insiders(info!.id, signal),
    enabled,
    staleTime: 60 * 60_000,
  });
}

export function useAnalysts(info: SecurityInfo | null | undefined) {
  const { enabled } = useCompanyAvailability(info);
  return useQuery({
    queryKey: ['analysts', info?.id],
    queryFn: ({ signal }) => terminalApi.analysts(info!.id, signal),
    enabled,
    staleTime: 6 * 60 * 60_000,
  });
}

export function useMetrics(info: SecurityInfo | null | undefined) {
  const { enabled } = useCompanyAvailability(info);
  return useQuery({
    queryKey: ['metrics', info?.id],
    queryFn: ({ signal }) => terminalApi.metrics(info!.id, signal),
    enabled,
    staleTime: 6 * 60 * 60_000,
  });
}

export function usePeers(info: SecurityInfo | null | undefined, limit = 10) {
  const { enabled } = useCompanyAvailability(info);
  return useQuery({
    queryKey: ['peers', info?.id, limit],
    queryFn: ({ signal }) => terminalApi.peers(info!.id, limit, signal),
    enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });
}

/** Headlines from NewsData (country / topic / search). */
export function useNews(
  params: { country?: string; category?: NewsTopic; q?: string },
  enabled = true,
) {
  const live = useLive();
  return useQuery({
    queryKey: ['news', params.country ?? '', params.category ?? '', params.q ?? ''],
    queryFn: ({ signal }) => terminalApi.news(params, signal),
    enabled: live && enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
    placeholderData: (prev) => prev,
  });
}

/** Market headlines from Finnhub by category. */
export function useMarketNews(category: MarketNewsTopic, enabled = true) {
  const live = useLive();
  return useQuery({
    queryKey: ['market-news', category],
    queryFn: ({ signal }) => terminalApi.marketNews(category, signal),
    enabled: live && enabled,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
}
