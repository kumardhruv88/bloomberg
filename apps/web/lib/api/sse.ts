/** Reading server-sent events from a fetch body (EventSource cannot POST or report errors). */

export interface SseEvent {
  event: string;
  data: unknown;
}

/**
 * Splits buffered stream text into complete events. Returns the events and the unfinished tail,
 * which the caller keeps for the next chunk. Names outside `known` and bad JSON are skipped.
 */
export function splitSse(
  buffer: string,
  known: ReadonlySet<string>,
): { events: SseEvent[]; rest: string } {
  const blocks = buffer.replace(/\r\n?/g, '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: SseEvent[] = [];
  for (const block of blocks) {
    let name = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!known.has(name) || !data.length) continue;
    try {
      events.push({ event: name, data: JSON.parse(data.join('\n')) });
    } catch {
      /* a malformed event is dropped; the stream carries on */
    }
  }
  return { events, rest };
}

/** Calls `onEvent` for each event as it arrives. Resolves when the stream ends. */
export async function readSse(
  body: ReadableStream<Uint8Array>,
  known: ReadonlySet<string>,
  onEvent: (e: SseEvent) => void,
): Promise<void> {
  const reader = body
    .pipeThrough(new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>)
    .getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const parsed = splitSse(buffer + value, known);
    buffer = parsed.rest;
    parsed.events.forEach(onEvent);
  }
  if (buffer.trim()) splitSse(`${buffer}\n\n`, known).events.forEach(onEvent);
}
