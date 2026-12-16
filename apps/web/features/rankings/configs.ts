/**
 * The five rankings: which pillars each one scores, the presets, and the page copy.
 * Invest and Move reuse the pillar sets the country profile already uses, so a country's
 * verdict on its profile and its place on /invest always agree.
 */

import {
  INVEST_PILLARS,
  INVEST_PRESETS,
  MOVE_PILLARS,
  MOVE_PRESETS,
  type PillarDef,
  type Preset,
} from '@/features/countries/score';
import type { RouteKey } from '@/features/site/routes';

export const PROPERTY_PILLARS: PillarDef[] = [
  {
    key: 'growth',
    label: 'Price growth',
    description: 'House prices after inflation: the last five years and the last year (BIS).',
    inputs: [
      {
        key: 'housing_real_cagr_5y',
        label: 'Real house prices, 5 years a year',
        direction: 'higher',
        weight: 2,
      },
      { key: 'housing_real_yoy', label: 'Real house prices, last year', direction: 'higher' },
    ],
  },
  {
    key: 'cost',
    label: 'Cost to buy and borrow',
    description: 'Bank lending rates and the general price level: what a loan and a life cost.',
    inputs: [
      { key: 'lending_rate', label: 'Bank lending rate', direction: 'lower', weight: 1.5 },
      { key: 'price_level', label: 'Price level (US = 100)', direction: 'lower' },
    ],
  },
  {
    key: 'currency',
    label: 'Currency stability',
    description:
      'Inflation near 2–3%, a current account in balance and reserves to defend the currency.',
    inputs: [
      { key: 'inflation', label: 'Inflation', direction: { target: 2.5 }, weight: 1.5 },
      { key: 'current_account', label: 'Current account', direction: 'higher' },
      { key: 'reserves_months', label: 'Reserves, months of imports', direction: 'higher' },
    ],
    minInputs: 2,
  },
  {
    key: 'legal',
    label: 'Ownership security',
    description: 'Courts that enforce contracts, honest officials and sound regulation.',
    inputs: [
      { key: 'rule_of_law', label: 'Rule of law', direction: 'higher', weight: 1.5 },
      { key: 'corruption_control', label: 'Control of corruption', direction: 'higher' },
      { key: 'regulatory_quality', label: 'Regulatory quality', direction: 'higher' },
    ],
  },
  {
    key: 'economy',
    label: 'Economy',
    description: 'Growth today and the IMF’s forecast, and jobs for tenants and buyers.',
    inputs: [
      { key: 'gdp_growth', label: 'GDP growth', direction: 'higher' },
      { key: 'imf_gdp_growth', label: 'IMF growth forecast', direction: 'higher' },
      { key: 'unemployment', label: 'Unemployment', direction: 'lower' },
    ],
  },
];

export const PROPERTY_PRESETS: Preset[] = [
  {
    key: 'balanced',
    label: 'Balanced',
    blurb: 'Every pillar counts the same.',
    weights: { growth: 1, cost: 1, currency: 1, legal: 1, economy: 1 },
  },
  {
    key: 'investor',
    label: 'Capital growth',
    blurb: 'Rising real prices, backed by a growing economy and safe title.',
    weights: { growth: 3, cost: 0.5, currency: 1.5, legal: 2, economy: 1.5 },
  },
  {
    key: 'home',
    label: 'A home to live in',
    blurb: 'Cheap to borrow and to live, with secure ownership.',
    weights: { growth: 0.5, cost: 3, currency: 1, legal: 2, economy: 1 },
  },
  {
    key: 'abroad',
    label: 'Buying from abroad',
    blurb: 'A steady currency and strong courts, for money earned in rupees or dollars.',
    weights: { growth: 1, cost: 0.5, currency: 3, legal: 3, economy: 1 },
  },
];

