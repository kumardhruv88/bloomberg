'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useDataMode } from './data/mode';
import { AgentRunner } from './shell/agent-runner';
import { AlertWatcher } from './shell/alert-watcher';
import { AppBar } from './shell/app-bar';
import { MenuBar } from './shell/menu-bar';
import { PanelGrid } from './shell/panel-grid';
import { StatusBar } from './shell/status-bar';
import { TickerTape } from './shell/ticker-tape';
import { useHotkeys } from './shell/use-hotkeys';
import { UI_SCALES, useTerminal } from './store';

const RECHECK_MS = 30_000;

export default function TerminalApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 60_000 },
        },
      }),
  );

  // Check the API on load, then keep checking while it is unreachable, so starting the API after
  // opening the terminal switches it from sample data to live without a reload.
  useEffect(() => {
    const recheck = () => {
      const { preference, reachable } = useDataMode.getState();
      if (preference !== 'sample' && reachable === false) void useDataMode.getState().detect();
    };
    void useDataMode.getState().detect();
    const timer = window.setInterval(recheck, RECHECK_MS);
    window.addEventListener('focus', recheck);
    window.addEventListener('online', recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', recheck);
      window.removeEventListener('online', recheck);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TerminalShell />
    </QueryClientProvider>
  );
}

function TerminalShell() {
  const theme = useTerminal((s) => s.theme);
  const uiScale = useTerminal((s) => s.uiScale);
  useHotkeys();

  // Deep links from the website, e.g. /terminal?cmd=ECST%20country%3DIND: run the command once in the
  // focused panel, then drop it from the URL so a reload does not run it again.
  useEffect(() => {
    const url = new URL(window.location.href);
    const cmd = url.searchParams.get('cmd')?.trim();
    if (!cmd) return;
    const { workspace, run } = useTerminal.getState();
    run(workspace.focused, cmd.slice(0, 120));
    url.searchParams.delete('cmd');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = `${UI_SCALES[uiScale]?.px ?? 18}px`;
    return () => {
      root.style.fontSize = '';
    };
  }, [uiScale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => {
      document.documentElement.dataset.theme = 'ledger';
    };
  }, [theme]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper text-[0.8125rem] text-text">
      <AppBar />
      <MenuBar />
      <TickerTape />
      <main className="relative min-h-0 flex-1">
        <PanelGrid />
      </main>
      <StatusBar />
      <AlertWatcher />
      <AgentRunner />
    </div>
  );
}
