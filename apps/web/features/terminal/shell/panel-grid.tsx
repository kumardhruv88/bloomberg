'use client';

import { Group, Panel as ResizablePanel, Separator } from 'react-resizable-panels';
import { useTerminal } from '../store';
import { Panel } from './panel';

const SEP =
  'bg-line-strong data-[separator]:hover:bg-amber-500 data-[separator=active]:bg-amber-500 transition-colors';

export function PanelGrid() {
  const layout = useTerminal((s) => s.workspace.layout);

  if (layout === '1') {
    return <Panel id={1} />;
  }

  if (layout === '2') {
    return (
      <Group orientation="horizontal" className="h-full">
        <ResizablePanel defaultSize="50" minSize="20">
          <Panel id={1} />
        </ResizablePanel>
        <Separator className={`w-px ${SEP}`} />
        <ResizablePanel defaultSize="50" minSize="20">
          <Panel id={2} />
        </ResizablePanel>
      </Group>
    );
  }

  return (
    <Group orientation="vertical" className="h-full">
      <ResizablePanel defaultSize="55" minSize="20">
        <Group orientation="horizontal" className="h-full">
          <ResizablePanel defaultSize="50" minSize="20">
            <Panel id={1} />
          </ResizablePanel>
          <Separator className={`w-px ${SEP}`} />
          <ResizablePanel defaultSize="50" minSize="20">
            <Panel id={2} />
          </ResizablePanel>
        </Group>
      </ResizablePanel>
      <Separator className={`h-px ${SEP}`} />
      <ResizablePanel defaultSize="45" minSize="20">
        <Group orientation="horizontal" className="h-full">
          <ResizablePanel defaultSize="50" minSize="20">
            <Panel id={3} />
          </ResizablePanel>
          <Separator className={`w-px ${SEP}`} />
          <ResizablePanel defaultSize="50" minSize="20">
            <Panel id={4} />
          </ResizablePanel>
        </Group>
      </ResizablePanel>
    </Group>
  );
}
