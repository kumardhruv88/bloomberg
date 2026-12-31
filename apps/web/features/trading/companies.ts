import type { IndustryCompany, IndustryRow } from '@/lib/api/trading';

export type Members = 'all' | 'SENSEX' | 'NIFTY50' | 'NIFTY500';
export type Order = 'size' | 'score' | 'return';

/** "Infosys Limited" reads better as "Infosys". */
export const shortName = (name: string) => name.replace(/\s+(limited|ltd\.?)$/i, '');

const TIER = ['NIFTY50', 'NIFTY500', 'other'];

const ORDER: Record<Order, (c: IndustryCompany) => number> = {
  // Index members first, so a small share having a busy month does not lead its industry.
  size: (c) =>
    TIER.findIndex((t) => t === 'other' || c.indices.includes(t)) * -1e15 + (c.traded ?? 0),
  score: (c) => c.score,
  return: (c) => c.return_1y,
};

/** Industries with only the companies that match, in the chosen order; empty ones are dropped. */
export function pickCompanies(
  rows: IndustryRow[],
  { text, members, order }: { text: string; members: Members; order: Order },
): IndustryRow[] {
  const want = text.trim().toLowerCase();
  const hit = (c: { symbol: string; name: string }) =>
    !want || c.name.toLowerCase().includes(want) || c.symbol.toLowerCase().startsWith(want);
  return rows
    .map((r) => ({
      ...r,
      companies: r.companies
        .filter((c) => (members === 'all' || c.indices.includes(members)) && hit(c))
        .sort((a, b) => ORDER[order](b) - ORDER[order](a)),
      global: members === 'all' ? (r.global ?? []).filter(hit) : [],
    }))
    .filter((r) => r.companies.length + r.global.length > 0);
}
