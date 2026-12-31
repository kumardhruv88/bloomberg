'use client';

import { useDataMode } from '../data/mode';

function ModeBadge() {
  const mode = useDataMode((s) => s.mode);
  const apiVersion = useDataMode((s) => s.apiVersion);
  const reachable = useDataMode((s) => s.reachable);

  if (mode === null) {
    return (
      <span className="flex items-center gap-1.5 font-semibold text-text-3">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-text-3" aria-hidden /> CONNECTING
      </span>
    );
  }
  if (mode === 'live' && reachable === false) {
    return (
      <>
        <span className="flex items-center gap-1.5 font-semibold text-down">
          <span className="h-1.5 w-1.5 rounded-full bg-down" aria-hidden /> API OFFLINE
        </span>
        <span>Live API is selected but not responding · checking again every 30 s</span>
      </>
    );
  }
  if (mode === 'live') {
    return (
      <>
        <span className="flex shrink-0 items-center gap-1.5 font-semibold text-up">
          <span className="h-1.5 w-1.5 rounded-full bg-up" aria-hidden /> LIVE · EOD
        </span>
        <span className="hidden truncate lg:inline">
          KUBER API{apiVersion ? ` v${apiVersion}` : ''} · end-of-day prices
        </span>
      </>
    );
  }
  return (
    <>
      <span className="flex items-center gap-1.5 font-semibold text-warn">
        <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden /> SAMPLE DATA
      </span>
      <span>
        {reachable === false
          ? 'API offline · showing the built-in sample universe · checking again every 30 s'
          : 'Sample data selected in SET'}
      </span>
    </>
  );
}

export function StatusBar() {
  return (
    <footer className="flex h-5 shrink-0 items-center gap-4 border-t border-line-strong bg-surface px-3 font-mono text-[0.625rem] text-text-3">
      <ModeBadge />
      <span className="ml-auto hidden truncate md:inline">
        Ctrl+K command · Ctrl+Enter other panel · Alt+1–8 panel · Alt+Shift+1/2/4/6/8 layout · Alt+Z
        zoom · Esc back · FN? help
      </span>
      <span className="ml-auto shrink-0 md:ml-0">KUBER v1.0 · Not investment advice</span>
    </footer>
  );
}
