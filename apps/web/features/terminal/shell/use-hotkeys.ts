'use client';

import type { Layout, PanelId } from '@kuber/core';
import { useEffect } from 'react';
import { focusCommandInput, useTerminal } from '../store';

/**
 * Global terminal shortcuts. Alt is used for panels because browsers reserve Ctrl+1–9 for tabs.
 *  Ctrl/⌘+K, "/"      focus command line of the focused panel
 *  Alt+1..4           focus panel N (and its command line)
 *  Alt+Shift+1/2/4    switch layout
 */
export function useHotkeys() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const { workspace, focus, setLayout } = useTerminal.getState();
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusCommandInput(workspace.focused);
        return;
      }
      if (e.key === '/' && !typing) {
        e.preventDefault();
        focusCommandInput(workspace.focused);
        return;
      }
      if (e.altKey && /^Digit[1-4]$/.test(e.code)) {
        e.preventDefault();
        const n = Number(e.code.slice(5));
        if (e.shiftKey) {
          if (n === 1 || n === 2 || n === 4) setLayout(String(n) as Layout);
          return;
        }
        const id = n as PanelId;
        focus(id);
        requestAnimationFrame(() => focusCommandInput(id));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
