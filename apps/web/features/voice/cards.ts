/**
 * Live "what KUBER is reading" cards: each tool call the voice agent makes becomes a card that
 * shows the data behind what it is saying. Pure functions; the panel renders the models.
 */

export type ToolPhase = 'reading' | 'done' | 'error';

export interface ToolEvent {
  id: string;
  name: string;
  args: Record<string, unknown>;
  phase: ToolPhase;
  label?: string;
  source?: string | null;
  asOf?: string | null;
  result?: unknown;
  error?: string;
}

export interface QuoteRow {
  symbol: string;
  name: string;
  price: string;
  change: number | null;
}
export interface Fact {
  label: string;
  value: string;
  note?: string;
}

export type CardBody =
  | { kind: 'quotes'; rows: QuoteRow[] }
  | { kind: 'history'; change: number | null; points: number[]; range: string; facts: Fact[] }
  | { kind: 'facts'; facts: Fact[] }
  | { kind: 'calc'; expression: string; value: string }
  | { kind: 'pending' }
  | { kind: 'error'; message: string };

export interface CardModel {
  id: string;
  title: string;
  body: CardBody;
  source: string | null;
  asOf: string | null;
}

const TITLES: Record<string, string> = {
  get_quotes: 'Latest prices',
  get_price_history: 'Price history',
  search_securities: 'Matching securities',
  get_company: 'Company profile',
  get_financials: 'Financials',
  get_company_news: 'Company news',
  get_country: 'Country snapshot',
  get_country_outlook: 'IMF outlook',
  rank_countries: 'Country ranking',
  get_world_markets: 'World markets',
  get_movers: 'Biggest movers',
  get_policy_rates: 'Central bank rates',
  get_fx: 'Currencies',
  get_commodities: 'Commodities',
  get_crypto: 'Crypto',
  search_news: 'News',
  web_search: 'Web search',
  stock_ideas: 'Ranked ideas',
  analyse_stock: 'Stock analysis',
  analyse_industry: 'Industry analysis',
  calculate: 'Calculation',
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

export function formatNumber(value: number, currency?: string | null): string {
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${trim(value / 1e12)} tn${currency ? ` ${currency}` : ''}`;
  if (abs >= 1e9) return `${trim(value / 1e9)} bn${currency ? ` ${currency}` : ''}`;
  const digits = abs >= 1000 ? 0 : abs >= 1 ? 2 : 4;
  const text = value.toLocaleString('en-US', { maximumFractionDigits: digits });
  return currency ? `${text} ${currency}` : text;
}

function trim(v: number): string {
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatPct(value: number, signed = true): string {
  const text = `${Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
  if (!signed || value === 0) return text;
  return `${value > 0 ? '+' : '−'}${text}`;
}

function quotes(result: Obj): CardBody | null {
  const list = Array.isArray(result.quotes) ? result.quotes : null;
  if (!list?.length) return null;
  const rows = list
    .filter(isObj)
    .slice(0, 6)
    .map((q) => {
      const last = num(q.last);
      const pct = num(q.change_pct);
      return {
        symbol: str(q.display) ?? str(q.ticker) ?? '?',
        name: str(q.name) ?? '',
        price: last === null ? '—' : formatNumber(last, str(q.currency)),
        change: pct === null ? null : pct * 100,
      };
    });
  return { kind: 'quotes', rows };
}

function history(result: Obj): CardBody | null {
  const closes = Array.isArray(result.sampled_closes) ? result.sampled_closes : null;
  if (!closes) return null;
  const points = closes
    .map((p) => (Array.isArray(p) ? num(p[1]) : null))
    .filter((v): v is number => v !== null);
  const start = isObj(result.start) ? result.start : {};
  const end = isObj(result.end) ? result.end : {};
  const cur = str(result.currency);
  const facts: Fact[] = [];
  const endClose = num(end.close);
  if (endClose !== null) facts.push({ label: 'Last close', value: formatNumber(endClose, cur) });
  const vol = num(result.annualised_volatility_pct);
  if (vol !== null)
    facts.push({ label: 'Volatility', value: formatPct(vol, false), note: 'annualised' });
  return {
    kind: 'history',
    change: num(result.return_pct),
    points,
    range: [str(start.date), str(end.date)].filter(Boolean).join(' to '),
    facts,
  };
}

function indicators(result: Obj): CardBody | null {
  const list = Array.isArray(result.indicators) ? result.indicators : null;
  if (!list?.length) return null;
  const facts: Fact[] = [];
  for (const ind of list.filter(isObj)) {
    const latest = isObj(ind.latest) ? ind.latest : null;
    const value = latest ? num(latest.value) : null;
    if (value === null) continue;
    const unit = str(ind.unit);
    facts.push({
      label: str(ind.label) ?? str(ind.key) ?? '',
      value:
        unit === 'pct'
          ? formatPct(value, false)
          : formatNumber(value, unit === 'usd' ? 'USD' : null),
      note: latest && num(latest.year) !== null ? String(latest.year) : undefined,
    });
    if (facts.length === 6) break;
  }
  return facts.length ? { kind: 'facts', facts } : null;
}

const MAJOR_FX = ['EUR', 'GBP', 'INR', 'JPY', 'CNY', 'AUD'];

function fx(result: Obj): CardBody | null {
  if (!isObj(result.rates)) return null;
  const base = str(result.base) ?? 'USD';
  const facts = MAJOR_FX.filter((c) => c !== base && num((result.rates as Obj)[c]) !== null).map(
    (c) => ({ label: `${base} to ${c}`, value: formatNumber(num((result.rates as Obj)[c])!) }),
  );
  return facts.length ? { kind: 'facts', facts } : null;
}

/** Top-level numbers and short strings, for tools without a dedicated layout. */
function generic(result: unknown): CardBody | null {
  const first = Array.isArray(result) ? result.find(isObj) : result;
  if (!isObj(first)) return null;
  const pool = Array.isArray(first.results) ? first.results.find(isObj) : first;
  if (!isObj(pool)) return null;
  const facts: Fact[] = [];
  for (const [k, v] of Object.entries(pool)) {
    if (k === 'note' || k.endsWith('_id')) continue;
    const n = num(v);
    const s = str(v);
    if (n !== null) facts.push({ label: humanise(k), value: formatNumber(n) });
    else if (s && s.length <= 40) facts.push({ label: humanise(k), value: s });
    if (facts.length === 5) break;
  }
  return facts.length ? { kind: 'facts', facts } : null;
}

export function humanise(key: string): string {
  const words = key.replace(/_pct$/, ' %').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function cardFor(e: ToolEvent): CardModel {
  const base = {
    id: e.id,
    title: titleFor(e),
    source: e.source ?? null,
    asOf: e.asOf ? e.asOf.slice(0, 10) : null,
  };
  if (e.phase === 'reading') return { ...base, body: { kind: 'pending' } };
  if (e.phase === 'error' || e.error) {
    return { ...base, body: { kind: 'error', message: e.error ?? 'No data for this request.' } };
  }
  const r = e.result;
  if (e.name === 'calculate' && isObj(r)) {
    const v = num(r.result);
    return {
      ...base,
      body: {
        kind: 'calc',
        expression: str(r.expression) ?? '',
        value: v === null ? '—' : formatNumber(v),
      },
    };
  }
  const body = (isObj(r) && (quotes(r) ?? history(r) ?? indicators(r) ?? fx(r))) || generic(r);
  return { ...base, body: body ?? { kind: 'facts', facts: [] } };
}

function titleFor(e: ToolEvent): string {
  const subject =
    str(e.args.symbol) ??
    str(e.args.code) ??
    (Array.isArray(e.args.symbols)
      ? e.args.symbols.filter((s) => typeof s === 'string').join(', ')
      : null) ??
    str(e.args.query);
  const title = TITLES[e.name] ?? 'KUBER data';
  return subject ? `${title}: ${subject}` : title;
}