export const RETIRE_PILLARS: PillarDef[] = [
  {
    key: 'cost',
    label: 'Cost of living',
    description: 'How far money goes: the price level against the US, and steady prices.',
    inputs: [
      { key: 'price_level', label: 'Price level (US = 100)', direction: 'lower', weight: 2 },
      { key: 'inflation', label: 'Inflation', direction: { target: 2.5 } },
    ],
  },
  {
    key: 'health',
    label: 'Health',
    description: 'Life expectancy at birth, the broadest health measure for every country.',
    inputs: [{ key: 'life_expectancy', label: 'Life expectancy', direction: 'higher' }],
  },
  {
    key: 'safety',
    label: 'Safety',
    description: 'Political stability and the rule of law.',
    inputs: [
      { key: 'political_stability', label: 'Political stability', direction: 'higher' },
      { key: 'rule_of_law', label: 'Rule of law', direction: 'higher' },
    ],
  },
  {
    key: 'stability',
    label: 'Financial stability',
    description: 'Manageable public debt and reserves, so pensions and savings keep their value.',
    inputs: [
      { key: 'govt_debt', label: 'Government debt', direction: 'lower' },
      { key: 'reserves_months', label: 'Reserves, months of imports', direction: 'higher' },
      { key: 'current_account', label: 'Current account', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'comfort',
    label: 'Everyday comfort',
    description: 'Reliable electricity and internet access.',
    inputs: [
      { key: 'electricity', label: 'Access to electricity', direction: 'higher' },
      { key: 'internet', label: 'Internet users', direction: 'higher' },
    ],
  },
];

export const RETIRE_PRESETS: Preset[] = [
  {
    key: 'balanced',
    label: 'Balanced',
    blurb: 'Every pillar counts the same.',
    weights: { cost: 1, health: 1, safety: 1, stability: 1, comfort: 1 },
  },
  {
    key: 'budget',
    label: 'Stretch the pension',
    blurb: 'Low prices first, without giving up health and safety.',
    weights: { cost: 3, health: 1.5, safety: 1.5, stability: 1, comfort: 0.5 },
  },
  {
    key: 'care',
    label: 'Health and care',
    blurb: 'Long lives, safe streets and modern comforts.',
    weights: { cost: 1, health: 3, safety: 2, stability: 1, comfort: 1.5 },
  },
  {
    key: 'calm',
    label: 'Peace of mind',
    blurb: 'Stable politics and finances above all.',
    weights: { cost: 1, health: 1.5, safety: 3, stability: 2, comfort: 1 },
  },
];

export const STUDY_PILLARS: PillarDef[] = [
  {
    key: 'universities',
    label: 'University access',
    description: 'Gross tertiary enrolment: how widely university study is taken up.',
    inputs: [{ key: 'tertiary_enrol', label: 'University enrolment', direction: 'higher' }],
  },
  {
    key: 'jobs',
    label: 'Jobs after graduating',
    description: 'Low unemployment, high incomes and a growing economy.',
    inputs: [
      { key: 'unemployment', label: 'Unemployment', direction: 'lower', weight: 2 },
      { key: 'gdp_per_capita_ppp', label: 'Income per person (PPP)', direction: 'higher' },
      { key: 'gdp_growth', label: 'GDP growth', direction: 'higher', weight: 0.5 },
    ],
  },
  {
    key: 'safety',
    label: 'Safety',
    description: 'Political stability and the rule of law.',
    inputs: [
      { key: 'political_stability', label: 'Political stability', direction: 'higher' },
      { key: 'rule_of_law', label: 'Rule of law', direction: 'higher' },
    ],
  },
  {
    key: 'cost',
    label: 'Cost of living',
    description: 'The price level against the US: a rough guide to a student budget.',
    inputs: [{ key: 'price_level', label: 'Price level (US = 100)', direction: 'lower' }],
  },
  {
    key: 'tech',
    label: 'Tech and connectivity',
    description: 'Internet use and the share of high-tech exports.',
    inputs: [
      { key: 'internet', label: 'Internet users', direction: 'higher' },
      { key: 'hightech_exports', label: 'High-tech exports', direction: 'higher', weight: 0.5 },
    ],
  },
];

export const STUDY_PRESETS: Preset[] = [
  {
    key: 'balanced',
    label: 'Balanced',
    blurb: 'Every pillar counts the same.',
    weights: { universities: 1, jobs: 1, safety: 1, cost: 1, tech: 1 },
  },
  {
    key: 'career',
    label: 'Career first',
    blurb: 'Strong job markets and tech industries after the degree.',
    weights: { universities: 2, jobs: 3, safety: 1, cost: 0.5, tech: 1.5 },
  },
  {
    key: 'budget',
    label: 'On a budget',
    blurb: 'Low living costs with good access to university.',
    weights: { universities: 1.5, jobs: 1, safety: 1.5, cost: 3, tech: 1 },
  },
  {
    key: 'safe',
    label: 'Safe and settled',
    blurb: 'Safety and stability for a first time abroad.',
    weights: { universities: 1.5, jobs: 1, safety: 3, cost: 1, tech: 1 },
  },
];

/** Extra tools a ranking page carries, beside the ranked list. */
export type RankingExtra = 'etf' | 'salary' | 'pension' | 'budget' | 'housing';

export interface RankingConfig {
  route: RouteKey;
  eyebrow: string;
  title: string;
  lede: string;
  pillars: PillarDef[];
  presets: Preset[];
  /** Which plain-language strengths and risks to write. */
  focus: 'invest' | 'move';
  /** Only countries with every one of these indicators are ranked. */
  requireKeys?: string[];
  extras: RankingExtra[];
}

export const RANKINGS = {
  invest: {
    route: 'invest',
    eyebrow: 'Where to invest',
    title: 'Countries ranked for investors',
    lede: 'Growth, stability, governance, market depth and openness, scored against every other country. Change the weights to fit how you invest, and see why each country lands where it does.',
    pillars: INVEST_PILLARS,
    presets: INVEST_PRESETS,
    focus: 'invest',
    extras: ['etf'],
  },
  move: {
    route: 'move',
    eyebrow: 'Where to live and work',
    title: 'Countries ranked for moving abroad',
    lede: 'Income, jobs, safety, health, connectivity and how many people choose to move there. Set what matters to you, and check what your salary would be worth.',
    pillars: MOVE_PILLARS,
    presets: MOVE_PRESETS,
    focus: 'move',
    extras: ['salary'],
  },
  buyProperty: {
    route: 'buyProperty',
    eyebrow: 'Where to buy property',
    title: 'Countries ranked for property buyers',
    lede: 'Real house-price growth, the cost of borrowing, currency stability and how safe ownership is, for the 58 economies with a BIS house-price index.',
    pillars: PROPERTY_PILLARS,
    presets: PROPERTY_PRESETS,
    focus: 'invest',
    requireKeys: ['housing_real_yoy'],
    extras: ['housing'],
  },
  retire: {
    route: 'retire',
    eyebrow: 'Where to retire',
    title: 'Countries ranked for retirement',
    lede: 'Cost of living, health, safety, financial stability and everyday comfort. Enter a monthly pension to see what it would feel like in each country.',
    pillars: RETIRE_PILLARS,
    presets: RETIRE_PRESETS,
    focus: 'move',
    extras: ['pension'],
  },
  study: {
    route: 'study',
    eyebrow: 'Where to study',
    title: 'Countries ranked for students',
    lede: 'University access, jobs after graduating, safety, cost and tech, scored for every country. Check how far a monthly student budget would go.',
    pillars: STUDY_PILLARS,
    presets: STUDY_PRESETS,
    focus: 'move',
    extras: ['budget'],
  },
} as const satisfies Record<string, RankingConfig>;

export type RankingKey = keyof typeof RANKINGS;
