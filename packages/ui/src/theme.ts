export const THEMES = ['ledger', 'amber', 'midnight'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
  ledger: 'Ledger Light',
  amber: 'Classic Amber',
  midnight: 'Midnight',
};

/** Categorical chart colours as CSS variable references, in token order. */
export const SERIES_VARS = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);
