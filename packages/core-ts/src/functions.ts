/**
 * Function registry — the single source of truth for terminal functions.
 * Mirrors docs/03-function-catalog.md. Adding a function = adding a row here first.
 */

export type FunctionCategory =
  | 'company'
  | 'price'
  | 'markets'
  | 'macro'
  | 'news'
  | 'analytics'
  | 'portfolio'
  | 'derivatives'
  | 'ai'
  | 'utility';

export type Phase = 'P0' | 'P1' | 'P2';

export interface FunctionMeta {
  /** Command mnemonic, upper-case, 1–6 chars. */
  mnemonic: string;
  name: string;
  description: string;
  category: FunctionCategory;
  /** Whether a security must be loaded for this function to run. */
  requiresSecurity: boolean;
  phase: Phase;
  /** Extra search keywords for autocomplete. */
  keywords?: string[];
}

export const FUNCTIONS: readonly FunctionMeta[] = [
  // Security & company
  {
    mnemonic: 'DES',
    name: 'Description',
    description: 'Company profile and key statistics',
    category: 'company',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['profile', 'overview', 'about'],
  },
  {
    mnemonic: 'Q',
    name: 'Quote',
    description: 'Detailed quote',
    category: 'price',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['price', 'last'],
  },
  {
    mnemonic: 'FA',
    name: 'Financial Analysis',
    description: 'Income statement, balance sheet, cash flow and ratios',
    category: 'company',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['financials', 'income', 'balance', 'cash flow', 'ratios', 'revenue'],
  },
  {
    mnemonic: 'CF',
    name: 'Company Filings',
    description: 'Regulatory filings (10-K, 10-Q, 8-K, annual reports)',
    category: 'company',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['filings', 'sec', '10-k', 'annual report'],
  },
  {
    mnemonic: 'CN',
    name: 'Company News',
    description: 'Headlines for the loaded security, with news-flow chart',
    category: 'news',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['news', 'headlines'],
  },
  {
    mnemonic: 'MGMT',
    name: 'Management',
    description: 'Executives and board',
    category: 'company',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['ceo', 'board', 'officers'],
  },
  {
    mnemonic: 'ANR',
    name: 'Analyst Recommendations',
    description: 'Buy, hold and sell ratings by month, with the consensus',
    category: 'company',
    requiresSecurity: true,
    phase: 'P2',
    keywords: ['analyst', 'rating', 'consensus', 'recommendation'],
  },
  {
    mnemonic: 'IPO',
    name: 'IPO Calendar',
    description: 'Upcoming, priced and withdrawn US IPOs',
    category: 'company',
    requiresSecurity: false,
    phase: 'P2',
    keywords: ['ipo', 'listing', 'spac'],
  },
  {
    mnemonic: 'HDS',
    name: 'Holders & Insiders',
    description: 'Insider transactions (Form 4) with net buying and selling; 13F holders later',
    category: 'company',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['ownership', '13f', 'insiders', 'form 4', 'insider buying'],
  },
  {
    mnemonic: 'ERN',
    name: 'Earnings',
    description:
      'Earnings history, EPS surprises and next report date; without a security, the earnings calendar',
    category: 'company',
    // Without a security ERN shows the market-wide earnings calendar.
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['eps', 'results', 'surprise', 'earnings calendar', 'reporting'],
  },
  {
    mnemonic: 'DVD',
    name: 'Dividends',
    description: 'Dividend and split history',
    category: 'company',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['dividend', 'split', 'yield'],
  },
  {
    mnemonic: 'RV',
    name: 'Relative Value',
    description: 'Peer comparison: price, valuation multiples, margins and growth',
    category: 'company',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['peers', 'comps', 'comparables', 'valuation', 'multiples'],
  },
  // Price & charts
  {
    mnemonic: 'GP',
    name: 'Price Graph',
    description: 'Daily, weekly and monthly price chart',
    category: 'price',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['chart', 'graph', 'candles'],
  },
  {
    mnemonic: 'GIP',
    name: 'Intraday Graph',
    description: 'Intraday price chart',
    category: 'price',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['intraday', 'chart'],
  },
  {
    mnemonic: 'HP',
    name: 'Historical Prices',
    description: 'Historical price table',
    category: 'price',
    requiresSecurity: true,
    phase: 'P0',
    keywords: ['history', 'ohlc', 'table'],
  },
  {
    mnemonic: 'COMP',
    name: 'Compare Returns',
    description: 'Compare up to five securities',
    category: 'price',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['compare', 'performance'],
  },
  {
    mnemonic: 'TECH',
    name: 'Technical Summary',
    description: 'Technical signals and key levels',
    category: 'price',
    requiresSecurity: true,
    phase: 'P1',
    keywords: ['rsi', 'macd', 'technicals'],
  },
  // Markets
  {
    mnemonic: 'WEI',
    name: 'World Equity Indices',
    description: 'Global stock indices by region',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['indices', 'world', 'global'],
  },
  {
    mnemonic: 'MOST',
    name: 'Most Active',
    description: 'Most active, gainers and losers',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['movers', 'gainers', 'losers'],
  },
  {
    mnemonic: 'IMAP',
    name: 'Heatmap',
    description: 'Sector and stock heatmap',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['heatmap', 'treemap', 'sectors'],
  },
  {
    mnemonic: 'SECT',
    name: 'Sector Performance',
    description: 'Sector performance board',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'WCRS',
    name: 'World Currencies',
    description: 'FX cross-rate matrix',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['fx', 'currencies', 'forex'],
  },
  {
    mnemonic: 'GLCO',
    name: 'Global Commodities',
    description: 'Commodities board',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['oil', 'gold', 'commodities'],
  },
  {
    mnemonic: 'CRYP',
    name: 'Crypto Monitor',
    description: 'Live crypto prices',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['bitcoin', 'crypto'],
  },
  {
    mnemonic: 'W',
    name: 'Watchlist',
    description: 'Your watchlists',
    category: 'markets',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['watchlist', 'monitor'],
  },
  // Macro
  {
    mnemonic: 'ECO',
    name: 'Economic Calendar',
    description: 'Upcoming economic releases',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['calendar', 'cpi', 'gdp', 'releases'],
  },
  {
    mnemonic: 'ECST',
    name: 'Country Statistics',
    description: 'Economic indicators by country',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'YC',
    name: 'Yield Curve',
    description: 'Government yield curves',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['yields', 'treasury', 'bonds'],
  },
  {
    mnemonic: 'FRED',
    name: 'FRED Series',
    description: 'Any FRED economic series',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'CBNK',
    name: 'Central Banks',
    description: 'Policy rates by country with the last move, real rate and 10-year yield',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P2',
  },
  {
    mnemonic: 'SPRD',
    name: 'Rate Spreads',
    description: 'Yield-curve and cross-country spreads over time: 2s10s, 3m10y, US-India',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P2',
    keywords: ['spread', '2s10s', 'inversion', 'curve'],
  },
  {
    mnemonic: 'FEAR',
    name: 'Risk Gauges',
    description: 'VIX, high-yield spread, dollar index and gold-to-copper',
    category: 'macro',
    requiresSecurity: false,
    phase: 'P2',
    keywords: ['vix', 'fear', 'stress', 'risk'],
  },
  // News
  {
    mnemonic: 'TOP',
    name: 'Top News',
    description: 'Top headlines',
    category: 'news',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['headlines', 'news'],
  },
  {
    mnemonic: 'N',
    name: 'News Search',
    description: 'Search all news by keyword, topic and country',
    category: 'news',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['news', 'search'],
  },
  {
    mnemonic: 'NI',
    name: 'News by Topic',
    description: 'News filtered by topic or industry',
    category: 'news',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['topics', 'industry', 'sector news', 'crypto', 'm&a'],
  },
  // Analytics
  {
    mnemonic: 'EQS',
    name: 'Equity Screener',
    description: 'Screen stocks by fundamentals and technicals',
    category: 'analytics',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['screener', 'screen', 'filter'],
  },
  {
    mnemonic: 'CORR',
    name: 'Correlation Matrix',
    description: 'Correlation between securities',
    category: 'analytics',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'VOLA',
    name: 'Volatility',
    description: 'Realised volatility over several windows, with a volatility cone',
    category: 'analytics',
    requiresSecurity: true,
    phase: 'P2',
    keywords: ['volatility', 'vol', 'cone', 'risk'],
  },
  // Portfolio
  {
    mnemonic: 'PORT',
    name: 'Portfolio Analytics',
    description: 'Returns, attribution and risk',
    category: 'portfolio',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['portfolio', 'holdings', 'pnl'],
  },
  {
    mnemonic: 'PRTU',
    name: 'Portfolio Editor',
    description: 'Edit or import holdings',
    category: 'portfolio',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'RISK',
    name: 'Risk',
    description: 'VaR and stress scenarios',
    category: 'portfolio',
    requiresSecurity: false,
    phase: 'P1',
    keywords: ['var', 'stress'],
  },
  // Derivatives
  {
    mnemonic: 'OMON',
    name: 'Option Monitor',
    description: 'Option chain',
    category: 'derivatives',
    requiresSecurity: true,
    phase: 'P2',
    keywords: ['options', 'chain'],
  },
  // AI
  {
    mnemonic: 'ASK',
    name: 'Ask KUBER',
    description: 'AI analyst with cited answers',
    category: 'ai',
    requiresSecurity: false,
    phase: 'P0',
    keywords: ['ai', 'chat', 'assistant'],
  },
  {
    mnemonic: 'NOTE',
    name: 'Notes',
    description: 'Agent notes inbox',
    category: 'ai',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'AGNT',
    name: 'Agents',
    description: 'Agent configuration and run history',
    category: 'ai',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'SUMM',
    name: 'Summarise',
    description: 'AI summary of the current panel',
    category: 'ai',
    requiresSecurity: false,
    phase: 'P1',
  },
  // Utility
  {
    mnemonic: 'ALRT',
    name: 'Alerts',
    description: 'Manage alerts',
    category: 'utility',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'LP',
    name: 'Launchpad',
    description: 'Custom tile dashboard',
    category: 'utility',
    requiresSecurity: false,
    phase: 'P1',
  },
  {
    mnemonic: 'HELP',
    name: 'Help',
    description: 'Help and function documentation',
    category: 'utility',
    requiresSecurity: false,
    phase: 'P0',
  },
  {
    mnemonic: 'SET',
    name: 'Settings',
    description: 'Preferences',
    category: 'utility',
    requiresSecurity: false,
    phase: 'P0',
  },
  {
    mnemonic: 'STAT',
    name: 'Data Status',
    description: 'Data sources, freshness and delays',
    category: 'utility',
    requiresSecurity: false,
    phase: 'P1',
  },
] as const;

const BY_MNEMONIC = new Map(FUNCTIONS.map((f) => [f.mnemonic, f]));

export function getFunction(mnemonic: string): FunctionMeta | undefined {
  return BY_MNEMONIC.get(mnemonic.toUpperCase());
}

export function isFunction(token: string): boolean {
  return BY_MNEMONIC.has(token.toUpperCase());
}
