export function StatusBar() {
  return (
    <footer className="flex h-5 shrink-0 items-center gap-4 border-t border-line-strong bg-surface px-3 font-mono text-[10px] text-text-3">
      <span className="flex items-center gap-1.5 font-semibold text-warn">
        <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden /> SAMPLE DATA
      </span>
      <span>Live feeds connect in Sprint 2</span>
      <span className="ml-auto hidden md:inline">
        Ctrl+K command · Alt+1–4 panel · Alt+Shift+1/2/4 layout · Esc back · FN? help
      </span>
      <span>KUBER v0.1 · Not investment advice</span>
    </footer>
  );
}
