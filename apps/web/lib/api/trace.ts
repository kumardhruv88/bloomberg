/**
 * AI traces: how an answer was made (services/api/src/kuber_api/ai/tracing.py).
 * Ask returns one with each answer; the advisor streams one as its `trace` event.
 * Traces carry steps, timings, models and token counts, never the question or the answer.
 */

export type SpanKind = 'guardrail' | 'generation' | 'tool' | 'verify' | 'agent' | 'cache' | 'step';

export interface AiSpan {
  id: string;
  kind: SpanKind;
  name: string;
  start_ms: number;
  duration_ms: number;
  status: 'ok' | 'error';
  error: string | null;
  attrs: Record<string, string | number | boolean>;
}

export interface AiTraceTotals {
  model_calls: number;
  failed_model_calls: number;
  tool_calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  cached_tokens: number;
  models: string[];
}

export interface AiTrace {
  id: string;
  name: string;
  status: 'running' | 'ok' | 'error' | 'refused';
  started_at: string;
  duration_ms: number;
  tags: string[];
  totals: AiTraceTotals;
  spans: AiSpan[];
  dropped_spans: number;
}

export interface TraceRow {
  id: string;
  kind: SpanKind;
  label: string;
  detail: string | null;
  /** Bar position and width as percentages of the whole trace. */
  left: number;
  width: number;
  duration: string;
  failed: boolean;
}

const nf = new Intl.NumberFormat('en-US');

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '–';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function sentence(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

function describe(s: AiSpan): { label: string; detail: string | null } {
  const a = s.attrs;
  switch (s.kind) {
    case 'guardrail':
      return {
        label: s.name === 'input' ? 'Safety check on the question' : 'Safety check on the answer',
        detail:
          a.allowed === false
            ? 'outside what KUBER answers'
            : a.redacted
              ? 'personal details removed'
              : a.changed
                ? 'answer cleaned'
                : null,
      };
    case 'generation': {
      const parts = [
        `${nf.format(num(a.prompt_tokens))} in`,
        `${nf.format(num(a.completion_tokens))} out`,
      ];
      if (num(a.cached_tokens)) parts.push(`${nf.format(num(a.cached_tokens))} cached`);
      if (num(a.tool_calls)) parts.push(`asked for ${num(a.tool_calls)} lookups`);
      return { label: String(a.model ?? s.name), detail: parts.join(' · ') };
    }
    case 'tool':
      return {
        label: typeof a.label === 'string' && a.label ? a.label : s.name.replace(/_/g, ' '),
        detail: typeof a.source === 'string' ? a.source : s.name,
      };
    case 'verify': {
      const n = num(a.unsupported);
      return {
        label: sentence(s.name),
        detail: n ? `${n} figure${n === 1 ? '' : 's'} unmatched` : 'every figure matched',
      };
    }
    case 'agent':
      return { label: `${sentence(s.name)} agent`, detail: null };
    case 'cache':
      return { label: 'Answered from the cache', detail: null };
    default:
      return { label: sentence(s.name), detail: null };
  }
}

/** Spans as waterfall rows, in start order, scaled to the trace's length. */
export function traceRows(trace: AiTrace): TraceRow[] {
  const total = Math.max(
    trace.duration_ms,
    ...trace.spans.map((s) => s.start_ms + s.duration_ms),
    1,
  );
  return [...trace.spans]
    .sort((x, y) => x.start_ms - y.start_ms)
    .map((s) => {
      const { label, detail } = describe(s);
      const left = Math.min(99.5, (s.start_ms / total) * 100);
      return {
        id: s.id,
        kind: s.kind,
        label,
        detail: s.status === 'error' ? (s.error ?? 'failed') : detail,
        left,
        width: Math.max(0.5, Math.min(100 - left, (s.duration_ms / total) * 100)),
        duration: formatMs(s.duration_ms),
        failed: s.status === 'error',
      };
    });
}

/** One line for the closed disclosure: "3.2 s · 2 model calls · 4 lookups · 5,210 tokens". */
export function traceHeadline(trace: AiTrace): string {
  const t = trace.totals;
  const parts = [formatMs(trace.duration_ms)];
  if (t.model_calls) parts.push(`${t.model_calls} model call${t.model_calls === 1 ? '' : 's'}`);
  if (t.tool_calls) parts.push(`${t.tool_calls} lookup${t.tool_calls === 1 ? '' : 's'}`);
  const tokens = t.prompt_tokens + t.completion_tokens;
  if (tokens) parts.push(`${nf.format(tokens)} tokens`);
  if (t.failed_model_calls)
    parts.push(`${t.failed_model_calls} fallback${t.failed_model_calls === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
