import { describe, expect, it } from 'vitest';
import { formatMs, traceHeadline, traceRows, type AiSpan, type AiTrace } from './trace';

function span(p: Partial<AiSpan> & Pick<AiSpan, 'kind' | 'name'>): AiSpan {
  return {
    id: `${p.kind}-${p.name}-${p.start_ms ?? 0}`,
    start_ms: 0,
    duration_ms: 10,
    status: 'ok',
    error: null,
    attrs: {},
    ...p,
  };
}

function trace(spans: AiSpan[], extra: Partial<AiTrace> = {}): AiTrace {
  return {
    id: 'abcdef1234567890',
    name: 'ask',
    status: 'ok',
    started_at: '2026-12-16T10:00:00Z',
    duration_ms: 1000,
    tags: ['ask'],
    totals: {
      model_calls: 2,
      failed_model_calls: 1,
      tool_calls: 1,
      prompt_tokens: 4000,
      completion_tokens: 210,
      cached_tokens: 0,
      models: ['qwen/qwen3'],
    },
    spans,
    dropped_spans: 0,
    ...extra,
  };
}

describe('formatMs', () => {
  it('reads as people say it', () => {
    expect(formatMs(0.2)).toBe('1 ms');
    expect(formatMs(420.4)).toBe('420 ms');
    expect(formatMs(3240)).toBe('3.2 s');
    expect(formatMs(42_000)).toBe('42 s');
    expect(formatMs(-1)).toBe('–');
  });
});

describe('traceRows', () => {
  const rows = traceRows(
    trace([
      span({
        kind: 'tool',
        name: 'get_country',
        start_ms: 300,
        duration_ms: 200,
        attrs: { label: 'India: macro', source: 'World Bank' },
      }),
      span({
        kind: 'guardrail',
        name: 'input',
        start_ms: 0,
        duration_ms: 1,
        attrs: { allowed: true, redacted: true },
      }),
      span({
        kind: 'generation',
        name: 'm',
        start_ms: 5,
        duration_ms: 290,
        status: 'error',
        error: 'HTTP 429',
        attrs: { model: 'gpt-oss' },
      }),
      span({
        kind: 'generation',
        name: 'q',
        start_ms: 600,
        duration_ms: 600,
        attrs: {
          model: 'qwen/qwen3',
          prompt_tokens: 3200,
          completion_tokens: 90,
          cached_tokens: 1024,
        },
      }),
      span({
        kind: 'verify',
        name: 'figure check',
        start_ms: 1200,
        duration_ms: 2,
        attrs: { unsupported: 0 },
      }),
    ]),
  );

  it('orders by start and labels each step in plain words', () => {
    expect(rows.map((r) => r.label)).toEqual([
      'Safety check on the question',
      'gpt-oss',
      'India: macro',
      'qwen/qwen3',
      'Figure check',
    ]);
    expect(rows[0]!.detail).toBe('personal details removed');
    expect(rows[2]!.detail).toBe('World Bank');
    expect(rows[3]!.detail).toBe('3,200 in · 90 out · 1,024 cached');
    expect(rows[4]!.detail).toBe('every figure matched');
  });

  it('shows failures with their reason', () => {
    expect(rows[1]!.failed).toBe(true);
    expect(rows[1]!.detail).toBe('HTTP 429');
  });

  it('scales bars to the longest of the trace and its spans', () => {
    // The last span ends at 1202 ms, past the trace's 1000 ms, so 1202 is 100%.
    const q = rows[3]!;
    expect(q.left).toBeCloseTo((600 / 1202) * 100);
    expect(q.width).toBeCloseTo((600 / 1202) * 100);
    for (const r of rows) {
      expect(r.left + r.width).toBeLessThanOrEqual(100.0001);
      expect(r.width).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('handles an empty trace', () => {
    expect(traceRows(trace([], { duration_ms: 0 }))).toEqual([]);
  });
});

describe('traceHeadline', () => {
  it('summarises time, calls, lookups, tokens and fallbacks', () => {
    expect(traceHeadline(trace([]))).toBe(
      '1.0 s · 2 model calls · 1 lookup · 4,210 tokens · 1 fallback',
    );
  });

  it('leaves out what did not happen', () => {
    const t = trace([], {
      duration_ms: 3,
      totals: {
        model_calls: 0,
        failed_model_calls: 0,
        tool_calls: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        cached_tokens: 0,
        models: [],
      },
    });
    expect(traceHeadline(t)).toBe('3 ms');
  });
});
