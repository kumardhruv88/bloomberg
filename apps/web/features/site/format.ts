/**
 * Number and date formatting for the public site. Pure functions, no React.
 *
 * Fractions vs percents: the KUBER API sends market moves (`change_pct`, `return_*`) as
 * FRACTIONS (0.0123 = 1.23%), while World Bank / IMF indicators arrive as PERCENT values
 * (3.4 = 3.4%). The two families are named apart so a call site always says which it has:
 *
 *   fraction in → signedPct(0.0123) "+1.23%"   fractionPct(0.0123) "1.23%"
 *   percent in  → pct(3.4) "3.4%"              signedPercent(3.4) "+3.4%"   pp(0.4) "+0.4 pp"
 *
 * Every function returns DASH for null, undefined, NaN or ±Infinity. Negative numbers use the
 * true minus sign (U+2212), which lines up with "+" in tabular figures.
 */

export const DASH = '—';
export const MINUS = '−';

const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

function fixed(v: number, decimals: number, locale = 'en-US'): string {
  return v.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Sign prefix for an already-rounded absolute string; "0.00" never gets a sign. */
function sign(v: number, rounded: string, plus = true): string {
  if (Number(rounded.replace(/,/g, '')) === 0) return '';
  return v < 0 ? MINUS : plus ? '+' : '';
}

// ── plain numbers ─────────────────────────────────────────────────────────────

/** 1234.5 → "1,234.50" */
export function num(value: number | null | undefined, decimals = 2): string {
  if (!ok(value)) return DASH;
  const s = fixed(Math.abs(value), decimals);
  return `${sign(value, s, false)}${s}`;
}

/** 1234.5 → "1,235" */
export function int(value: number | null | undefined): string {
  return num(value, 0);
}

/** Price with precision for its magnitude: 18,234 · 123.45 · 0.4521 · 0.000123 */
export function price(value: number | null | undefined): string {
  if (!ok(value)) return DASH;
  const a = Math.abs(value);
  const d = a >= 1000 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  return num(value, d);
}

const SHORT: [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

/** 1_234_000 → "1.2M"; below 1,000 the number is shown whole. */
export function compact(value: number | null | undefined, decimals = 1): string {
  if (!ok(value)) return DASH;
  const a = Math.abs(value);
  const s = value < 0 ? MINUS : '';
  for (const [n, u] of SHORT) if (a >= n) return `${s}${(a / n).toFixed(decimals)}${u}`;
  return `${s}${Math.round(a)}`;
}

// ── money ─────────────────────────────────────────────────────────────────────

/** $1,234.56 with price() precision. */
export function usd(value: number | null | undefined): string {
  if (!ok(value)) return DASH;
  const p = price(Math.abs(value));
  return `${value < 0 ? MINUS : ''}$${p}`;
}

/** $1.2T · $456.0B · $7.8M */
export function usdCompact(value: number | null | undefined, decimals = 1): string {
  if (!ok(value)) return DASH;
  const c = compact(Math.abs(value), decimals);
  return `${value < 0 ? MINUS : ''}$${c}`;
}

/** Indian grouping: ₹1,08,288 */
export function inr(value: number | null | undefined, decimals = 0): string {
  if (!ok(value)) return DASH;
  return `${value < 0 ? MINUS : ''}₹${fixed(Math.abs(value), decimals, 'en-IN')}`;
}

/** Lakh and crore, the way Indian readers say big rupee sums: ₹4.2 L · ₹1.35 Cr · ₹12,500 */
export function inrCompact(value: number | null | undefined): string {
  if (!ok(value)) return DASH;
  const a = Math.abs(value);
  const s = value < 0 ? MINUS : '';
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(a >= 1e9 ? 0 : 2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)} L`;
  return `${s}₹${fixed(a, 0, 'en-IN')}`;
}

/** Any ISO currency via Intl, narrow symbol: money(1234.5, 'EUR') → "€1,234.50" */
export function money(value: number | null | undefined, currency: string, decimals = 2): string {
  if (!ok(value)) return DASH;
  try {
    const s = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(Math.abs(value));
    return `${value < 0 ? MINUS : ''}${s}`;
  } catch {
    return `${num(value, decimals)} ${currency}`;
  }
}

// ── percentages ───────────────────────────────────────────────────────────────

/** FRACTION → signed percent: 0.0123 → "+1.23%", −0.004 → "−0.40%", 0 → "0.00%" */
export function signedPct(fraction: number | null | undefined, decimals = 2): string {
  if (!ok(fraction)) return DASH;
  const s = Math.abs(fraction * 100).toFixed(decimals);
  return `${sign(fraction, s)}${s}%`;
}

/** FRACTION → percent without "+": 0.0123 → "1.23%" */
export function fractionPct(fraction: number | null | undefined, decimals = 2): string {
  if (!ok(fraction)) return DASH;
  const s = Math.abs(fraction * 100).toFixed(decimals);
  return `${sign(fraction, s, false)}${s}%`;
}

/** PERCENT value → percent: 3.42 → "3.4%" */
export function pct(value: number | null | undefined, decimals = 1): string {
  if (!ok(value)) return DASH;
  const s = Math.abs(value).toFixed(decimals);
  return `${sign(value, s, false)}${s}%`;
}

/** PERCENT value → signed percent: 3.42 → "+3.4%" */
export function signedPercent(value: number | null | undefined, decimals = 1): string {
  if (!ok(value)) return DASH;
  const s = Math.abs(value).toFixed(decimals);
  return `${sign(value, s)}${s}%`;
}

/** Change between two PERCENT values, in percentage points: 0.4 → "+0.4 pp" */
export function pp(value: number | null | undefined, decimals = 1): string {
  if (!ok(value)) return DASH;
  const s = Math.abs(value).toFixed(decimals);
  return `${sign(value, s)}${s} pp`;
}

// ── direction ─────────────────────────────────────────────────────────────────

export type Tone = 'up' | 'down' | 'flat';
export type Better = 'higher' | 'lower' | 'neutral';
export type Verdict = 'good' | 'bad' | 'neutral';

/** Direction of a change. Values that round to zero at `epsilon` are flat. */
export function tone(v: number | null | undefined, epsilon = 0): Tone {
  if (!ok(v) || Math.abs(v) <= epsilon) return 'flat';
  return v > 0 ? 'up' : 'down';
}

/** Whether a move is good news, given which direction is better (inflation up = bad). */
export function verdict(v: number | null | undefined, better: Better = 'higher'): Verdict {
  const t = tone(v);
  if (t === 'flat' || better === 'neutral') return 'neutral';
  return (t === 'up') === (better === 'higher') ? 'good' : 'bad';
}

export const toneText = {
  up: 'text-site-leaf',
  down: 'text-site-coral',
  flat: 'text-site-ink-muted',
} as const;

export const verdictText = {
  good: 'text-site-leaf',
  bad: 'text-site-coral',
  neutral: 'text-site-ink-muted',
} as const;

// ── dates ─────────────────────────────────────────────────────────────────────

/** Parse "2024", "2024-07", "2024-07-01" or a full ISO stamp as UTC. */
export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const s = iso.trim();
  const d = /^\d{4}$/.test(s)
    ? new Date(`${s}-01-01T00:00:00Z`)
    : /^\d{4}-\d{2}$/.test(s)
      ? new Date(`${s}-01T00:00:00Z`)
      : /^\d{4}-\d{2}-\d{2}$/.test(s)
        ? new Date(`${s}T00:00:00Z`)
        : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "15 Dec 2026". Bare years stay years ("2024"); unparseable input is returned as is. */
export function asOfDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  if (/^\d{4}$/.test(iso.trim())) return iso.trim();
  const d = parseDate(iso);
  if (!d) return iso;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "Dec 2026" */
export function monthYear(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return DASH;
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** "Q3 2024" for any date inside the quarter. */
export function quarterLabel(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return DASH;
  return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
}

/** "just now" · "5 min ago" · "3 h ago" · "2 days ago" · then a date. */
export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  const d = parseDate(iso);
  if (!d) return DASH;
  const s = Math.round((now - d.getTime()) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return asOfDate(d.toISOString()) ?? DASH;
}

// ── misc ──────────────────────────────────────────────────────────────────────

/** flagcdn PNG at a fixed width. */
export function flagUrl(
  iso2: string | null | undefined,
  width: 20 | 40 | 80 | 160 | 320 = 80,
): string {
  return `https://flagcdn.com/w${width}/${(iso2 ?? '').toLowerCase()}.png`;
}

/** 1st, 2nd, 3rd, 4th, 11th, 112th */
export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}
