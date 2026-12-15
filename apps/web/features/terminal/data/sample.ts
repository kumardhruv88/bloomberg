/**
 * SAMPLE DATA — placeholder universe used until the ingest pipeline (Sprint 2–4) is live.
 * Prices and fundamentals are approximate, static, and NOT live market data.
 * Every view rendering this data shows a "Sample data" footer.
 */
import type { AssetClass, Market, SecurityRef } from '@kuber/core';

export const SAMPLE_SOURCE = 'Sample data (not live)';

export interface SampleSecurity {
  ticker: string;
  market?: Market;
  assetClass: AssetClass;
  name: string;
  exchange: string;
  currency: string;
  sector?: string;
  industry?: string;
  price: number;
  prevClose: number;
  volume?: number;
  mktCap?: number;
  pe?: number;
  divYield?: number;
  high52: number;
  low52: number;
  hq?: string;
  employees?: number;
  founded?: number;
  website?: string;
  description?: string;
  region?: 'Americas' | 'EMEA' | 'Asia-Pacific';
}

export const UNIVERSE: SampleSecurity[] = [
  // ── US equities
  {
    ticker: 'AAPL',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Apple Inc',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Information Technology',
    industry: 'Technology Hardware',
    price: 248.13,
    prevClose: 245.82,
    volume: 51_230_000,
    mktCap: 3.74e12,
    pe: 37.8,
    divYield: 0.004,
    high52: 260.1,
    low52: 164.08,
    hq: 'Cupertino, CA',
    employees: 164_000,
    founded: 1976,
    website: 'apple.com',
    description:
      'Designs and sells smartphones, personal computers, tablets, wearables and accessories, and a growing portfolio of subscription services.',
  },
  {
    ticker: 'MSFT',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Microsoft Corp',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Information Technology',
    industry: 'Software',
    price: 447.27,
    prevClose: 449.56,
    volume: 19_870_000,
    mktCap: 3.33e12,
    pe: 36.9,
    divYield: 0.0074,
    high52: 468.35,
    low52: 385.58,
    hq: 'Redmond, WA',
    employees: 228_000,
    founded: 1975,
    website: 'microsoft.com',
    description:
      'Develops software, cloud infrastructure (Azure), productivity applications, gaming and devices.',
  },
  {
    ticker: 'NVDA',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'NVIDIA Corp',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Information Technology',
    industry: 'Semiconductors',
    price: 134.25,
    prevClose: 131.6,
    volume: 228_400_000,
    mktCap: 3.29e12,
    pe: 52.4,
    divYield: 0.0003,
    high52: 152.89,
    low52: 47.32,
    hq: 'Santa Clara, CA',
    employees: 29_600,
    founded: 1993,
    website: 'nvidia.com',
    description:
      'Designs GPUs and accelerated-computing platforms for data centres, AI, gaming and automotive.',
  },
  {
    ticker: 'AMZN',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Amazon.com Inc',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Consumer Discretionary',
    industry: 'Broadline Retail',
    price: 227.46,
    prevClose: 228.97,
    volume: 38_120_000,
    mktCap: 2.39e12,
    pe: 48.6,
    high52: 231.2,
    low52: 144.05,
    hq: 'Seattle, WA',
    employees: 1_551_000,
    founded: 1994,
    website: 'amazon.com',
    description: 'Online retail, third-party marketplace, advertising and cloud computing (AWS).',
  },
  {
    ticker: 'GOOGL',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Alphabet Inc Class A',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Communication Services',
    industry: 'Interactive Media',
    price: 189.82,
    prevClose: 191.38,
    volume: 27_640_000,
    mktCap: 2.33e12,
    pe: 25.2,
    divYield: 0.0042,
    high52: 193.31,
    low52: 130.67,
    hq: 'Mountain View, CA',
    employees: 181_000,
    founded: 1998,
    website: 'abc.xyz',
    description: 'Search, advertising, YouTube, Android, Google Cloud and other bets.',
  },
  {
    ticker: 'META',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Meta Platforms Inc',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Communication Services',
    industry: 'Interactive Media',
    price: 620.35,
    prevClose: 611.94,
    volume: 11_090_000,
    mktCap: 1.57e12,
    pe: 29.1,
    divYield: 0.0032,
    high52: 638.4,
    low52: 340.01,
    hq: 'Menlo Park, CA',
    employees: 72_400,
    founded: 2004,
    website: 'meta.com',
    description: 'Social platforms (Facebook, Instagram, WhatsApp) and reality-labs hardware.',
  },
  {
    ticker: 'TSLA',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Tesla Inc',
    exchange: 'NASDAQ',
    currency: 'USD',
    sector: 'Consumer Discretionary',
    industry: 'Automobiles',
    price: 436.23,
    prevClose: 424.77,
    volume: 89_350_000,
    mktCap: 1.4e12,
    pe: 118.3,
    high52: 488.54,
    low52: 138.8,
    hq: 'Austin, TX',
    employees: 140_500,
    founded: 2003,
    website: 'tesla.com',
    description: 'Electric vehicles, energy storage and solar products.',
  },
  {
    ticker: 'JPM',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'JPMorgan Chase & Co',
    exchange: 'NYSE',
    currency: 'USD',
    sector: 'Financials',
    industry: 'Banks',
    price: 241.77,
    prevClose: 242.79,
    volume: 8_310_000,
    mktCap: 6.8e11,
    pe: 13.4,
    divYield: 0.0207,
    high52: 254.31,
    low52: 164.3,
    hq: 'New York, NY',
    employees: 316_000,
    founded: 1799,
    website: 'jpmorganchase.com',
    description:
      'Global universal bank: consumer & community banking, corporate & investment bank, asset & wealth management.',
  },
  {
    ticker: 'GS',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Goldman Sachs Group Inc',
    exchange: 'NYSE',
    currency: 'USD',
    sector: 'Financials',
    industry: 'Capital Markets',
    price: 578.41,
    prevClose: 583.2,
    volume: 1_920_000,
    mktCap: 1.81e11,
    pe: 16.9,
    divYield: 0.0207,
    high52: 612.73,
    low52: 372.07,
    hq: 'New York, NY',
    employees: 46_500,
    founded: 1869,
    website: 'goldmansachs.com',
    description: 'Investment banking, global markets, asset and wealth management.',
  },
  {
    ticker: 'V',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Visa Inc Class A',
    exchange: 'NYSE',
    currency: 'USD',
    sector: 'Financials',
    industry: 'Payment Services',
    price: 318.66,
    prevClose: 316.02,
    volume: 6_050_000,
    mktCap: 6.2e11,
    pe: 32.7,
    divYield: 0.0074,
    high52: 321.62,
    low52: 252.7,
    hq: 'San Francisco, CA',
    employees: 31_600,
    founded: 1958,
    website: 'visa.com',
    description: 'Global electronic payments network.',
  },
  {
    ticker: 'BRK.B',
    market: 'US',
    assetClass: 'EQUITY',
    name: 'Berkshire Hathaway Inc Class B',
    exchange: 'NYSE',
    currency: 'USD',
    sector: 'Financials',
    industry: 'Multi-Sector Holdings',
    price: 459.1,
    prevClose: 461.38,
    volume: 3_410_000,
    mktCap: 9.9e11,
    pe: 9.4,
    high52: 491.67,
    low52: 357.31,
    hq: 'Omaha, NE',
    employees: 392_400,
    founded: 1839,
    website: 'berkshirehathaway.com',
    description:
      'Conglomerate with insurance, railroad, utilities, manufacturing and a large equity portfolio.',
  },
  // ── India equities
  {
    ticker: 'RELIANCE',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'Reliance Industries Ltd',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Energy',
    industry: 'Oil, Gas & Consumable Fuels',
    price: 1287.4,
    prevClose: 1302.0,
    volume: 9_870_000,
    mktCap: 1.742e13,
    pe: 25.6,
    divYield: 0.0039,
    high52: 1608.95,
    low52: 1201.5,
    hq: 'Mumbai',
    employees: 347_000,
    founded: 1966,
    website: 'ril.com',
    description:
      'Conglomerate spanning oil-to-chemicals, retail, digital services (Jio) and new energy.',
  },
  {
    ticker: 'TCS',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'Tata Consultancy Services Ltd',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Information Technology',
    industry: 'IT Services',
    price: 4361.25,
    prevClose: 4320.6,
    volume: 1_980_000,
    mktCap: 1.578e13,
    pe: 33.1,
    divYield: 0.0168,
    high52: 4592.25,
    low52: 3591.5,
    hq: 'Mumbai',
    employees: 607_000,
    founded: 1968,
    website: 'tcs.com',
    description: 'IT services, consulting and business solutions.',
  },
  {
    ticker: 'HDFCBANK',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'HDFC Bank Ltd',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Financials',
    industry: 'Banks',
    price: 1821.05,
    prevClose: 1821.05,
    volume: 7_220_000,
    mktCap: 1.39e13,
    pe: 20.3,
    divYield: 0.011,
    high52: 1880.0,
    low52: 1363.55,
    hq: 'Mumbai',
    employees: 213_000,
    founded: 1994,
    website: 'hdfcbank.com',
    description: "India's largest private-sector bank by assets.",
  },
  {
    ticker: 'INFY',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'Infosys Ltd',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Information Technology',
    industry: 'IT Services',
    price: 1937.8,
    prevClose: 1925.1,
    volume: 4_510_000,
    mktCap: 8.04e12,
    pe: 29.8,
    divYield: 0.0216,
    high52: 2006.45,
    low52: 1358.35,
    hq: 'Bengaluru',
    employees: 317_000,
    founded: 1981,
    website: 'infosys.com',
    description: 'Digital services and consulting.',
  },
  {
    ticker: 'ICICIBANK',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'ICICI Bank Ltd',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Financials',
    industry: 'Banks',
    price: 1347.6,
    prevClose: 1336.9,
    volume: 10_340_000,
    mktCap: 9.5e12,
    pe: 19.7,
    divYield: 0.0074,
    high52: 1362.35,
    low52: 970.0,
    hq: 'Vadodara / Mumbai',
    employees: 141_000,
    founded: 1994,
    website: 'icicibank.com',
    description: 'Private-sector bank offering retail, corporate and treasury services.',
  },
  {
    ticker: 'SBIN',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'State Bank of India',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Financials',
    industry: 'Banks',
    price: 857.15,
    prevClose: 868.45,
    volume: 12_880_000,
    mktCap: 7.65e12,
    pe: 10.2,
    divYield: 0.016,
    high52: 912.0,
    low52: 600.65,
    hq: 'Mumbai',
    employees: 232_000,
    founded: 1806,
    website: 'sbi.co.in',
    description: "India's largest public-sector bank.",
  },
  {
    ticker: 'BAJFINANCE',
    market: 'IN',
    assetClass: 'EQUITY',
    name: 'Bajaj Finance Ltd',
    exchange: 'NSE',
    currency: 'INR',
    sector: 'Financials',
    industry: 'Consumer Finance (NBFC)',
    price: 7166.3,
    prevClose: 7040.85,
    volume: 1_120_000,
    mktCap: 4.44e12,
    pe: 28.4,
    divYield: 0.005,
    high52: 7830.0,
    low52: 6187.8,
    hq: 'Pune',
    employees: 53_800,
    founded: 1987,
    website: 'bajajfinserv.in',
    description: 'Non-banking financial company focused on consumer, SME and commercial lending.',
  },
  // ── Indices
  {
    ticker: 'SPX',
    assetClass: 'INDEX',
    name: 'S&P 500 Index',
    exchange: 'INDEX',
    currency: 'USD',
    price: 6051.09,
    prevClose: 6037.59,
    high52: 6099.97,
    low52: 4682.11,
    region: 'Americas',
  },
  {
    ticker: 'NDX',
    assetClass: 'INDEX',
    name: 'Nasdaq 100 Index',
    exchange: 'INDEX',
    currency: 'USD',
    price: 21780.25,
    prevClose: 21612.91,
    high52: 21830.17,
    low52: 16542.03,
    region: 'Americas',
  },
  {
    ticker: 'INDU',
    assetClass: 'INDEX',
    name: 'Dow Jones Industrial Average',
    exchange: 'INDEX',
    currency: 'USD',
    price: 43828.06,
    prevClose: 43914.12,
    high52: 45073.63,
    low52: 37122.95,
    region: 'Americas',
  },
  {
    ticker: 'NIFTY',
    assetClass: 'INDEX',
    name: 'NIFTY 50 Index',
    exchange: 'NSE',
    currency: 'INR',
    price: 24768.3,
    prevClose: 24548.7,
    high52: 26277.35,
    low52: 21137.2,
    region: 'Asia-Pacific',
  },
  {
    ticker: 'SENSEX',
    assetClass: 'INDEX',
    name: 'S&P BSE Sensex',
    exchange: 'BSE',
    currency: 'INR',
    price: 82133.12,
    prevClose: 81289.96,
    high52: 85978.25,
    low52: 70001.6,
    region: 'Asia-Pacific',
  },
  {
    ticker: 'UKX',
    assetClass: 'INDEX',
    name: 'FTSE 100 Index',
    exchange: 'LSE',
    currency: 'GBP',
    price: 8300.33,
    prevClose: 8311.76,
    high52: 8474.41,
    low52: 7404.08,
    region: 'EMEA',
  },
  {
    ticker: 'DAX',
    assetClass: 'INDEX',
    name: 'DAX Index',
    exchange: 'XETRA',
    currency: 'EUR',
    price: 20405.92,
    prevClose: 20399.16,
    high52: 20522.83,
    low52: 16345.02,
    region: 'EMEA',
  },
  {
    ticker: 'NKY',
    assetClass: 'INDEX',
    name: 'Nikkei 225',
    exchange: 'JPX',
    currency: 'JPY',
    price: 39470.44,
    prevClose: 39849.14,
    high52: 42426.77,
    low52: 31156.12,
    region: 'Asia-Pacific',
  },
  {
    ticker: 'HSI',
    assetClass: 'INDEX',
    name: 'Hang Seng Index',
    exchange: 'HKEX',
    currency: 'HKD',
    price: 19971.24,
    prevClose: 20155.05,
    high52: 23241.74,
    low52: 14794.16,
    region: 'Asia-Pacific',
  },
  // ── FX
  {
    ticker: 'EURUSD',
    assetClass: 'FX',
    name: 'Euro / US Dollar',
    exchange: 'FX',
    currency: 'USD',
    price: 1.0503,
    prevClose: 1.0499,
    high52: 1.1214,
    low52: 1.0335,
  },
  {
    ticker: 'USDINR',
    assetClass: 'FX',
    name: 'US Dollar / Indian Rupee',
    exchange: 'FX',
    currency: 'INR',
    price: 84.82,
    prevClose: 84.79,
    high52: 84.88,
    low52: 82.65,
  },
  {
    ticker: 'USDJPY',
    assetClass: 'FX',
    name: 'US Dollar / Japanese Yen',
    exchange: 'FX',
    currency: 'JPY',
    price: 153.65,
    prevClose: 152.62,
    high52: 161.95,
    low52: 139.58,
  },
  {
    ticker: 'GBPUSD',
    assetClass: 'FX',
    name: 'British Pound / US Dollar',
    exchange: 'FX',
    currency: 'USD',
    price: 1.2617,
    prevClose: 1.2621,
    high52: 1.3434,
    low52: 1.2299,
  },
  // ── Crypto
  {
    ticker: 'BTCUSD',
    assetClass: 'CRYPTO',
    name: 'Bitcoin / US Dollar',
    exchange: 'CRYPTO',
    currency: 'USD',
    price: 104_250,
    prevClose: 101_420,
    volume: 42_100,
    high52: 106_533,
    low52: 40_200,
  },
  {
    ticker: 'ETHUSD',
    assetClass: 'CRYPTO',
    name: 'Ether / US Dollar',
    exchange: 'CRYPTO',
    currency: 'USD',
    price: 3_985.4,
    prevClose: 3_902.1,
    volume: 512_000,
    high52: 4_093,
    low52: 2_120,
  },
  // ── Rates
  {
    ticker: 'US10Y',
    assetClass: 'GOVT',
    name: 'US Treasury 10Y Yield',
    exchange: 'GOVT',
    currency: 'USD',
    price: 4.398,
    prevClose: 4.333,
    high52: 4.739,
    low52: 3.603,
  },
];

