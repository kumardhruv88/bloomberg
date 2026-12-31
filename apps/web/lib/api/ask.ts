/** Ask KUBER: POST /v1/ask (services/api/src/kuber_api/routers/ask.py). */

import { fetchAwake } from './wake';
import { API_BASE, ApiError, type Envelope } from './client';
import type { AiTrace } from './trace';

export interface AskTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AskContext {
  security?: string;
  function?: string;
  page?: string;
}

export interface AskCitation {
  id: string;
  tool: string;
  label: string;
  source: string | null;
  as_of: string | null;
  /** Terminal command that shows the cited data, e.g. "TCS IN GP". */
  command: string | null;
  /** A page to read the source itself: a filing or a news article. */
  url?: string | null;
}

export interface AskAction {
  command: string;
  label: string;
}

export interface AskAnswer {
  answer: string;
  citations: AskCitation[];
  actions: AskAction[];
  /** Figures in the answer that could not be matched to KUBER data. */
  unsupported: string[];
  notes: string[];
  provider: string;
  model: string;
  tool_calls: number;
  /** How the answer was made: steps, timings and tokens (no question or answer text). */
  trace?: AiTrace | null;
}

export async function ask(
  question: string,
  history: AskTurn[] = [],
  context?: AskContext,
  signal?: AbortSignal,
): Promise<Envelope<AskAnswer>> {
  const res = await fetchAwake(API_BASE, `${API_BASE}/ask`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ question, history, context }),
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const problem = (await res.json()) as { detail?: unknown; title?: string };
      detail = typeof problem.detail === 'string' ? problem.detail : (problem.title ?? detail);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as Envelope<AskAnswer>;
}
