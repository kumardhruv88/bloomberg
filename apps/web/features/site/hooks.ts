'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { siteApi, type MarketNewsCategory } from '@/lib/api/site';

const MIN = 60_000;

/** Every country with every indicator; falls back to the list keys if keys=all is not live. */
export function useCountriesAll() {
  return useQuery({
    queryKey: ['site', 'countries-all'],
    queryFn: async ({ signal }) => {
      try {
        return await siteApi.countriesAll(signal);
      } catch {
        return await api.countries(signal);
      }
    },
    staleTime: 60 * MIN,
  });
}

export function useWorldMarkets() {
  return useQuery({
    queryKey: ['site', 'world-markets'],
    queryFn: ({ signal }) => siteApi.worldMarkets(signal),
    staleTime: 5 * MIN,
    retry: 0,
  });
}

export function useCrypto() {
  return useQuery({
    queryKey: ['site', 'crypto'],
    queryFn: ({ signal }) => api.crypto(signal),
    staleTime: 2 * MIN,
    refetchInterval: 2 * MIN,
  });
}

export function useCommodities() {
  return useQuery({
    queryKey: ['site', 'commodities'],
    queryFn: ({ signal }) => api.commodities(signal),
    staleTime: 5 * MIN,
  });
}

export const FX_PAIRS = [
  'USDINR',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'USDCNY',
  'AUDUSD',
  'USDCAD',
  'USDCHF',
] as const;

/** FX pairs with daily change, from the monitor endpoint (ECB reference rates). */
export function useFxMonitor() {
  return useQuery({
    queryKey: ['site', 'fx-monitor'],
    queryFn: ({ signal }) => api.monitor([...FX_PAIRS], signal),
    staleTime: 10 * MIN,
  });
}

export function useFx(base = 'USD') {
  return useQuery({
    queryKey: ['site', 'fx', base],
    queryFn: ({ signal }) => siteApi.fx(base, signal),
    staleTime: 30 * MIN,
    retry: 0,
  });
}

export function useMarketNews(category: MarketNewsCategory = 'general') {
  return useQuery({
    queryKey: ['site', 'market-news', category],
    queryFn: ({ signal }) => siteApi.marketNews(category, signal),
    staleTime: 10 * MIN,
    retry: 0,
  });
}
