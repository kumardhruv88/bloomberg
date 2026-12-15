'use client';

import { THEMES, THEME_LABELS, type Theme } from '@kuber/ui';
import { useState } from 'react';

export function ThemeSwitcher() {
  const [theme, setTheme] = useState<Theme>('ledger');

  function apply(next: Theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
  }

  return (
    <div role="radiogroup" aria-label="Theme" className="flex gap-1 rounded border border-line p-1">
      {THEMES.map((t) => (
        <button
          key={t}
          role="radio"
          aria-checked={theme === t}
          onClick={() => apply(t)}
          className={`rounded px-3 py-1.5 text-xs font-semibold ${
            theme === t ? 'bg-ink-900 text-white' : 'text-text-2 hover:bg-surface-2'
          }`}
        >
          {THEME_LABELS[t]}
        </button>
      ))}
    </div>
  );
}
