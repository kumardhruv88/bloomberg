'use client';

import { useMemo } from 'react';
import { inr, price, signedPct, tone, toneText, usd } from './format';
import { useCommodities, useCrypto, useFxMonitor, useWorldMarkets } from './hooks';
import { cx } from './ui';

/**
 * The live market tape (docs/20 §4.8, §7.1): country markets, BTC/ETH, gold, silver and FX in a
 * marquee that pauses on hover, with edge fades. Moves are FRACTIONS from the API.
 * Moved out of the nav so pages that don't need prices don't fetch them; the homepage uses it
 * under the hero.
 */

export interface Tick {
  key: string;
  label: string;
  value: string;
  /** Fractional change (0.012 = +1.2%). */
  change: number | null;
}

const MARKETS = ['SPY', 'INDA', 'EWJ', 'EWG', 'EWU', 'MCHI', 'EWZ'];
const PAIRS = ['USDINR', 'EURUSD', 'GBPUSD', 'USDJPY'];

export function useTicks(): { ticks: Tick[]; loading: boolean; failed: boolean } {
  const crypto = useCrypto();
  const metals = useCommodities();
  const fx = useFxMonitor();
  const markets = useWorldMarkets();

  const ticks = useMemo(() => {
    const out: Tick[] = [];
    for (const t of markets.data?.data ?? []) {
      if (!MARKETS.includes(t.ticker)) continue;
      out.push({ key: t.ticker, label: t.name, value: usd(t.last), change: t.change_pct });
    }
    for (const sym of ['BTC', 'ETH']) {
      const c = crypto.data?.data.coins.find((x) => x.symbol === sym);
      if (c)
        out.push({
          key: sym,
          label: c.name ?? sym,
          value: usd(c.price),
          // CoinGecko sends 24h change in percent; convert to a fraction like everything else.
          change: c.change_24h == null ? null : c.change_24h / 100,
        });
    }
    const m = metals.data?.data;
    const gold = m?.items.find((i) => i.key === 'gold');
    const silver = m?.items.find((i) => i.key === 'silver');
    if (gold)
      out.push({ key: 'gold', label: 'Gold', value: usd(gold.price), change: gold.change_pct });
    if (m?.gold_inr_10g)
      out.push({
        key: 'gold-inr',
        label: 'Gold, 10 g',
        value: inr(m.gold_inr_10g),
        change: gold?.change_pct ?? null,
      });
    if (silver)
      out.push({
        key: 'silver',
        label: 'Silver',
        value: usd(silver.price),
        change: silver.change_pct,
      });
    for (const r of fx.data?.data ?? []) {
      if (r.last == null || !PAIRS.includes(r.ticker)) continue;
      out.push({
        key: r.ticker,
        label: `${r.ticker.slice(0, 3)}/${r.ticker.slice(3)}`,
        value: price(r.last),
        change: r.change_pct,
      });
    }
    return out;
  }, [crypto.data, metals.data, fx.data, markets.data]);

  const all = [crypto, metals, fx, markets];
  return {
    ticks,
    loading: ticks.length === 0 && all.some((q) => q.isPending),
    failed: ticks.length === 0 && all.every((q) => q.isError),
  };
}

export function MarketTape({ className }: { className?: string }) {
  const { ticks, loading, failed } = useTicks();
  if (failed)
    return (
      <p className={cx('py-2 text-center text-[13px] text-site-ink-faint', className)}>
        Live prices are offline right now.
      </p>
    );
  if (loading || ticks.length === 0)
    return (
      <div className={cx('flex items-center justify-center gap-8 py-2', className)} aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="skeleton h-2.5 w-28 rounded-full" />
        ))}
      </div>
    );
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {ticks.map((t) => {
        const d = tone(t.change);
        return (
          <li key={t.key} className="flex items-baseline gap-2 text-[13px] whitespace-nowrap">
            <span className="text-site-ink-muted">{t.label}</span>
            <span className="tabular font-medium text-site-ink">{t.value}</span>
            <span className={cx('tabular', toneText[d])}>
              <span aria-hidden className="text-[0.72em]">
                {d === 'up' ? '▲ ' : d === 'down' ? '▼ ' : ''}
              </span>
              {signedPct(t.change)}
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div
      data-loop
      className={cx('site-marquee relative flex overflow-hidden py-2', className)}
      aria-label="Live market prices"
    >
      <div className="site-tape flex">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
