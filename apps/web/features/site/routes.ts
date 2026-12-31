/**
 * Site map: every public route, live or planned, in one place. The nav, the footer, the search
 * palette's "Pages" group and the coming-soon placeholders all read from here, so a page goes
 * live by flipping `live` and replacing its placeholder page.tsx. Build order: docs/21 §5.
 */

export interface SiteRoute {
  href: string;
  /** Nav / link label. */
  label: string;
  /** Page title (h1) for the placeholder and metadata. */
  title: string;
  /** One sentence: what the page answers for a reader. */
  summary: string;
  /** Has a real page. False routes render the coming-soon placeholder. */
  live: boolean;
  /** Step in the build plan (docs/21 §5). */
  step?: number;
  /** What the page will hold, in plain words. Shown on the placeholder. */
  planned?: string[];
  /** Extra words the search palette matches on. */
  keywords?: string[];
}

export const ROUTES = {
  home: {
    href: '/',
    label: 'Home',
    title: 'KUBER',
    summary: 'Live markets, the world map of economic conditions and today’s headlines.',
    live: true,
    step: 1,
  },
  countries: {
    href: '/countries',
    label: 'Countries',
    title: 'Every economy, in plain numbers',
    summary: 'All 217 economies: filter the world on growth, inflation, debt, jobs and more.',
    live: true,
    step: 2,
    keywords: ['screener', 'economy', 'gdp', 'inflation', 'filter'],
  },
  compare: {
    href: '/countries/compare',
    label: 'Compare',
    title: 'Compare economies, markets and companies',
    summary:
      'A playground for putting up to four countries, markets or companies side by side, with charts, a 3D history view and plain-language takeaways.',
    live: true,
    step: 8,
    planned: [
      'Pick two to four countries and see every pillar side by side',
      'Overlaid history charts for any indicator',
      'A shareable link for every comparison',
    ],
    keywords: ['vs', 'versus', 'playground', 'dashboard', 'correlation', 'stocks', 'etf', '3d'],
  },
  globe: {
    href: '/globe',
    label: 'Globe',
    title: 'The world economy, turning',
    summary:
      'A 3D globe shaded by growth, inflation, income or debt. Click a country for its numbers.',
    live: true,
    keywords: ['3d', 'earth', 'world map', 'spin', 'explore'],
  },
  housing: {
    href: '/housing',
    label: 'Housing',
    title: 'House prices around the world',
    summary:
      'Are homes getting dearer faster than incomes and inflation? Property prices for about 60 countries.',
    live: true,
    step: 4,
    planned: [
      'A board of residential property price indices for about 60 countries, nominal and real',
      'Year-on-year, 5-year and 10-year growth, against inflation and income',
      'An affordability estimate: price-to-income and the share of pay a mortgage would take',
    ],
    keywords: ['property', 'real estate', 'home prices', 'mortgage'],
  },
  rates: {
    href: '/rates',
    label: 'Rates & loans',
    title: 'Interest rates and the cost of a loan',
    summary: 'Policy, lending and mortgage rates, bond yields, and what a loan would cost you.',
    live: true,
    step: 5,
    planned: [
      'Policy rates, bank lending rates and real interest rates by country',
      '10-year government bond yields and the US Treasury curve',
      'A loan and EMI calculator in the local currency',
    ],
    keywords: ['interest', 'emi', 'mortgage', 'yield', 'bond', 'central bank'],
  },
  trade: {
    href: '/trade',
    label: 'Trade',
    title: 'Who trades with whom, and in what',
    summary:
      'Exports, imports, top partners and products, and how exposed each country is to China, the US and the EU.',
    live: true,
    step: 6,
    planned: [
      'Exports, imports and the trade balance over time',
      'Top partners and top product groups for every country',
      'How concentrated a country’s trade is, and its dependence on China, the US and the EU',
    ],
    keywords: ['exports', 'imports', 'comtrade', 'tariff'],
  },
  invest: {
    href: '/invest',
    label: 'Invest',
    title: 'Where to invest',
    summary:
      'Countries ranked for investors on growth, stability, governance and market depth, with your own weights.',
    live: true,
    step: 7,
    planned: [
      'A ranked list you can re-weight: growth, stability, governance, market depth, external balance',
      'A “why this rank” breakdown for every country',
      'The country ETF that gives you exposure, where one exists',
    ],
    keywords: ['ranking', 'investment', 'etf'],
  },
  move: {
    href: '/move',
    label: 'Move',
    title: 'Where to live and work',
    summary:
      'Countries ranked on income, jobs, safety, health and cost of living, with your own weights.',
    live: true,
    step: 7,
    planned: [
      'Rankings on income (PPP), unemployment, rule of law, life expectancy and internet access',
      'A cost-of-living proxy and a salary-equivalence check between countries',
      'Your own weights, with the working shown',
    ],
    keywords: ['relocate', 'emigrate', 'live abroad', 'work abroad', 'jobs'],
  },
  buyProperty: {
    href: '/buy-property',
    label: 'Buy property',
    title: 'Where to buy property',
    summary:
      'Countries ranked for property buyers on real price growth, affordability, rates and the rule of law.',
    live: true,
    step: 7,
    planned: [
      'Real house-price growth, affordability and mortgage rates in one ranking',
      'Currency risk for buyers who earn in rupees or dollars',
      'Your own weights, with the working shown',
    ],
    keywords: ['real estate', 'nri', 'house'],
  },
  retire: {
    href: '/retire',
    label: 'Retire',
    title: 'Where to retire',
    summary: 'Countries ranked on cost of living, healthcare, stability and how far savings go.',
    live: true,
    step: 7,
    planned: [
      'Life expectancy, stability, inflation and a cost-of-living proxy in one ranking',
      'How far a pension in rupees or dollars would go',
      'Your own weights, with the working shown',
    ],
    keywords: ['retirement', 'pension'],
  },
  study: {
    href: '/study',
    label: 'Study',
    title: 'Where to study',
    summary:
      'Countries ranked for students on university enrolment, jobs after graduation, safety and cost.',
    live: true,
    step: 7,
    planned: [
      'University enrolment, unemployment, internet access and safety in one ranking',
      'A cost-of-living proxy for a student budget',
      'Your own weights, with the working shown',
    ],
    keywords: ['university', 'student', 'education'],
  },
  markets: {
    href: '/markets',
    label: 'Markets',
    title: 'World markets today',
    summary:
      'Country stock markets, currencies, gold, silver and crypto, with rupee prices for gold and silver.',
    live: true,
    step: 9,
    planned: [
      'A heatmap of country stock markets through their ETFs, from today to a year',
      'Currencies against the dollar and the rupee',
      'Gold and silver in dollars and rupees, and the top 100 coins',
    ],
    keywords: ['stocks', 'etf', 'crypto', 'gold', 'silver', 'fx', 'currency', 'bitcoin'],
  },
  trading: {
    href: '/trading',
    label: 'Trading',
    title: 'Trading desk',
    summary:
      'Ranked stocks and industries by country, AI analysts who weigh both sides, option prices and a practice account.',
    live: true,
    keywords: [
      'stocks',
      'buy',
      'sell',
      'options',
      'calls',
      'puts',
      'industry',
      'sector',
      'paper trading',
      'practice',
      'backtest',
    ],
  },
  news: {
    href: '/news',
    label: 'News',
    title: 'News',
    summary:
      'Economic, business and technology headlines from every country, plus a live markets wire.',
    live: true,
    step: 10,
    keywords: ['headlines', 'articles'],
  },
  tools: {
    href: '/tools',
    label: 'Tools',
    title: 'Calculators',
    summary:
      'Loan and EMI, property affordability, salary equivalence, currency conversion and “what if I had invested”.',
    live: true,
    step: 11,
    planned: [
      'Loan and EMI calculator with each country’s own rates',
      'Property affordability: price, income and rate in, years of income and EMI share out',
      'Salary equivalence between countries using purchasing power',
      '“₹X in a country ETF Y years ago”, in rupees, dollars and after inflation',
      'Currency converter',
    ],
    keywords: ['calculator', 'emi', 'loan', 'converter', 'salary'],
  },
  ask: {
    href: '/ask',
    label: 'Ask',
    title: 'Ask KUBER',
    summary:
      'Ask about any economy, market or company and get an answer from KUBER’s data, with every figure sourced.',
    live: true,
    step: 13,
    keywords: [
      'ai',
      'assistant',
      'question',
      'chat',
      'explain',
      'advisor',
      'financial advisor',
      'planning',
      'portfolio review',
      'voice',
    ],
  },
  methodology: {
    href: '/methodology',
    label: 'Methodology',
    title: 'How KUBER scores and ranks',
    summary: 'Every score, weight and data rule, explained in plain language.',
    live: true,
    step: 12,
    planned: [
      'How each pillar score is built from percentiles, and how coverage is flagged',
      'The default weights for every ranking, and why',
      'How market returns, inflation adjustments and currency conversions are computed',
    ],
  },
  sources: {
    href: '/sources',
    label: 'Data sources',
    title: 'Where the numbers come from',
    summary: 'Every data source KUBER uses, what it covers and how often it updates.',
    live: true,
    step: 12,
    planned: [
      'Each source with its coverage, licence and update frequency',
      'Which pages and indicators use which source',
    ],
  },
  status: {
    href: '/status',
    label: 'Data status',
    title: 'Data status',
    summary: 'When each data source last updated, and whether anything is running late.',
    live: true,
    step: 12,
    planned: ['The last successful update for every source', 'Known gaps and delays'],
  },
  about: {
    href: '/about',
    label: 'About',
    title: 'About KUBER',
    summary: 'A free, open-source encyclopedia of the world’s economies and markets.',
    live: true,
    step: 12,
    planned: ['Why KUBER exists, who builds it and how to contribute'],
  },
} satisfies Record<string, SiteRoute>;

