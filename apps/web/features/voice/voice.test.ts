import { describe, expect, it } from 'vitest';
import { cardFor, formatNumber, formatPct, humanise } from './cards';
import { isAbusive, redactPii, safeCaption } from './guard';
import {
  base64ToFloat,
  floatToPcm16,
  pcm16ToBase64,
  pcm16ToFloat,
  rateOf,
  resample,
  rms,
} from './pcm';

describe('pcm', () => {
  it('resamples 48 kHz to 16 kHz at a third of the length', () => {
    const input = new Float32Array(4800).map((_, i) => Math.sin(i / 10));
    const out = resample(input, 48_000, 16_000);
    expect(out.length).toBe(1600);
    expect(out[1]).toBeCloseTo(input[3]!, 5);
  });

  it('round-trips PCM16 through base64', () => {
    const samples = floatToPcm16(new Float32Array([0, 0.5, -0.5, 1, -1]));
    expect(Array.from(samples)).toEqual([0, 16384, -16384, 32767, -32768]);
    const back = base64ToFloat(pcm16ToBase64(samples));
    expect(Array.from(back).map((v) => Math.round(v * 100) / 100)).toEqual([0, 0.5, -0.5, 1, -1]);
    expect(Array.from(pcm16ToFloat(samples))).toEqual(Array.from(back));
  });

  it('reads the rate from the mime type', () => {
    expect(rateOf('audio/pcm;rate=24000')).toBe(24000);
    expect(rateOf(undefined)).toBe(24000);
  });

  it('measures level', () => {
    expect(rms(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5);
    expect(rms(new Float32Array())).toBe(0);
  });
});

describe('guard', () => {
  it('catches abuse in English, Hinglish, leetspeak and Devanagari', () => {
    expect(isAbusive('you are a fucking idiot')).toBe(true);
    expect(isAbusive('sh1t answer')).toBe(true);
    expect(isAbusive('f u c k')).toBe(true);
    expect(isAbusive('chutiya bot')).toBe(true);
    expect(isAbusive('तुम चूतिया हो')).toBe(true);
  });

  it('leaves finance language alone', () => {
    for (const ok of [
      'Which MF has the lowest cost?',
      'Lundin Mining dividend',
      'shiitake prices',
      'growth retardation in Europe',
    ]) {
      expect(isAbusive(ok)).toBe(false);
    }
  });

  it('redacts personal details and masks abuse in captions', () => {
    expect(redactPii('mail me at a@b.com, PAN ABCPK1234F')).toBe(
      'mail me at [email removed], PAN [PAN removed]',
    );
    expect(redactPii('call +91 98765 43210')).toBe('call [phone removed]');
    expect(safeCaption('this shit market')).toBe('this s*** market');
  });
});

describe('cards', () => {
  it('builds quote rows with percent changes', () => {
    const card = cardFor({
      id: '1',
      name: 'get_quotes',
      args: { symbols: ['AAPL US'] },
      phase: 'done',
      source: 'KUBER',
      asOf: '2026-12-15T00:00:00Z',
      result: {
        quotes: [
          {
            display: 'AAPL US',
            name: 'Apple Inc.',
            last: 327.68,
            currency: 'USD',
            change_pct: -0.015,
          },
        ],
      },
    });
    expect(card.title).toBe('Latest prices: AAPL US');
    expect(card.asOf).toBe('2026-12-15');
    expect(card.body).toEqual({
      kind: 'quotes',
      rows: [{ symbol: 'AAPL US', name: 'Apple Inc.', price: '327.68 USD', change: -1.5 }],
    });
  });

  it('builds a history sparkline', () => {
    const card = cardFor({
      id: '2',
      name: 'get_price_history',
      args: { symbol: 'TCS IN' },
      phase: 'done',
      result: {
        currency: 'INR',
        start: { date: '2026-09-16', close: 2188.8 },
        end: { date: '2026-12-15', close: 2630 },
        return_pct: 20.16,
        annualised_volatility_pct: 32.65,
        sampled_closes: [
          ['2026-09-16', 2188.8],
          ['2026-12-15', 2630],
        ],
      },
    });
    expect(card.body.kind).toBe('history');
    if (card.body.kind === 'history') {
      expect(card.body.points).toEqual([2188.8, 2630]);
      expect(card.body.change).toBe(20.16);
      expect(card.body.range).toBe('2026-09-16 to 2026-12-15');
      expect(card.body.facts[0]).toEqual({ label: 'Last close', value: '2,630 INR' });
    }
  });

  it('turns country indicators into facts with years', () => {
    const card = cardFor({
      id: '3',
      name: 'get_country',
      args: { code: 'IND' },
      phase: 'done',
      result: {
        indicators: [
          { label: 'GDP', unit: 'usd', latest: { year: 2025, value: 3956067115772 } },
          { label: 'GDP growth (real)', unit: 'pct', latest: { year: 2025, value: 7.56666 } },
        ],
      },
    });
    expect(card.body).toEqual({
      kind: 'facts',
      facts: [
        { label: 'GDP', value: '3.96 tn USD', note: '2025' },
        { label: 'GDP growth (real)', value: '7.57%', note: '2025' },
      ],
    });
  });

  it('shows reading, error and calculation states', () => {
    const base = { id: '4', args: {}, name: 'calculate' };
    expect(cardFor({ ...base, phase: 'reading' }).body).toEqual({ kind: 'pending' });
    expect(cardFor({ ...base, phase: 'error', error: 'No data' }).body).toEqual({
      kind: 'error',
      message: 'No data',
    });
    expect(
      cardFor({ ...base, phase: 'done', result: { expression: '2*21', result: 42 } }).body,
    ).toEqual({ kind: 'calc', expression: '2*21', value: '42' });
  });

  it('formats numbers', () => {
    expect(formatNumber(1.5e12, 'USD')).toBe('1.5 tn USD');
    expect(formatNumber(25900.6)).toBe('25,901');
    expect(formatPct(-1.5)).toBe('−1.5%');
    expect(formatPct(2, false)).toBe('2%');
    expect(humanise('return_pct')).toBe('Return %');
  });
});

describe('conversation timeline', () => {
  it('places each line and card where it first appeared', async () => {
    const { addToTimeline, captionKey, cardKey } = await import('./timeline');
    let o = addToTimeline([], captionKey(1));
    o = addToTimeline(o, cardKey('call-1'));
    o = addToTimeline(o, captionKey(2));
    // Updates to a streaming caption or a filling card keep their place.
    o = addToTimeline(o, captionKey(1));
    o = addToTimeline(o, cardKey('call-1'));
    expect(o).toEqual(['caption:1', 'card:call-1', 'caption:2']);
  });

  it('drops the oldest beyond the cap', async () => {
    const { addToTimeline, captionKey, MAX_TIMELINE } = await import('./timeline');
    let o: ReturnType<typeof captionKey>[] = [];
    for (let i = 0; i < MAX_TIMELINE + 3; i++) o = addToTimeline(o, captionKey(i));
    expect(o).toHaveLength(MAX_TIMELINE);
    expect(o[0]).toBe('caption:3');
  });

  it('keeps following new lines only near the bottom', async () => {
    const { nearBottom } = await import('./timeline');
    expect(nearBottom({ scrollTop: 880, scrollHeight: 1500, clientHeight: 500 })).toBe(true);
    expect(nearBottom({ scrollTop: 200, scrollHeight: 1500, clientHeight: 500 })).toBe(false);
  });
});
