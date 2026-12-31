'use client';

import { LAYOUTS, type PanelId } from '@kuber/core';
import { useEffect } from 'react';
import { focusCommandInput, useTerminal } from '../store';

/**
 * Global terminal shortcuts. Alt is used for panels because browsers reserve Ctrl+1–9 for tabs.
 *  Ctrl/⌘+K, "/"      focus command line of the focused panel
 *  Alt+1..8           focus panel N (and its command line)
 *  Alt+Shift+1/2/4/6/8  switch layout
 *  Alt+Z              fill the screen with the focused panel, and back
 */
export function useHotkeys() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const { workspace, focus, setLayout, toggleZoom } = useTerminal.getState();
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
      if (e.altKey && e.code === 'KeyZ') {
        e.preventDefault();
        toggleZoom();
        return;
      }
      if (e.altKey && /^Digit[1-8]$/.test(e.code)) {
        e.preventDefault();
        const n = Number(e.code.slice(5));
        if (e.shiftKey) {
          const layout = LAYOUTS.find((l) => l === String(n));
          if (layout) setLayout(layout);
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