export type RouteKey = keyof typeof ROUTES;

export const RANKING_KEYS = [
  'invest',
  'move',
  'buyProperty',
  'retire',
  'study',
] as const satisfies readonly RouteKey[];

/** What things cost and who trades with whom; grouped so the desktop bar fits beside search. */
export const ECONOMY_KEYS = [
  'housing',
  'rates',
  'trade',
  'tools',
] as const satisfies readonly RouteKey[];

/** Main navigation. `menu` items open a dropdown. Keep it to about eight items: the bar is 1240px. */
export type NavItem =
  { kind: 'link'; key: RouteKey } | { kind: 'menu'; label: string; keys: readonly RouteKey[] };

export const NAV: readonly NavItem[] = [
  { kind: 'link', key: 'countries' },
  { kind: 'link', key: 'globe' },
  { kind: 'menu', label: 'Economy', keys: ECONOMY_KEYS },
  { kind: 'menu', label: 'Rankings', keys: RANKING_KEYS },
  { kind: 'link', key: 'markets' },
  { kind: 'link', key: 'trading' },
  { kind: 'link', key: 'news' },
  { kind: 'link', key: 'ask' },
];

/** Is `href` the current page or a parent of it? /countries is not active on /countries/compare. */
export function isActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/countries')
    return pathname === '/countries' || /^\/countries\/(?!compare(\/|$))/.test(pathname);
  return pathname === href || pathname.startsWith(`${href}/`);
}

