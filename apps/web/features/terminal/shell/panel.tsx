'use client';

import { formatSecurity, getFunction, type LinkColor, type PanelId } from '@kuber/core';
import { FunctionView, viewKey } from '../functions/function-view';
import { useTerminal } from '../store';
import { CommandInput } from './command-input';
import { PanelBoundary } from './panel-boundary';

const LINK_BG: Record<LinkColor, string> = {
  amber: 'bg-amber-500',
  blue: 'bg-blue-600',
  green: 'bg-up',
  violet: 'bg-[var(--series-4)]',
};

export function Panel({ id }: { id: PanelId }) {
  const panel = useTerminal((s) => s.workspace.panels[id]);
  const isFocused = useTerminal((s) => s.workspace.focused === id);
  const focus = useTerminal((s) => s.focus);
  const back = useTerminal((s) => s.back);
  const cycleLink = useTerminal((s) => s.cycleLink);
  const zoomed = useTerminal((s) => s.zoomed) && isFocused;
  const toggleZoom = useTerminal((s) => s.toggleZoom);
  const meta = getFunction(panel.fn);

  const title = [panel.security ? formatSecurity(panel.security) : null, meta?.name ?? panel.fn]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      aria-label={`Panel ${id}: ${title}`}
      onMouseDown={() => !isFocused && focus(id)}
      className={`flex min-h-0 flex-col bg-surface ${
        // Zoomed, the panel covers the grid but stays mounted, so its work and scroll survive.
        zoomed ? 'absolute inset-0 z-40' : 'h-full'
      } ${isFocused ? 'outline outline-1 -outline-offset-1 outline-amber-500' : ''}`}
    >
      <header className="flex h-7 shrink-0 items-center gap-2 bg-chrome px-2 text-chrome-text">
        <button
          onClick={() => cycleLink(id)}
          title={
            panel.link ? `Linked: ${panel.link} (click to change)` : 'Not linked (click to link)'
          }
          aria-label="Change panel link colour"
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            panel.link ? LINK_BG[panel.link] : 'border border-chrome-muted'
          }`}
        />
        <span className="font-mono text-[0.625rem] text-chrome-muted">{id}</span>
        <CommandInput id={id} placeholder={title} />
        <span className="shrink-0 rounded-sm bg-amber-500 px-1.5 font-mono text-[0.6875rem] font-bold leading-[1.125rem] text-ink-900">
          {panel.fn}
        </span>
        <button
          onClick={() => back(id)}
          disabled={panel.history.length === 0}
          title="Back (Esc)"
          aria-label="Back"
          className="shrink-0 px-1 font-mono text-[0.75rem] text-chrome-muted hover:text-chrome-text disabled:opacity-30"
        >
          ←
        </button>
        <button
          onClick={() => toggleZoom(id)}
          aria-pressed={zoomed}
          title={zoomed ? 'Back to all panels (Alt+Z)' : 'Fill the screen (Alt+Z)'}
          aria-label={zoomed ? 'Back to all panels' : 'Fill the screen with this panel'}
          className="hidden shrink-0 px-1 font-mono text-[0.75rem] text-chrome-muted hover:text-chrome-text md:block"
        >
          {zoomed ? '⤡' : '⤢'}
        </button>
      </header>

      {panel.error && (
        <div
          role="alert"
          className="shrink-0 border-b border-line bg-flash-down px-3 py-1 font-mono text-[0.6875rem] text-down"
        >
          {panel.error}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <PanelBoundary
          key={viewKey(panel)}
          title={title}
          canGoBack={panel.history.length > 0}
          onBack={() => back(id)}
        >
          <FunctionView panel={panel} />
        </PanelBoundary>
      </div>
    </section>
  );
}
