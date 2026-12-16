'use client';

import type { Layout } from '@kuber/core';
import { THEMES, THEME_LABELS } from '@kuber/ui';
import Link from 'next/link';
import { focusCommandInput, useTerminal } from '../store';
import { MarketClocks } from './market-clock';

const LAYOUTS: { value: Layout; label: string; icon: string }[] = [
  { value: '1', label: 'Single panel', icon: '▢' },
  { value: '2', label: 'Two panels', icon: '▥' },
  { value: '4', label: 'Four panels', icon: '▦' },
];

export function AppBar() {
  const layout = useTerminal((s) => s.workspace.layout);
  const focused = useTerminal((s) => s.workspace.focused);
  const setLayout = useTerminal((s) => s.setLayout);
  const theme = useTerminal((s) => s.theme);
  const setTheme = useTerminal((s) => s.setTheme);
  const run = useTerminal((s) => s.run);

  return (
    <header className="flex h-9 shrink-0 items-center gap-4 border-b border-black bg-chrome px-3 text-chrome-text">
      <Link href="/" className="font-display text-sm font-bold tracking-tight">
        KUBER<span className="text-amber-500">▲</span>
      </Link>
      <button
        onClick={() => run(focused, 'LP')}
        title="Layouts: open a ready-made or saved workspace (LP)"
        className="font-mono text-[0.6875rem] text-chrome-muted hover:text-chrome-text"
      >
        Layouts
      </button>

      <button
        onClick={() => focusCommandInput(focused)}
        className="ml-4 flex h-6 w-72 items-center justify-between rounded border border-white/15 px-2 font-mono text-[0.6875rem] text-chrome-muted hover:border-white/30"
      >
        <span>Search securities &amp; functions…</span>
        <kbd className="rounded bg-white/10 px-1">Ctrl K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-4">
        <MarketClocks />

        <div role="radiogroup" aria-label="Panel layout" className="flex">
          {LAYOUTS.map((l) => (
            <button
              key={l.value}
              role="radio"
              aria-checked={layout === l.value}
              aria-label={l.label}
              title={`${l.label} (Alt+Shift+${l.value})`}
              onClick={() => setLayout(l.value)}
              className={`h-6 w-7 text-sm leading-none ${
                layout === l.value ? 'text-amber-500' : 'text-chrome-muted hover:text-chrome-text'
              }`}
            >
              {l.icon}
            </button>
          ))}
        </div>

        <select
          aria-label="Theme"
          value={theme}
          onChange={(e) => setTheme(e.target.value as typeof theme)}
          className="h-6 rounded border border-white/15 bg-transparent px-1 font-mono text-[0.6875rem] text-chrome-text"
        >
          {THEMES.map((t) => (
            <option key={t} value={t} className="text-black">
              {THEME_LABELS[t]}
            </option>
          ))}
        </select>

        <button
          onClick={() => run(focused, 'ASK')}
          title="Ask KUBER in the focused panel"
          className="flex h-6 items-center gap-1.5 rounded bg-blue-600 px-2.5 text-[0.6875rem] font-semibold text-white hover:bg-blue-700"
        >
          ◆ Ask KUBER
        </button>
      </div>
    </header>
  );
}
