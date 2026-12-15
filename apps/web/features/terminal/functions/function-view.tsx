'use client';

import { getFunction, type PanelState } from '@kuber/core';

/** Placeholder renderer; real function modules are registered in the next step. */
export function FunctionView({ panel }: { panel: PanelState }) {
  const meta = getFunction(panel.fn);
  return (
    <div className="p-4 font-mono text-[12px] text-text-2">
      <p className="font-semibold text-text">
        {panel.fn} · {meta?.name ?? 'Unknown function'}
      </p>
      <p className="mt-1">{meta?.description}</p>
    </div>
  );
}
