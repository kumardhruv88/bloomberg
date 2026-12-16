/**
 * Indicator catalog: the client's single source of truth for country metric metadata.
 *
 * Mirrors py/kuber_core/src/kuber_core/indicators.py (keys, series codes, units, categories,
 * direction, provider): World Bank WDI and WGI (annual), IMF World Economic Outlook (current-year
 * estimate; projections live on the profile) and BIS house prices via FRED (derived, quarterly). The integrity test (lib/indicators.test.ts) fails if the two drift apart.
 * Filters, maps, rankings, charts and tables all read from here, so adding a metric is one entry
 * here plus one in the Python catalog.
 *
 * `better` says which direction is favourable. It drives colour only, never advice.
 * Values are stored as the source publishes them: `pct` units are PERCENT values (3.4 = 3.4%),
 * not fractions; `months` is months of imports; `ratio` is a plain ratio (1.0 = parity).
 */

export type IndicatorUnit =
  'usd' | 'pct' | 'count' | 'years' | 'score' | 'index' | 'ratio' | 'months';
export type IndicatorBetter = 'higher' | 'lower' | 'neutral';
export type IndicatorCategory =
  | 'Economy'
  | 'Trade'
  | 'Investment'
  | 'Fiscal & monetary'
  | 'Money & loans'
  | 'People'
  | 'Governance'
  | 'Housing'
  | 'Outlook (IMF)';
export type IndicatorSource = 'WDI' | 'WGI' | 'IMF' | 'BIS';

export interface Indicator {
  /** Stable key used by the API and in URLs (`?f=inflation:0-4`). */
  key: string;
  /** Upstream series code (World Bank, IMF DataMapper); BIS-derived metrics use their key. */
  code: string;
  /** Full label for headings and tables. */
  label: string;
  /** Short label for chips, map legends and narrow columns (≤ 14 characters). */
  short: string;
  unit: IndicatorUnit;
  better: IndicatorBetter;
  category: IndicatorCategory;
  source: IndicatorSource;
  /** One plain-language sentence: what the number means for a person. */
  description: string;
  /** Formats a value of this indicator for display. */
  format: (v: number | null | undefined) => string;
}

export const INDICATOR_SOURCES: Record<IndicatorSource, { name: string; url: string }> = {
  WDI: {
    name: 'World Bank, World Development Indicators',
    url: 'https://databank.worldbank.org/source/world-development-indicators',
  },
  WGI: {
    name: 'World Bank, Worldwide Governance Indicators',
    url: 'https://www.worldbank.org/en/publication/worldwide-governance-indicators',
  },
  IMF: {
    name: 'IMF World Economic Outlook',
    url: 'https://www.imf.org/external/datamapper',
  },
  BIS: {
    name: 'BIS residential property prices, via FRED',
    url: 'https://fred.stlouisfed.org',
  },
};

export const INDICATOR_CATEGORIES: readonly IndicatorCategory[] = [
  'Economy',
  'Trade',
  'Investment',
  'Fiscal & monetary',
  'Money & loans',
  'People',
  'Governance',
  'Housing',
  'Outlook (IMF)',
];

// ── formatting by unit ────────────────────────────────────────────────────────

const DASH = '—';
const MINUS = '−';

function compactNumber(a: number, decimals: number): string {
  if (a >= 1e12) return `${(a / 1e12).toFixed(decimals)}T`;
  if (a >= 1e9) return `${(a / 1e9).toFixed(decimals)}B`;
  if (a >= 1e6) return `${(a / 1e6).toFixed(decimals)}M`;
  if (a >= 1e4) return `${(a / 1e3).toFixed(decimals)}K`;
  return Math.round(a).toLocaleString('en-US');
}

