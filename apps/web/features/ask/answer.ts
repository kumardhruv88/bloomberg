/**
 * Turns an Ask KUBER answer into blocks for rendering, without HTML: paragraphs, lists and tables
 * made of text, bold, italic and citation pieces. Covers the markdown the models actually write;
 * anything else stays readable as plain text.
 */

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'italic'; text: string }
  | { kind: 'cite'; id: string };

export type Block =
  | { kind: 'p'; parts: Inline[] }
  | { kind: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][] };

// Bold, citations ([c1] or [c1, c2]), links (kept as their text), code, then italic.
const TOKEN_RE =
  /\*\*(.+?)\*\*|\[(c\d+(?:\s*,\s*c\d+)*)\]|\[([^\]]+)\]\((?:https?:|\/)[^)\s]*\)|`([^`]+)`|(?<![\w*\\])\*(?![\s*])([^*]*[^\s*\\])\*(?![\w*])/g;
const BULLET_RE = /^\s*[-*•]\s+(.*)$/;
const NUMBERED_RE = /^\s*(\d+)[.)]\s+(.*)$/;
const HEADING_RE = /^\s*#{1,6}\s+(.*)$/;
const RULE_RE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const TABLE_RULE_RE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** Undo markdown escapes ("\*") and the odd line break written as HTML. */
const clean = (text: string) =>
  text.replace(/<br\s*\/?>/gi, ' ').replace(/\\([\\`*_{}[\]()#+\-.!|~>$%])/g, '$1');

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const cites = (ids: string) =>
    ids.split(',').forEach((id) => out.push({ kind: 'cite', id: id.trim() }));
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ kind: 'text', text: clean(text.slice(last, at)) });
    const [, bold, ids, link, code, italic] = m;
    if (bold !== undefined) {
      // A citation inside bold still has to become a link.
      for (const p of parseInline(bold)) out.push(p.kind === 'cite' ? p : { ...p, kind: 'bold' });
    } else if (ids !== undefined) cites(ids);
    else if (italic !== undefined) out.push({ kind: 'italic', text: clean(italic) });
    else out.push({ kind: 'text', text: code ?? clean(link!) });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: clean(text.slice(last)) });
  return out;
}

/** The cells of "| a | b |". A pipe written as "\|" belongs to its cell. */
function cells(line: string): Inline[][] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => parseInline(c.trim()));
}

export function parseAnswer(answer: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; start: number; items: Inline[][] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'p', parts: parseInline(para.join(' ')) });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push({ kind: 'list', ...list });
    list = null;
  };

  const lines = answer.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trimEnd();
    const next = lines[i + 1] ?? '';
    if (line.includes('|') && next.includes('|') && TABLE_RULE_RE.test(next)) {
      flushPara();
      flushList();
      const head = cells(line);
      const rows: Inline[][][] = [];
      for (i += 2; i < lines.length && lines[i]!.includes('|'); i++) {
        const row = cells(lines[i]!);
        rows.push(head.map((_, c) => row[c] ?? []));
      }
      i -= 1;
      blocks.push({ kind: 'table', head, rows });
      continue;
    }
    if (RULE_RE.test(line)) {
      flushPara();
      flushList();
      continue;
    }
    const bullet = BULLET_RE.exec(line);
    const numbered = bullet ? null : NUMBERED_RE.exec(line);
    if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      // Lists broken up by other text carry on from the number the model wrote.
      list ??= { ordered, start: numbered ? Number(numbered[1]) : 1, items: [] };
      list.items.push(parseInline(bullet ? bullet[1]! : numbered![2]!));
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
      const text = heading[1]!.replace(/\*\*/g, '');
      blocks.push({ kind: 'p', parts: parseInline(`**${text}**`) });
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
