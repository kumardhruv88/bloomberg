/**
 * KUBER advisor: POST /v1/advisor (services/api/src/kuber_api/routers/advisor.py).
 *
 * The response is a server-sent event stream: note? -> plan -> (agent | tool)* -> report | error
 * -> trace -> done. EventSource cannot POST, so the stream is read from fetch and parsed here.
 */

import { fetchAwake } from './wake';
import type { AskCitation } from './ask';
import { API_BASE, ApiError } from './client';
import type { AiTrace } from './trace';

export type Risk = 'conservative' | 'moderate' | 'growth' | 'aggressive';
export type Role = 'market' | 'fundamentals' | 'macro' | 'news' | 'portfolio' | 'planner';
export type Stance = 'positive' | 'neutral' | 'cautious' | 'negative' | 'not_applicable';

export interface AdvisorProfile {
  age?: number | null;
  horizon_years?: number | null;
  risk?: Risk | null;
  goal?: string | null;
  monthly_investment?: number | null;
  currency?: string;
  country?: string;
}

export interface AdvisorHolding {
  symbol: string;
  quantity: number;
  cost?: number | null;
}

export interface AdvisorRequest {
  question: string;
  profile?: AdvisorProfile | null;
  holdings?: AdvisorHolding[];
  base?: 'INR' | 'USD';
}

export interface ReportCard {
  label: string;
  value: string;
  note: string;
  cite: string;
}

export interface AdvisorReport {
  headline: string;
  summary: string;
  stance: Stance;
  cards: ReportCard[];
  sections: { title: string; body: string }[];
  allocation: { asset: string; weight: number }[];
  actions: string[];
  risks: string[];
  follow_ups: string[];
}

export interface AdvisorResult {
  report: AdvisorReport;
  citations: AskCitation[];
  unsupported: string[];
  team: Role[];
  tool_calls: number;
  cached: boolean;
  refused?: boolean;
}

export interface AdvisorPlan {
  intent: string;
  symbols?: string[];
  countries?: string[];
  specialists: { role: Role; brief: string }[];
  source?: string;
  cached?: boolean;
}

export type AdvisorEvent =
  | { event: 'note'; data: { text: string } }
  | { event: 'plan'; data: AdvisorPlan }
  | { event: 'agent'; data: { role: Role; status: 'running' | 'done' | 'failed'; brief?: string } }
  | { event: 'tool'; data: { tool: string; label: string } }
  | { event: 'report'; data: AdvisorResult }
  | { event: 'error'; data: { message: string } }
  | { event: 'trace'; data: AiTrace }
  | { event: 'done'; data: Record<string, never> };

const EVENTS = new Set(['note', 'plan', 'agent', 'tool', 'report', 'error', 'trace', 'done']);

/**
 * Splits buffered stream text into complete events. Returns the events and the unfinished tail,
 * which the caller keeps for the next chunk. Unknown events and bad JSON are skipped.
 */
export function parseSse(buffer: string): { events: AdvisorEvent[]; rest: string } {
  const text = buffer.replace(/\r\n?/g, '\n');
  const blocks = text.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: AdvisorEvent[] = [];
  for (const block of blocks) {
    let name = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!EVENTS.has(name) || !data.length) continue;
    try {
      events.push({ event: name, data: JSON.parse(data.join('\n')) } as AdvisorEvent);
    } catch {
      /* a malformed event is dropped; the stream carries on */
    }
  }
  return { events, rest };
}

/** Runs the advisor, calling `onEvent` for each event as it arrives. Resolves when the stream ends. */
export async function streamAdvisor(
  body: AdvisorRequest,
  onEvent: (e: AdvisorEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetchAwake(API_BASE, `${API_BASE}/advisor`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    let detail = res.statusText || 'The advisor is unavailable.';
    try {
      const problem = (await res.json()) as { detail?: unknown; title?: string };
      if (typeof problem.detail === 'string') detail = problem.detail;
      else if (Array.isArray(problem.detail)) detail = 'Check the question and your details.';
      else if (problem.title) detail = problem.title;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const parsed = parseSse(buffer + value);
    buffer = parsed.rest;
    parsed.events.forEach(onEvent);
  }
  if (buffer.trim()) parseSse(`${buffer}\n\n`).events.forEach(onEvent);
}
