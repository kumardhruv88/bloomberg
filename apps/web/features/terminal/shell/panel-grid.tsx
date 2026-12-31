'use client';

import { formatSecurity, visiblePanels, type PanelId } from '@kuber/core';
import { Fragment, useSyncExternalStore } from 'react';
import { Panel as ResizablePanel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { useTerminal } from '../store';
import { Panel } from './panel';

const HANDLE =
  'bg-line-strong transition-colors data-[resize-handle-state=hover]:bg-amber-500 data-[resize-handle-state=drag]:bg-amber-500';

const PHONE = '(max-width: 767px)';
const WIDE = '(min-width: 1200px)';

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Panels cut into rows of `columns`, in reading order. */
export function toRows(ids: readonly PanelId[], columns: number): PanelId[][] {
  const rows: PanelId[][] = [];
  for (let i = 0; i < ids.length; i += columns) rows.push(ids.slice(i, i + columns));
  return rows;
}

function Row({ ids, groupId }: { ids: PanelId[]; groupId: string }) {
  return (
    <PanelGroup direction="horizontal" autoSaveId={groupId} className="h-full">
      {ids.map((id, i) => (
        <Fragment key={id}>
          {i > 0 && <PanelResizeHandle className={`w-px ${HANDLE}`} />}
          <ResizablePanel id={`p${id}`} order={i} defaultSize={100 / ids.length} minSize={12}>
            <Panel id={id} />
          </ResizablePanel>
        </Fragment>
      ))}
    </PanelGroup>
  );
}

/**
 * Resizable grid of 1 to 8 panels; split sizes persist per arrangement via autoSaveId. Below
 * 1200px, six and eight panels keep two columns and scroll. A phone shows one panel with tabs.
 */
export function PanelGrid() {
  const layout = useTerminal((s) => s.workspace.layout);
  const phone = useMedia(PHONE);
  const wide = useMedia(WIDE);
  const ids = visiblePanels(layout);

  if (phone) return <PhonePanels ids={ids} />;
  if (ids.length === 1) return <Panel id={1} />;

  const columns = ids.length <= 4 || !wide ? 2 : ids.length / 2;
  const rows = toRows(ids, columns);
  const key = `kuber.split.${ids.length}x${columns}`;
  if (rows.length === 1) return <Row ids={rows[0]!} groupId={key} />;
  return (
    <div className="h-full overflow-y-auto">
      <PanelGroup
        key={key}
        direction="vertical"
        autoSaveId={key}
        className="h-full"
        style={rows.length > 2 ? { height: `${rows.length * 20}rem` } : undefined}
      >
        {rows.map((row, i) => (
          <Fragment key={row[0]}>
            {i > 0 && <PanelResizeHandle className={`h-px ${HANDLE}`} />}
            <ResizablePanel id={`r${i}`} order={i} defaultSize={100 / rows.length} minSize={12}>
              <Row ids={row} groupId={`${key}.${i}`} />
            </ResizablePanel>
          </Fragment>
        ))}
      </PanelGroup>
    </div>
  );
}

function PhonePanels({ ids }: { ids: PanelId[] }) {
  const focused = useTerminal((s) => s.workspace.focused);
  const panels = useTerminal((s) => s.workspace.panels);
  const focus = useTerminal((s) => s.focus);
  return (
    <div className="flex h-full flex-col">
      {ids.length > 1 && (
        <nav
          aria-label="Panels"
          className="flex shrink-0 overflow-x-auto border-b border-line-strong bg-surface"
        >
          {ids.map((id) => {
            const p = panels[id];
            return (
              <button
                key={id}
                aria-current={focused === id ? 'true' : undefined}
                onClick={() => focus(id)}
                className={`min-h-10 shrink-0 whitespace-nowrap border-b-2 px-3 font-mono text-[0.75rem] ${
                  focused === id
                    ? 'border-amber-500 font-semibold text-text'
                    : 'border-transparent text-text-2'
                }`}
              >
                {[p.security && formatSecurity(p.security), p.fn].filter(Boolean).join(' ')}
              </button>
            );
          })}
        </nav>
      )}
      <div className="min-h-0 flex-1">
        <Panel key={focused} id={focused} />
      </div>
    </div>
  );
}