export const GITHUB_URL = 'https://github.com/kumardhruv88/bloomberg';

/** Data providers, credited in the footer and on the sources page. */
export const DATA_SOURCES = [
  {
    name: 'World Bank',
    what: 'Development and governance indicators',
    url: 'https://data.worldbank.org',
  },
  { name: 'IMF', what: 'Forecasts to 2030', url: 'https://www.imf.org/external/datamapper' },
  { name: 'BIS via FRED', what: 'Residential property prices', url: 'https://fred.stlouisfed.org' },
  { name: 'FRED', what: 'Monthly macro, rates and yields', url: 'https://fred.stlouisfed.org' },
  { name: 'UN Comtrade', what: 'Trade partners and products', url: 'https://comtradeplus.un.org' },
  { name: 'SEC EDGAR', what: 'US filings and financials', url: 'https://www.sec.gov/edgar' },
  { name: 'NSE', what: 'Indian equities', url: 'https://www.nseindia.com' },
  { name: 'CoinGecko', what: 'Crypto markets', url: 'https://www.coingecko.com' },
  { name: 'Twelve Data', what: 'Country ETFs and metals', url: 'https://twelvedata.com' },
  { name: 'NewsData', what: 'World and country news', url: 'https://newsdata.io' },
  { name: 'Finnhub', what: 'Market news', url: 'https://finnhub.io' },
  { name: 'Wikipedia', what: 'Country introductions', url: 'https://www.wikipedia.org' },
] as const;
