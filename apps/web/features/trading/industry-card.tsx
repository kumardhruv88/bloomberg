'use client';

import { Button, Change } from '@/features/site/ui';
import type { IndustryRow } from '@/lib/api/trading';
import { useId, useState } from 'react';
import { shortName } from './companies';
import { Score } from './parts';

const FIRST = 8;
const BADGE: Record<string, string> = { SENSEX: 'Sensex', NIFTY50: 'Nifty 50' };

export function IndustryCard({
  row: r,
  chosen,
  onStudy,
  onStock,
}: {
  row: IndustryRow;
  chosen: boolean;
  onStudy: () => void;
  onStock: (symbol: string) => void;
}) {
  const [all, setAll] = useState(false);
  const id = useId();
  const shown = all ? r.companies : r.companies.slice(0, FIRST);
  return (
    <li
      className={`flex min-w-0 flex-col rounded-[18px] p-4 ring-1 ${chosen ? 'bg-site-tint ring-site-ink' : 'ring-site-hairline'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[16px] font-semibold text-site-ink">{r.label}</h3>
        <Score value={r.median_score} />
      </div>
      <p className="mt-1 text-[13.5px] text-site-ink-muted">
        {r.count === 1 ? 'One company' : `Middle of ${r.count} companies`}:{' '}
        <Change fraction={r.median_return_1y} decimals={1} /> in a year.{' '}
        {Math.round(r.share_rising * 100)}% rose.
      </p>
      {shown.length > 0 && (
        <ul id={id} className="mt-3 divide-y divide-site-hairline">
          {shown.map((c) => (
            <li key={c.symbol}>
              <button
                type="button"
                onClick={() => onStock(c.symbol)}
                className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-[8px] px-1.5 text-left hover:bg-site-tint"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[14px] text-site-ink">
                    {shortName(c.name)}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-[13px]">
                  {c.indices
                    .filter((i) => BADGE[i])
                    .map((i) => (
                      <span
                        key={i}
                        className="hidden rounded-full bg-site-cloud px-2 py-0.5 text-[12px] text-site-ink-muted sm:inline"
                      >
                        {BADGE[i]}
                      </span>
                    ))}
                  <Change fraction={c.return_1y} decimals={1} className="w-16 text-right" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {r.companies.length > FIRST && (
        <button
          type="button"
          aria-expanded={all}
          aria-controls={id}
          onClick={() => setAll(!all)}
          className="mt-1 min-h-[40px] self-start px-1.5 text-[13.5px] font-medium text-site-tide hover:underline"
        >
          {all ? 'Show fewer' : `Show all ${r.companies.length}`}
        </button>
      )}
      {r.global && r.global.length > 0 && (
        <div className="mt-2">
          <p className="text-[13px] text-site-ink-muted">Active in India, listed in the US</p>
          <p className="mt-1.5 flex flex-wrap gap-1.5">
            {r.global.map((c) => (
              <button
                key={c.symbol}
                type="button"
                onClick={() => onStock(c.symbol)}
                className="min-h-[32px] rounded-full bg-white px-3 text-[13px] text-site-ink ring-1 ring-site-hairline hover:ring-site-ink"
              >
                {c.name}
              </button>
            ))}
          </p>
        </div>
      )}
      <div className="mt-auto pt-3">
        <Button variant="white" size="sm" onClick={onStudy}>
          Study this industry
        </Button>
      </div>
    </li>
  );
}
