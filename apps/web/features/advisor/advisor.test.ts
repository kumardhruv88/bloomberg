import { describe, expect, it } from 'vitest';
import { parseSse, type AdvisorEvent, type AdvisorResult } from '@/lib/api/advisor';
import { leadStatus } from './desk';
import { arcPath } from './report';
import { newRun, reduce } from './store';

const result: AdvisorResult = {
  report: {
    headline: 'Steady',
    summary: 'It is 42 [c1].',
    stance: 'neutral',
    cards: [],
    sections: [],
    allocation: [],
    actions: [],
    risks: [],
    follow_ups: [],
  },
  citations: [],
  unsupported: [],
  team: ['market'],
  tool_calls: 1,
  cached: false,
};

describe('parseSse', () => {
  it('parses complete events and keeps the unfinished tail', () => {
    const text =
      'event: plan\ndata: {"intent":"x","specialists":[]}\n\nevent: tool\ndata: {"tool":"get_fx","label":"FX"}\n\nevent: ag';
    const { events, rest } = parseSse(text);
    expect(events.map((e) => e.event)).toEqual(['plan', 'tool']);
    expect(rest).toBe('event: ag');
  });

  it('handles CRLF, skips unknown events and bad JSON', () => {
    const { events } = parseSse(
      'event: ping\r\ndata: {}\r\n\r\nevent: note\r\ndata: {bad\r\n\r\nevent: note\r\ndata: {"text":"hi"}\r\n\r\n',
    );
    expect(events).toEqual([{ event: 'note', data: { text: 'hi' } }]);
  });

  it('joins multi-line data', () => {
    const { events } = parseSse('event: error\ndata: {"message":\ndata: "x"}\n\n');
    expect(events[0]).toEqual({ event: 'error', data: { message: 'x' } });
  });
});

describe('reduce', () => {
  const play = (events: AdvisorEvent[]) => events.reduce(reduce, newRun('q', 0));

  it('tracks the plan, the team and the tool feed', () => {
    const run = play([
      {
        event: 'plan',
        data: {
          intent: 'x',
          specialists: [
            { role: 'market', brief: 'b' },
            { role: 'macro', brief: 'm' },
          ],
        },
      },
      { event: 'agent', data: { role: 'market', status: 'running' } },
      { event: 'tool', data: { tool: 'get_fx', label: 'FX rates' } },
      { event: 'tool', data: { tool: 'get_quotes', label: 'Quotes' } },
      { event: 'agent', data: { role: 'market', status: 'done' } },
    ]);
    expect(run.agents).toEqual({ market: 'done', macro: 'waiting' });
    expect(run.briefs.macro).toBe('m');
    expect(run.tools.map((t) => t.label)).toEqual(['Quotes', 'FX rates']);
    expect(run.tools[0]!.id).toBe(2);
    expect(leadStatus(run)).toBe('waiting');
    const all = reduce(run, { event: 'agent', data: { role: 'macro', status: 'failed' } });
    expect(leadStatus(all)).toBe('writing');
  });

  it('finishes on a report and treats a bare done as a cut-off', () => {
    const ok = play([
      { event: 'report', data: result },
      { event: 'done', data: {} },
    ]);
    expect(ok.status).toBe('done');
    expect(ok.result?.report.headline).toBe('Steady');
    const cut = play([{ event: 'done', data: {} }]);
    expect(cut.status).toBe('error');
    expect(cut.error).toMatch(/closed/);
  });

  it('keeps the first error', () => {
    const run = play([
      { event: 'error', data: { message: 'models down' } },
      { event: 'done', data: {} },
    ]);
    expect(run.error).toBe('models down');
    expect(leadStatus(run)).toBe('error');
  });
});

describe('arcPath', () => {
  it('uses the large-arc flag only past half a turn', () => {
    expect(arcPath(0, Math.PI / 2, 50, 30)).toContain(' 0 0 1 ');
    expect(arcPath(0, Math.PI * 1.5, 50, 30)).toContain(' 0 1 1 ');
  });

  it('starts at twelve o’clock', () => {
    expect(arcPath(0, 1, 50, 30, 60).startsWith('M60.00 10.00')).toBe(true);
  });
});

describe('trace event', () => {
  it('is kept on the run after the report', () => {
    const t = {
      id: 't1',
      name: 'advisor',
      status: 'ok' as const,
      started_at: '2026-12-16T10:00:00Z',
      duration_ms: 12_000,
      tags: ['advisor'],
      totals: {
        model_calls: 4,
        failed_model_calls: 0,
        tool_calls: 6,
        prompt_tokens: 1,
        completion_tokens: 1,
        cached_tokens: 0,
        models: [],
      },
      spans: [],
      dropped_spans: 0,
    };
    let run = reduce(newRun('q', 0), { event: 'report', data: result });
    run = reduce(run, { event: 'trace', data: t });
    run = reduce(run, { event: 'done', data: {} });
    expect(run.status).toBe('done');
    expect(run.trace).toBe(t);
  });

  it('parses from the stream', () => {
    const { events } = parseSse('event: trace\ndata: {"id":"t1","spans":[]}\n\n');
    expect(events[0]?.event).toBe('trace');
  });
});
