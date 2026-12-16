'use client';

import dynamic from 'next/dynamic';

// Workspace state lives in localStorage, so render the terminal on the client only.
const TerminalApp = dynamic(() => import('@/features/terminal/terminal-app'), {
  ssr: false,
  loading: () => (
    <div className="flex h-dvh items-center justify-center bg-paper font-mono text-[0.75rem] text-text-3">
      Loading terminal…
    </div>
  ),
});

export function TerminalClient() {
  return <TerminalApp />;
}
