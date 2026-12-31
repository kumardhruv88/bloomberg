import type { Analysis, AnalysisEvent } from '@/lib/api/trading';

/** Progress of one analysis, folded from the event stream. Pure, so it is tested alone. */

export type StepStatus = 'waiting' | 'working' | 'done' | 'failed';

export interface AnalysisRun {
  sources: { label: string; status: 'reading' | 'read' | 'missing' }[];
  desks: Record<string, StepStatus>;
  lead: StepStatus;
  result: Analysis | null;
  error: string | null;
}

export const DESKS = [
  { key: 'business', name: 'Business', area: 'What it sells, output and demand' },
  { key: 'rivals', name: 'Rivals', area: 'Competitors, share and value' },
  { key: 'finances', name: 'Finances', area: 'Growth, margins, debt and results' },
  { key: 'world', name: 'World', area: 'Economy, politics and rules' },
] as const;

export const newRun = (): AnalysisRun => ({
  sources: [],
  desks: {},
  lead: 'waiting',
  result: null,
  error: null,
});

const TOOL_NAMES: Record<string, string> = {
  get_country: 'Economic data',
  get_country_outlook: 'IMF forecasts',
  get_company: 'Company profile and ratios',
  get_financials: 'SEC financial statements',
  get_earnings: 'Earnings history',
  get_peers: 'Peer companies',
  get_company_news: 'Company news',
};

export function reduceRun(run: AnalysisRun, e: AnalysisEvent): AnalysisRun {
  switch (e.event) {
    case 'source': {
      const name = TOOL_NAMES[e.data.tool];
      const label = name ? `${name}: ${e.data.label}` : `Web search: ${e.data.label}`;
      const known = run.sources.some((s) => s.label === label);
      return {
        ...run,
        sources: known
          ? run.sources.map((s) => (s.label === label ? { label, status: e.data.status } : s))
          : [...run.sources, { label, status: e.data.status }],
      };
    }
    case 'desk': {
      const status = e.data.status === 'thinking' ? 'working' : e.data.status;
      return { ...run, desks: { ...run.desks, [e.data.desk]: status } };
    }
    case 'stage':
      return { ...run, lead: 'working' };
    case 'result':
      return { ...run, lead: 'done', result: e.data };
    case 'error':
      return { ...run, error: e.data.message };
    case 'done':
      // The stream closed without an answer: say so instead of spinning for ever.
      return run.result || run.error ? run : { ...run, error: 'The analysis stopped early.' };
  }
}