/** Ticker-tape order. */
export const TAPE = [
  'SPX',
  'NDX',
  'INDU',
  'NIFTY',
  'SENSEX',
  'UKX',
  'DAX',
  'NKY',
  'HSI',
  'US10Y',
  'EURUSD',
  'USDINR',
  'USDJPY',
  'BTCUSD',
  'ETHUSD',
];

export function findSecurity(ref: SecurityRef | undefined): SampleSecurity | undefined {
  if (!ref) return undefined;
  const t = ref.ticker.toUpperCase();
  return UNIVERSE.find(
    (s) =>
      s.ticker === t &&
      (ref.market === undefined || s.market === undefined || s.market === ref.market),
  );
}

export function toRef(s: SampleSecurity): SecurityRef {
  return {
    ticker: s.ticker,
    ...(s.market ? { market: s.market } : {}),
    ...(s.assetClass !== 'EQUITY' ? { assetClass: s.assetClass } : {}),
  };
}

export function securityLabel(s: SampleSecurity): string {
  return s.market ? `${s.ticker} ${s.market}` : s.ticker;
}

export const change = (s: SampleSecurity) => s.price - s.prevClose;
export const changePct = (s: SampleSecurity) => (s.price - s.prevClose) / s.prevClose;

export function priceDecimals(s: SampleSecurity): number {
  if (s.assetClass === 'FX') return s.price < 10 ? 4 : 2;
  if (s.assetClass === 'GOVT') return 3;
  return 2;
}

