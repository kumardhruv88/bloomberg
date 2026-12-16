'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useDataMode } from './data/mode';
import { AppBar } from './shell/app-bar';
import { PanelGrid } from './shell/panel-grid';
import { StatusBar } from './shell/status-bar';
import { TickerTape } from './shell/ticker-tape';
import { useHotkeys } from './shell/use-hotkeys';
import { useTerminal } from './store';

export default function TerminalApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 60_000 },
        },
      }),
  );

  useEffect(() => {
    void useDataMode.getState().detect();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TerminalShell />
    </QueryClientProvider>
  );
}

function TerminalShell() {
  const theme = useTerminal((s) => s.theme);
  useHotkeys();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => {
      document.documentElement.dataset.theme = 'ledger';
    };
  }, [theme]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper text-[13px] text-text">
      <AppBar />
      <TickerTape />
      <main className="min-h-0 flex-1">
        <PanelGrid />
      </main>
      <StatusBar />
    </div>
  );
}
