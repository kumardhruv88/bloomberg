'use client';

import type { PanelId } from '@kuber/core';
import { Panel as ResizablePanel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import { useTerminal } from '../store';
import { Panel } from './panel';

const HANDLE =
  'bg-line-strong transition-colors data-[resize-handle-state=hover]:bg-amber-500 data-[resize-handle-state=drag]:bg-amber-500';

function Row({ ids, groupId }: { ids: [PanelId, PanelId]; groupId: string }) {
  return (
    <PanelGroup direction="horizontal" autoSaveId={groupId} className="h-full">
      <ResizablePanel defaultSize={50} minSize={20}>
        <Panel id={ids[0]} />
      </ResizablePanel>
      <PanelResizeHandle className={`w-px ${HANDLE}`} />
      <ResizablePanel defaultSize={50} minSize={20}>
        <Panel id={ids[1]} />
      </ResizablePanel>
    </PanelGroup>
  );
}

/** Resizable 1/2/4 panel layouts; split sizes persist per layout via autoSaveId. */
export function PanelGrid() {
  const layout = useTerminal((s) => s.workspace.layout);

  if (layout === '1') return <Panel id={1} />;
  if (layout === '2') return <Row ids={[1, 2]} groupId="kuber.split.2" />;

  return (
    <PanelGroup direction="vertical" autoSaveId="kuber.split.4.rows" className="h-full">
      <ResizablePanel defaultSize={55} minSize={20}>
        <Row ids={[1, 2]} groupId="kuber.split.4.top" />
      </ResizablePanel>
      <PanelResizeHandle className={`h-px ${HANDLE}`} />
      <ResizablePanel defaultSize={45} minSize={20}>
        <Row ids={[3, 4]} groupId="kuber.split.4.bottom" />
      </ResizablePanel>
    </PanelGroup>
  );
}
