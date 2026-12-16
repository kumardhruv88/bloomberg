/**
 * The call's conversation as one ordered list: transcript lines and the data cards KUBER read,
 * each placed where it first appeared, so a card sits next to the words that asked for it.
 * Entries are keys only; the latest caption or card text is looked up when rendering, because
 * both keep updating after they first appear (streaming captions, cards filling in).
 */

export type TimelineKey = `caption:${number}` | `card:${string}`;

export const MAX_TIMELINE = 120;

export function captionKey(id: number): TimelineKey {
  return `caption:${id}`;
}

export function cardKey(id: string): TimelineKey {
  return `card:${id}`;
}

/** Appends a key the first time it is seen; drops the oldest beyond the cap. */
export function addToTimeline(order: TimelineKey[], key: TimelineKey): TimelineKey[] {
  if (order.includes(key)) return order;
  const next = [...order, key];
  return next.length > MAX_TIMELINE ? next.slice(next.length - MAX_TIMELINE) : next;
}

/** True when a scroll box is close enough to its end that new lines should keep it pinned there. */
export function nearBottom(
  box: { scrollTop: number; scrollHeight: number; clientHeight: number },
  slack = 120,
): boolean {
  return box.scrollHeight - box.scrollTop - box.clientHeight <= slack;
}
