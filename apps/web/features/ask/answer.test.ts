import { describe, expect, it } from 'vitest';
import { parseAnswer, parseInline, plainAnswer } from './answer';

describe('parseInline', () => {
  it('splits bold and citations from text', () => {
    expect(parseInline('Grew **6.5%** in 2024 [c1].')).toEqual([
      { kind: 'text', text: 'Grew ' },
      { kind: 'bold', text: '6.5%' },
      { kind: 'text', text: ' in 2024 ' },
      { kind: 'cite', id: 'c1' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('leaves other brackets as text', () => {
    expect(parseInline('see [note] and [c12]')).toEqual([
      { kind: 'text', text: 'see [note] and ' },
      { kind: 'cite', id: 'c12' },
    ]);
  });
});

describe('parseAnswer', () => {
  it('builds paragraphs and lists', () => {
    const blocks = parseAnswer(
      'India is growing fast [c1].\nStill faster than most.\n\n- GDP **6.5%** [c1]\n- Inflation 4.9% [c2]\n1. First\n2. Second\n### Outlook\nSteady.',
    );
    expect(blocks.map((b) => b.kind)).toEqual(['p', 'list', 'list', 'p', 'p']);
    expect(blocks[0]).toMatchObject({ kind: 'p' });
    expect(blocks[1]).toMatchObject({ kind: 'list', ordered: false });
    expect(blocks[2]).toMatchObject({ kind: 'list', ordered: true });
    expect((blocks[1] as { items: unknown[] }).items).toHaveLength(2);
    expect(blocks[3]).toEqual({ kind: 'p', parts: [{ kind: 'bold', text: 'Outlook' }] });
  });

  it('joins wrapped lines into one paragraph', () => {
    const [p] = parseAnswer('one\ntwo');
    expect(p).toEqual({ kind: 'p', parts: [{ kind: 'text', text: 'one two' }] });
  });

  it('strips bold for plain text', () => {
    expect(plainAnswer('A **b** c [c1]')).toBe('A b c [c1]');
  });

  it('reads a table, with citations and uneven rows', () => {
    const blocks = parseAnswer(
      '**India vs Indonesia**\n| Indicator | India | Indonesia |\n|---|:---:|---|\n| Growth | 7.57 % (2025) [c1] | 5.11 % [c2] |\n| Debt* | 46.5 % |\n\n\\*Older data.',
    );
    expect(blocks.map((b) => b.kind)).toEqual(['p', 'table', 'p']);
    const t = blocks[1] as Extract<(typeof blocks)[number], { kind: 'table' }>;
    expect(t.head).toHaveLength(3);
    expect(t.rows.map((r) => r.length)).toEqual([3, 3]);
    expect(t.rows[0]![1]).toContainEqual({ kind: 'cite', id: 'c1' });
    expect(t.rows[1]![0]).toEqual([{ kind: 'text', text: 'Debt*' }]);
    expect(blocks[2]).toEqual({ kind: 'p', parts: [{ kind: 'text', text: '*Older data.' }] });
  });

  it('leaves a lone pipe as text', () => {
    expect(parseAnswer('a | b')[0]).toMatchObject({ kind: 'p' });
  });

  it('never shows raw markers', () => {
    expect(parseInline('**Up [c1]** and *soft* `code` [site](https://x.com/a) [c2, c3]')).toEqual([
      { kind: 'bold', text: 'Up ' },
      { kind: 'cite', id: 'c1' },
      { kind: 'text', text: ' and ' },
      { kind: 'italic', text: 'soft' },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'code' },
      { kind: 'text', text: ' ' },
      { kind: 'text', text: 'site' },
      { kind: 'text', text: ' ' },
      { kind: 'cite', id: 'c2' },
      { kind: 'cite', id: 'c3' },
    ]);
    expect(parseInline('2 * 3 * 4')).toEqual([{ kind: 'text', text: '2 * 3 * 4' }]);
  });

  it('drops divider lines and keeps numbering across gaps', () => {
    const blocks = parseAnswer('1. One\n\n---\n2. Two');
    expect(blocks).toHaveLength(2);
    expect(blocks[1]).toMatchObject({ kind: 'list', start: 2 });
  });
});
