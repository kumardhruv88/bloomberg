/** FRED series, FRED search and the economic calendar (services/api/.../routers/fred.py). */

import { get, type Envelope } from './client';

export type FredUnits = 'lin' | 'chg' | 'ch1' | 'pch' | 'pc1' | 'pca' | 'log';

export interface ApiFredSeries {
  id: string;
  title: string;
  units: string;
  frequency: string;
  seasonal_adjustment: string | null;
  last_updated: string | null;
  notes: string | null;
  dates: string[];
  values: number[];
}

export interface ApiFredHit {
  id: string;
  title: string;
  units: string;
  frequency: string;
  observation_end: string | null;
  popularity: number | null;
}

export interface ApiEconomicRelease {
  date: string;
  release_id: number;
  name: string;
  /** 1 low · 2 medium · 3 high */
  importance: 1 | 2 | 3;
  headline: {
    series_id: string;
    units: FredUnits;
    label: string;
    unit: string;
    date: string;
    value: number;
    previous: number | null;
  } | null;
}

export const macroApi = {
  fredSeries: (id: string, units: FredUnits = 'lin', signal?: AbortSignal) =>
    get<Envelope<ApiFredSeries>>(`/fred/series/${encodeURIComponent(id)}`, { units }, signal),

  fredSearch: (q: string, signal?: AbortSignal) =>
    get<Envelope<ApiFredHit[]>>('/fred/search', { q }, signal),

  economicCalendar: (
    params: { from?: string; to?: string; min_importance?: number },
    signal?: AbortSignal,
  ) => get<Envelope<ApiEconomicRelease[]>>('/calendar/economic', params, signal),
};
