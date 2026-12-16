/**
 * Turns an Ask KUBER answer into blocks for rendering, without HTML: paragraphs and bullet lists
 * made of text, bold and citation pieces. Only the small subset of markdown the model uses.
 */

export type Inline =
  { kind: 'text'; text: string } | { kind: 'bold'; text: string } | { kind: 'cite'; id: string };

export type Block =
  { kind: 'p'; parts: Inline[] } | { kind: 'list'; ordered: boolean; items: Inline[][] };

const TOKEN_RE = /\*\*(.+?)\*\*|\[(c\d+)\]/g;
const BULLET_RE = /^\s*[-*•]\s+(.*)$/;
const NUMBERED_RE = /^\s*\d+[.)]\s+(.*)$/;
const HEADING_RE = /^\s*#{1,6}\s+(.*)$/;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ kind: 'text', text: text.slice(last, at) });
    if (m[1] !== undefined) out.push({ kind: 'bold', text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: 'cite', id: m[2] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

export function parseAnswer(answer: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: Inline[][] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'p', parts: parseInline(para.join(' ')) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ kind: 'list', ...list });
    list = null;
  };

  for (const raw of answer.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const bullet = BULLET_RE.exec(line);
    const numbered = bullet ? null : NUMBERED_RE.exec(line);
    if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push(parseInline((bullet ?? numbered)![1]!));
      continue;
    }
    if (line.trim() === '') {
      flushPara();
      flushList();
      continue;
    }
    flushList();
    const heading = HEADING_RE.exec(line);
    if (heading) {
      flushPara();
      blocks.push({ kind: 'p', parts: [{ kind: 'bold', text: heading[1]! }] });
      continue;
    }
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return blocks;
}

/** Plain text of an answer, for history sent back to the model and for copying. */
export function plainAnswer(answer: string): string {
  return answer.replace(/\*\*(.+?)\*\*/g, '$1');
}