// ── Deterministic synthetic history (seeded random walk ending at the current price)

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SampleBar {
  time: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const DAILY_VOL: Partial<Record<AssetClass, number>> = {
  EQUITY: 0.017,
  INDEX: 0.009,
  FX: 0.004,
  CRYPTO: 0.032,
  GOVT: 0.012,
};

const barCache = new Map<string, SampleBar[]>();

export function sampleBars(s: SampleSecurity, days = 760): SampleBar[] {
  const key = `${s.ticker}:${days}`;
  const cached = barCache.get(key);
  if (cached) return cached;

  const rand = mulberry32(hash(s.ticker));
  const vol = DAILY_VOL[s.assetClass] ?? 0.015;
  const tradesWeekends = s.assetClass === 'CRYPTO';

  // Build dates backwards from a fixed anchor so output is stable across renders.
  const dates: string[] = [];
  const d = new Date(Date.UTC(2026, 11, 15));
  while (dates.length < days) {
    const dow = d.getUTCDay();
    if (tradesWeekends || (dow !== 0 && dow !== 6)) dates.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  dates.reverse();

  // Walk backwards from the current close.
  const closes = new Array<number>(days);
  closes[days - 1] = s.price;
  for (let i = days - 2; i >= 0; i--) {
    const shock = (rand() + rand() + rand() - 1.5) * 2 * vol; // ~N(0, vol)
    const drift = 0.0003;
    closes[i] = closes[i + 1]! / Math.exp(shock + drift);
  }

  const baseVol = s.volume ?? 1_000_000;
  const bars = dates.map((time, i) => {
    const close = closes[i]!;
    const open = i === 0 ? close : closes[i - 1]! * (1 + (rand() - 0.5) * vol * 0.6);
    const high = Math.max(open, close) * (1 + rand() * vol * 0.8);
    const low = Math.min(open, close) * (1 - rand() * vol * 0.8);
    const volume = Math.round(baseVol * (0.6 + rand() * 0.9));
    return { time, open, high, low, close, volume };
  });
  barCache.set(key, bars);
  return bars;
}
