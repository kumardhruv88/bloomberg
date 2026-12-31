'use client';

import { LAYOUTS } from '@kuber/core';
import { THEMES, THEME_LABELS } from '@kuber/ui';
import Link from 'next/link';
import { focusCommandInput, useTerminal } from '../store';
import { MarketClocks } from './market-clock';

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
        onClick={() => focusCommandInput(focused)}
        className="flex h-6 min-w-0 max-w-72 flex-1 items-center justify-between gap-2 rounded border border-white/15 px-2 font-mono text-[0.6875rem] text-chrome-muted hover:border-white/30"
      >
        <span className="truncate">Search securities &amp; functions…</span>
        <kbd className="hidden shrink-0 rounded sm:inline bg-white/10 px-1">Ctrl K</kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-4">
        <div className="hidden lg:block">
          <MarketClocks />
        </div>

        <div
          role="radiogroup"
          aria-label="Number of panels"
          className="hidden border border-white/15 md:flex"
        >
          {LAYOUTS.map((l) => (
            <button
              key={l}
              role="radio"
              aria-checked={layout === l}
              aria-label={l === '1' ? '1 panel' : `${l} panels`}
              title={`${l === '1' ? '1 panel' : `${l} panels`} (Alt+Shift+${l})`}
              onClick={() => setLayout(l)}
              className={`h-6 w-6 font-mono text-[0.6875rem] font-semibold leading-none ${
                layout === l
                  ? 'bg-amber-500 text-ink-900'
                  : 'text-chrome-muted hover:text-chrome-text'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        <select
          aria-label="Theme"
          value={theme}
          onChange={(e) => setTheme(e.target.value as typeof theme)}
          className="hidden h-6 rounded border border-white/15 bg-transparent sm:block px-1 font-mono text-[0.6875rem] text-chrome-text"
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
          ◆ Ask<span className="hidden sm:inline">KUBER</span>
        </button>
      </div>
    </header>
  );
}
