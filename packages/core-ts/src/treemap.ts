/** Squarified treemap layout (Bruls, Huizing & van Wijk): rectangles close to square. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TreemapItem<T> {
  value: number;
  data: T;
}

export type LaidOut<T> = Rect & { data: T; value: number };

function worst(row: number[], side: number): number {
  const sum = row.reduce((a, b) => a + b, 0);
  const max = Math.max(...row);
  const min = Math.min(...row);
  const s2 = side * side;
  const sum2 = sum * sum;
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

/**
 * Lay out items (any order; sorted largest first internally) inside `rect`.
 * Items with value ≤ 0 are dropped. Areas are proportional to value.
 */
export function squarify<T>(items: readonly TreemapItem<T>[], rect: Rect): LaidOut<T>[] {
  const sorted = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = sorted.reduce((a, i) => a + i.value, 0);
  if (total === 0 || rect.w <= 0 || rect.h <= 0) return [];
  const scale = (rect.w * rect.h) / total;
  const areas = sorted.map((i) => i.value * scale);

  const out: LaidOut<T>[] = [];
  let { x, y, w, h } = rect;
  let start = 0;
  while (start < areas.length) {
    const side = Math.min(w, h);
    let end = start + 1;
    while (
      end < areas.length &&
      worst(areas.slice(start, end + 1), side) <= worst(areas.slice(start, end), side)
    )
      end++;
    const row = areas.slice(start, end);
    const rowSum = row.reduce((a, b) => a + b, 0);
    const thick = rowSum / side;
    let offset = 0;
    for (let i = 0; i < row.length; i++) {
      const len = row[i]! / thick;
      const item = sorted[start + i]!;
      out.push(
        w >= h
          ? { x, y: y + offset, w: thick, h: len, data: item.data, value: item.value }
          : { x: x + offset, y, w: len, h: thick, data: item.data, value: item.value },
      );
      offset += len;
    }
    if (w >= h) {
      x += thick;
      w -= thick;
    } else {
      y += thick;
      h -= thick;
    }
    start = end;
  }
  return out;
}
