'use client';

import {
  CATEGORY_LABELS,
  formatSecurity,
  FUNCTIONS,
  type FunctionCategory,
  type FunctionMeta,
} from '@kuber/core';
import { useEffect, useRef, useState } from 'react';
import { PRESETS, restore, useLayouts } from '../data/layouts';
import { AVAILABLE_FUNCTIONS } from '../functions/available';
import { useTerminal } from '../store';

const SHORT: Partial<Record<FunctionCategory, string>> = {
  price: 'Charts',
  markets: 'Markets',
  macro: 'Macro',
  analytics: 'Analytics',
  ai: 'AI',
};
const CATEGORIES = Object.keys(CATEGORY_LABELS) as FunctionCategory[];

/** Every function that runs today, by category, in catalog order. */
export function menuFunctions(category: FunctionCategory): FunctionMeta[] {
  return FUNCTIONS.filter((f) => f.category === category && AVAILABLE_FUNCTIONS.has(f.mnemonic));
}

const ITEM =
  'flex w-full items-baseline gap-3 px-3 py-1.5 text-left hover:bg-amber-50 focus:bg-amber-50 focus:outline-none disabled:opacity-45 disabled:hover:bg-transparent';

/** Function menus and ready-made desks. Everything runs in the focused panel. */
export function MenuBar() {
  const [open, setOpen] = useState<{ key: string; left: number; top: number } | null>(null);
  const bar = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focused = useTerminal((s) => s.workspace.focused);
  const security = useTerminal((s) => s.workspace.panels[s.workspace.focused].security);
  const run = useTerminal((s) => s.run);
  const loadWorkspace = useTerminal((s) => s.loadWorkspace);
  const saved = useLayouts((s) => s.saved);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!bar.current?.contains(t) && !menu.current?.contains(t)) setOpen(null);
    };
    const close = () => setOpen(null);
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  function show(key: string, el: HTMLElement) {
    const box = el.getBoundingClientRect();
    const width = Math.min(window.innerWidth - 16, 26 * parseFloat(rootSize()));
    setOpen({
      key,
      left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)),
      top: box.bottom,
    });
  }

  function step(by: number) {
    const keys = [...CATEGORIES, 'desks'];
    const next = keys[(keys.indexOf(open!.key) + by + keys.length) % keys.length]!;
    const el = bar.current?.querySelector<HTMLElement>(`[data-menu="${next}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show(next, el);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') {
      const key = open.key;
      setOpen(null);
      bar.current?.querySelector<HTMLElement>(`[data-menu="${key}"]`)?.focus();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...menu.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else return;
    e.preventDefault();
  }

  const pick = (action: () => void) => {
    setOpen(null);
    action();
  };

  const trigger = (key: string, label: string) => (
    <button
      key={key}
      data-menu={key}
      aria-haspopup="true"
      aria-expanded={open?.key === key}
      onClick={(e) => (open?.key === key ? setOpen(null) : show(key, e.currentTarget))}
      onMouseEnter={(e) => open && open.key !== key && show(key, e.currentTarget)}
      className={`h-full shrink-0 whitespace-nowrap px-2.5 font-semibold ${
        open?.key === key ? 'bg-amber-500 text-ink-900' : 'text-chrome-text hover:bg-white/10'
      }`}
    >
      {label}
    </button>
  );

  return (
    <>
      <nav
        ref={bar}
        aria-label="Function menu"
        onKeyDown={onKeyDown}
        className="flex h-7 shrink-0 items-center overflow-x-auto border-b border-black bg-chrome px-1 text-[0.6875rem] [scrollbar-width:none]"
      >
        {CATEGORIES.map((c) => trigger(c, SHORT[c] ?? CATEGORY_LABELS[c]))}
        <span className="mx-2 h-3.5 w-px shrink-0 bg-white/20" aria-hidden />
        {trigger('desks', 'Desks')}
      </nav>
      {open && (
        <div
          ref={menu}
          onKeyDown={onKeyDown}
          style={{ left: open.left, top: open.top }}
          className="fixed z-50 max-h-[70vh] w-[26rem] max-w-[calc(100vw-1rem)] overflow-y-auto border border-line-strong bg-surface py-1 text-[0.75rem] text-text shadow-[var(--shadow-pop)]"
        >
          {open.key === 'desks' ? (
            <>
              {[...saved, ...PRESETS].map((l) => (
                <button
                  key={l.id}
                  className={ITEM}
                  onClick={() => pick(() => loadWorkspace(restore(l)))}
                >
                  <span className="w-32 shrink-0 font-semibold">{l.name}</span>
                  <span className="min-w-0 flex-1 text-text-2">
                    {l.description ?? `Saved ${l.savedAt?.slice(0, 10) ?? ''}`}
                  </span>
                </button>
              ))}
              <button
                className={`${ITEM} mt-1 border-t border-line`}
                onClick={() => pick(() => run(focused, 'LP'))}
              >
                <span className="w-32 shrink-0 font-semibold">Save this desk</span>
                <span className="text-text-2">Keep the panels you have open now</span>
              </button>
            </>
          ) : (
            menuFunctions(open.key as FunctionCategory).map((f) => {
              const blocked = f.requiresSecurity && !security;
              return (
                <button
                  key={f.mnemonic}
                  disabled={blocked}
                  className={ITEM}
                  onClick={() => pick(() => run(focused, f.mnemonic))}
                >
                  <span className="w-12 shrink-0 font-mono font-semibold text-blue-600">
                    {f.mnemonic}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{f.name}</span>
                    <span className="block text-[0.6875rem] text-text-2">{f.description}</span>
                  </span>
                  {f.requiresSecurity && (
                    <span className="shrink-0 font-mono text-[0.625rem] text-text-3">
                      {security ? formatSecurity(security) : 'needs a security'}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </>
  );
}

const rootSize = () => getComputedStyle(document.documentElement).fontSize;