/** Format an indicator value by unit. `pct` takes a PERCENT value (3.42 → "3.4%"). */
export function formatByUnit(v: number | null | undefined, unit: IndicatorUnit | string): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const s = v < 0 ? MINUS : '';
  const a = Math.abs(v);
  switch (unit) {
    case 'usd':
      return a >= 1e6
        ? `${s}$${compactNumber(a, 2)}`
        : `${s}$${Math.round(a).toLocaleString('en-US')}`;
    case 'pct':
      return `${s}${a.toFixed(1)}%`;
    case 'count':
      return `${s}${compactNumber(a, 1)}`;
    case 'years':
      return `${a.toFixed(1)} yrs`;
    case 'months':
      return `${s}${a.toFixed(1)} mo`;
    case 'ratio':
      return `${s}${a.toFixed(2)}×`;
    case 'score':
      // WGI estimates run about −2.5 … +2.5; the sign is the information.
      return `${v > 0 ? '+' : s}${a.toFixed(2)}`;
    default:
      return `${s}${a.toFixed(1)}`;
  }
}

// ── the catalog ───────────────────────────────────────────────────────────────

type Def = Omit<Indicator, 'format' | 'source'> & { source?: IndicatorSource };

const DEFS: Def[] = [
  // Economy
  {
    key: 'gdp',
    code: 'NY.GDP.MKTP.CD',
    label: 'GDP',
    short: 'GDP',
    unit: 'usd',
    better: 'higher',
    category: 'Economy',
    description: 'The total value of everything the economy produces in a year, in US dollars.',
  },
  {
    key: 'gdp_growth',
    code: 'NY.GDP.MKTP.KD.ZG',
    label: 'GDP growth (real)',
    short: 'Growth',
    unit: 'pct',
    better: 'higher',
    category: 'Economy',
    description: 'How fast the economy grew over the year, after taking out inflation.',
  },
  {
    key: 'gdp_per_capita',
    code: 'NY.GDP.PCAP.CD',
    label: 'GDP per capita',
    short: 'GDP / head',
    unit: 'usd',
    better: 'higher',
    category: 'Economy',
    description: 'Output per person at market exchange rates.',
  },
  {
    key: 'gdp_per_capita_ppp',
    code: 'NY.GDP.PCAP.PP.CD',
    label: 'GDP per capita (PPP)',
    short: 'Income (PPP)',
    unit: 'usd',
    better: 'higher',
    category: 'Economy',
    description:
      'Output per person adjusted for local prices: the best single measure of how well people live.',
  },
  {
    key: 'inflation',
    code: 'FP.CPI.TOTL.ZG',
    label: 'Inflation (CPI)',
    short: 'Inflation',
    unit: 'pct',
    better: 'lower',
    category: 'Economy',
    description:
      'How fast consumer prices rose over the year. High inflation eats savings and wages.',
  },
  {
    key: 'inflation_deflator',
    code: 'NY.GDP.DEFL.KD.ZG',
    label: 'Inflation (GDP deflator)',
    short: 'Deflator',
    unit: 'pct',
    better: 'lower',
    category: 'Economy',
    description:
      'Price growth across everything the economy produces, not only what consumers buy.',
  },
  {
    key: 'unemployment',
    code: 'SL.UEM.TOTL.ZS',
    label: 'Unemployment',
    short: 'Jobless',
    unit: 'pct',
    better: 'lower',
    category: 'Economy',
    description: 'Share of people who want work and are looking for it but have none.',
  },
  {
    key: 'gini',
    code: 'SI.POV.GINI',
    label: 'Gini index (inequality)',
    short: 'Inequality',
    unit: 'index',
    better: 'lower',
    category: 'Economy',
    description:
      'Income inequality, from 0 (everyone earns the same) to 100 (one person earns everything).',
  },
  // Trade
  {
    key: 'exports',
    code: 'NE.EXP.GNFS.CD',
    label: 'Exports of goods & services',
    short: 'Exports',
    unit: 'usd',
    better: 'higher',
    category: 'Trade',
    description: 'What the country sells to the rest of the world in a year.',
  },
  {
    key: 'imports',
    code: 'NE.IMP.GNFS.CD',
    label: 'Imports of goods & services',
    short: 'Imports',
    unit: 'usd',
    better: 'neutral',
    category: 'Trade',
    description: 'What the country buys from the rest of the world in a year.',
  },
  {
    key: 'trade_gdp',
    code: 'NE.TRD.GNFS.ZS',
    label: 'Trade (% of GDP)',
    short: 'Openness',
    unit: 'pct',
    better: 'neutral',
    category: 'Trade',
    description:
      'Exports plus imports compared with the size of the economy: how open it is to the world.',
  },
  {
    key: 'current_account',
    code: 'BN.CAB.XOKA.GD.ZS',
    label: 'Current account (% of GDP)',
    short: 'Current acct',
    unit: 'pct',
    better: 'higher',
    category: 'Trade',
    description:
      'Whether the country earns more from the world than it spends there (surplus) or less (deficit).',
  },
  {
    key: 'hightech_exports',
    code: 'TX.VAL.TECH.MF.ZS',
    label: 'High-tech exports (% of manuf.)',
    short: 'High-tech',
    unit: 'pct',
    better: 'higher',
    category: 'Trade',
    description:
      'Share of manufactured exports that are high technology, such as chips, aircraft and medicines.',
  },
  // Investment & markets
  {
    key: 'fdi_inflows',
    code: 'BX.KLT.DINV.CD.WD',
    label: 'FDI net inflows',
    short: 'FDI',
    unit: 'usd',
    better: 'higher',
    category: 'Investment',
    description: 'Money foreign companies invest in factories, offices and firms in the country.',
  },
  {
    key: 'fdi_gdp',
    code: 'BX.KLT.DINV.WD.GD.ZS',
    label: 'FDI net inflows (% of GDP)',
    short: 'FDI % GDP',
    unit: 'pct',
    better: 'higher',
    category: 'Investment',
    description: 'Foreign direct investment compared with the size of the economy.',
  },
  {
    key: 'market_cap',
    code: 'CM.MKT.LCAP.CD',
    label: 'Stock market capitalisation',
    short: 'Market cap',
    unit: 'usd',
    better: 'higher',
    category: 'Investment',
    description: 'The total value of all companies listed on the country’s stock exchanges.',
  },
  {
    key: 'market_cap_gdp',
    code: 'CM.MKT.LCAP.GD.ZS',
    label: 'Market cap (% of GDP)',
    short: 'Mkt cap % GDP',
    unit: 'pct',
    better: 'neutral',
    category: 'Investment',
    description: 'How deep the stock market is compared with the economy.',
  },
  {
    key: 'listed_companies',
    code: 'CM.MKT.LDOM.NO',
    label: 'Listed domestic companies',
    short: 'Listed cos',
    unit: 'count',
    better: 'neutral',
    category: 'Investment',
    description: 'How many home-grown companies you can buy shares in on local exchanges.',
  },
  {
    key: 'reserves',
    code: 'FI.RES.TOTL.CD',
    label: 'Total reserves incl. gold',
    short: 'Reserves',
    unit: 'usd',
    better: 'higher',
    category: 'Investment',
    description:
      'Foreign currency and gold held by the central bank: a cushion against currency shocks.',
  },
  // Fiscal & monetary
  {
    key: 'govt_debt',
    code: 'GC.DOD.TOTL.GD.ZS',
    label: 'Central government debt (% of GDP)',
    short: 'Govt debt',
    unit: 'pct',
    better: 'lower',
    category: 'Fiscal & monetary',
    description: 'What the central government owes, compared with the size of the economy.',
  },
  {
    key: 'tax_revenue',
    code: 'GC.TAX.TOTL.GD.ZS',
    label: 'Tax revenue (% of GDP)',
    short: 'Tax take',
    unit: 'pct',
    better: 'neutral',
    category: 'Fiscal & monetary',
    description: 'Taxes the government collects, compared with the size of the economy.',
  },
  {
    key: 'reserves_months',
    code: 'FI.RES.TOTL.MO',
    label: 'Reserves (months of imports)',
    short: 'Reserve cover',
    unit: 'months',
    better: 'higher',
    category: 'Fiscal & monetary',
    description:
      'How many months of imports the central bank’s reserves could pay for: a buffer in a crisis.',
  },
  {
    key: 'lending_rate',
    code: 'FR.INR.LEND',
    label: 'Lending interest rate',
    short: 'Lending rate',
    unit: 'pct',
    better: 'neutral',
    category: 'Money & loans',
    description:
      'The typical rate banks charge businesses for a loan: a guide to what borrowing costs.',
  },
  {
    key: 'real_interest',
    code: 'FR.INR.RINR',
    label: 'Real interest rate',
    short: 'Real rate',
    unit: 'pct',
    better: 'neutral',
    category: 'Money & loans',
    description: 'The lending rate minus inflation: what borrowing really costs once prices rise.',
  },
  {
    key: 'interest_spread',
    code: 'FR.INR.LNDP',
    label: 'Interest rate spread',
    short: 'Rate spread',
    unit: 'pct',
    better: 'lower',
    category: 'Money & loans',
    description:
      'The gap between what banks charge borrowers and pay savers. A wide gap means costly credit.',
  },
  {
    key: 'private_credit',
    code: 'FS.AST.PRVT.GD.ZS',
    label: 'Credit to the private sector (% of GDP)',
    short: 'Private credit',
    unit: 'pct',
    better: 'neutral',
    category: 'Money & loans',
    description:
      'Loans to households and firms compared with the economy: how easy it is to borrow.',
  },
  {
    key: 'broad_money',
    code: 'FM.LBL.BMNY.GD.ZS',
    label: 'Broad money (% of GDP)',
    short: 'Broad money',
    unit: 'pct',
    better: 'neutral',
    category: 'Money & loans',
    description:
      'Cash plus bank deposits compared with the economy: how deep the banking system is.',
  },
  // People
  {
    key: 'population',
    code: 'SP.POP.TOTL',
    label: 'Population',
    short: 'Population',
    unit: 'count',
    better: 'neutral',
    category: 'People',
    description: 'Everyone who lives in the country.',
  },
  {
    key: 'pop_growth',
    code: 'SP.POP.GROW',
    label: 'Population growth',
    short: 'Pop. growth',
    unit: 'pct',
    better: 'neutral',
    category: 'People',
    description: 'How fast the population is growing or shrinking each year.',
  },
  {
    key: 'net_migration',
    code: 'SM.POP.NETM',
    label: 'Net migration',
    short: 'Migration',
    unit: 'count',
    better: 'neutral',
    category: 'People',
    description: 'People moving in minus people moving out each year.',
  },
  {
    key: 'life_expectancy',
    code: 'SP.DYN.LE00.IN',
    label: 'Life expectancy',
    short: 'Life exp.',
    unit: 'years',
    better: 'higher',
    category: 'People',
    description: 'How many years a baby born today can expect to live.',
  },
  {
    key: 'urban_pop',
    code: 'SP.URB.TOTL.IN.ZS',
    label: 'Urban population',
    short: 'Urban',
    unit: 'pct',
    better: 'neutral',
    category: 'People',
    description: 'Share of people who live in towns and cities.',
  },
  {
    key: 'internet',
    code: 'IT.NET.USER.ZS',
    label: 'Internet users',
    short: 'Internet',
    unit: 'pct',
    better: 'higher',
    category: 'People',
    description: 'Share of people who use the internet.',
  },
  {
    key: 'electricity',
    code: 'EG.ELC.ACCS.ZS',
    label: 'Access to electricity',
    short: 'Electricity',
    unit: 'pct',
    better: 'higher',
    category: 'People',
    description: 'Share of people with electricity at home.',
  },
  {
    key: 'tertiary_enrol',
    code: 'SE.TER.ENRR',
    label: 'Tertiary enrolment (gross)',
    short: 'University',
    unit: 'pct',
    better: 'higher',
    category: 'People',
    description: 'University-level enrolment compared with the college-age population.',
  },
  {
    key: 'price_level',
    code: 'PA.NUS.GDP.PLI',
    label: 'Price level vs US (US = 100)',
    short: 'Price level',
    unit: 'index',
    better: 'neutral',
    category: 'People',
    description:
      'What the same things cost compared with the US, where 100 means equal: a rough cost-of-living guide.',
  },
  {
    key: 'remittances',
    code: 'BX.TRF.PWKR.DT.GD.ZS',
    label: 'Remittances received (% of GDP)',
    short: 'Remittances',
    unit: 'pct',
    better: 'neutral',
    category: 'People',
    description: 'Money sent home by people working abroad, compared with the economy.',
  },
  // Governance (estimates ≈ −2.5 weak … +2.5 strong)
  {
    key: 'gov_effectiveness',
    code: 'GOV_WGI_GE.EST',
    label: 'Government effectiveness',
    short: 'Govt quality',
    unit: 'score',
    better: 'higher',
    category: 'Governance',
    source: 'WGI',
    description: 'Quality of public services and policy, from −2.5 (weak) to +2.5 (strong).',
  },
  {
    key: 'rule_of_law',
    code: 'GOV_WGI_RL.EST',
    label: 'Rule of law',
    short: 'Rule of law',
    unit: 'score',
    better: 'higher',
    category: 'Governance',
    source: 'WGI',
    description: 'Confidence in contracts, property rights, police and courts, from −2.5 to +2.5.',
  },
  {
    key: 'corruption_control',
    code: 'GOV_WGI_CC.EST',
    label: 'Control of corruption',
    short: 'Corruption ctrl',
    unit: 'score',
    better: 'higher',
    category: 'Governance',
    source: 'WGI',
    description: 'How well public power is kept from private gain, from −2.5 to +2.5.',
  },
  {
    key: 'political_stability',
    code: 'GOV_WGI_PV.EST',
    label: 'Political stability',
    short: 'Stability',
    unit: 'score',
    better: 'higher',
    category: 'Governance',
    source: 'WGI',
    description: 'How unlikely unrest or politically motivated violence is, from −2.5 to +2.5.',
  },
  {
    key: 'regulatory_quality',
    code: 'GOV_WGI_RQ.EST',
    label: 'Regulatory quality',
    short: 'Regulation',
    unit: 'score',
    better: 'higher',
    category: 'Governance',
    source: 'WGI',
    description: 'How well the rules let private business work, from −2.5 to +2.5.',
  },
  {
    key: 'voice_accountability',
    code: 'GOV_WGI_VA.EST',
    label: 'Voice & accountability',
    short: 'Voice',
    unit: 'score',
    better: 'higher',
    category: 'Governance',
    source: 'WGI',
    description: 'Free elections, free speech and a free press, from −2.5 to +2.5.',
  },
  // Housing (BIS via FRED, quarterly; derived from the property price index, never stored)
  {
    key: 'housing_real_yoy',
    code: 'housing_real_yoy',
    label: 'House prices, real (YoY)',
    short: 'Real house YoY',
    unit: 'pct',
    better: 'neutral',
    category: 'Housing',
    source: 'BIS',
    description: 'How much house prices changed over the past year after taking out inflation.',
  },
  {
    key: 'housing_nominal_yoy',
    code: 'housing_nominal_yoy',
    label: 'House prices, nominal (YoY)',
    short: 'House YoY',
    unit: 'pct',
    better: 'neutral',
    category: 'Housing',
    source: 'BIS',
    description: 'How much house prices changed over the past year, before inflation.',
  },
  {
    key: 'housing_real_cagr_5y',
    code: 'housing_real_cagr_5y',
    label: 'House prices, real (5-year CAGR)',
    short: 'Real 5y CAGR',
    unit: 'pct',
    better: 'neutral',
    category: 'Housing',
    source: 'BIS',
    description: 'Average yearly change in house prices over five years, after inflation.',
  },
  {
    key: 'housing_nominal_cagr_5y',
    code: 'housing_nominal_cagr_5y',
    label: 'House prices, nominal (5-year CAGR)',
    short: 'House 5y CAGR',
    unit: 'pct',
    better: 'neutral',
    category: 'Housing',
    source: 'BIS',
    description: 'Average yearly change in house prices over five years, before inflation.',
  },
  // Outlook (IMF WEO; the current calendar year's estimate, forecasts to 2030 on the profile)
  {
    key: 'imf_gdp_growth',
    code: 'NGDP_RPCH',
    label: 'Real GDP growth (IMF)',
    short: 'Growth (IMF)',
    unit: 'pct',
    better: 'higher',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description: 'The IMF’s estimate of this year’s growth after inflation.',
  },
  {
    key: 'imf_inflation',
    code: 'PCPIPCH',
    label: 'Inflation, average CPI (IMF)',
    short: 'Inflation (IMF)',
    unit: 'pct',
    better: 'lower',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description: 'The IMF’s estimate of this year’s average consumer price inflation.',
  },
  {
    key: 'imf_unemployment',
    code: 'LUR',
    label: 'Unemployment (IMF)',
    short: 'Jobless (IMF)',
    unit: 'pct',
    better: 'lower',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description: 'The IMF’s estimate of this year’s unemployment rate.',
  },
  {
    key: 'imf_govt_debt',
    code: 'GGXWDG_NGDP',
    label: 'Government debt (% of GDP, IMF)',
    short: 'Debt (IMF)',
    unit: 'pct',
    better: 'lower',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description:
      'All government debt compared with the economy, as the IMF estimates it for this year.',
  },
  {
    key: 'imf_fiscal_balance',
    code: 'GGXCNL_NGDP',
    label: 'Budget balance (% of GDP, IMF)',
    short: 'Budget (IMF)',
    unit: 'pct',
    better: 'higher',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description:
      'Whether the government collects more than it spends (surplus, above zero) or less (deficit).',
  },
  {
    key: 'imf_current_account',
    code: 'BCA_NGDPD',
    label: 'Current account (% of GDP, IMF)',
    short: 'Cur acct (IMF)',
    unit: 'pct',
    better: 'higher',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description: 'The IMF’s estimate of this year’s surplus or deficit with the rest of the world.',
  },
  {
    key: 'imf_gdp_per_capita',
    code: 'NGDPDPC',
    label: 'GDP per capita (IMF)',
    short: 'GDP/head (IMF)',
    unit: 'usd',
    better: 'higher',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description: 'The IMF’s estimate of output per person this year, in US dollars.',
  },
  {
    key: 'imf_gdp_per_capita_ppp',
    code: 'PPPPC',
    label: 'GDP per capita, PPP (IMF)',
    short: 'PPP/head (IMF)',
    unit: 'usd',
    better: 'higher',
    category: 'Outlook (IMF)',
    source: 'IMF',
    description: 'The IMF’s estimate of output per person this year, adjusted for local prices.',
  },
];

export const INDICATORS: readonly Indicator[] = DEFS.map((d) => ({
  ...d,
  source: d.source ?? 'WDI',
  format: (v: number | null | undefined) => formatByUnit(v, d.unit),
}));

export const INDICATOR_BY_KEY: Readonly<Record<string, Indicator>> = Object.fromEntries(
  INDICATORS.map((i) => [i.key, i]),
);

export function isIndicatorKey(key: string): boolean {
  return key in INDICATOR_BY_KEY;
}

/** Look up an indicator; unknown keys get a neutral placeholder so the UI never crashes. */
export function getIndicator(key: string): Indicator {
  return (
    INDICATOR_BY_KEY[key] ?? {
      key,
      code: key,
      label: key,
      short: key,
      unit: 'index',
      better: 'neutral',
      category: 'Economy',
      source: 'WDI',
      description: '',
      format: (v) => formatByUnit(v, 'index'),
    }
  );
}

export function indicatorsIn(category: IndicatorCategory): Indicator[] {
  return INDICATORS.filter((i) => i.category === category);
}

/** "World Bank, World Development Indicators" for a key. */
export function indicatorSourceName(key: string): string {
  return INDICATOR_SOURCES[getIndicator(key).source].name;
}
