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
});
