/** Pure matching for the search palette (tested in search.test.ts). */

/** Score how well `needle` matches a set of haystacks: 3 exact, 2 prefix, 1 contains, 0 none. */
export function matchScore(needle: string, ...hay: (string | null | undefined)[]): number {
  if (!needle) return 0;
  let best = 0;
  for (const h of hay) {
    if (!h) continue;
    const s = h.toLowerCase();
    if (s === needle) return 3;
    if (s.startsWith(needle) || s.split(/[\s/&-]+/).some((w) => w.startsWith(needle)))
      best = Math.max(best, 2);
    else if (s.includes(needle)) best = Math.max(best, 1);
  }
  return best;
}
