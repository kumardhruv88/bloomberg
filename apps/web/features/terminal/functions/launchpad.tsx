'use client';

import { formatSecurity, visiblePanels, type PanelState } from '@kuber/core';
import { useEffect, useState } from 'react';
import { findLayout, PRESETS, restore, useLayouts, type SavedLayout } from '../data/layouts';
import { useTerminal } from '../store';
import { SectionLabel, ViewFooter, ViewShell } from './ui';

function panelsText(l: SavedLayout): string {
  return visiblePanels(l.layout)
    .map((id) => {
      const v = l.panels[id];
      return v
        ? [v.security ? formatSecurity(v.security) : null, v.fn].filter(Boolean).join(' ')
        : '';
    })
    .join(' · ');
}

/**
 * LP: launchpad. Load a ready-made or saved workspace, or save the current one.
 * LP load=morning · LP save=My_desk
 */
export function LpView({ panel }: { panel: PanelState }) {
  const { saved, save, remove } = useLayouts();
  const loadWorkspace = useTerminal((s) => s.loadWorkspace);
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const load = (l: SavedLayout) => loadWorkspace(restore(l));

  useEffect(() => {
    const { args } = panel;
    if (args.save) {
      const ws = useTerminal.getState().workspace;
      const done = useLayouts.getState().save(ws, args.save.replace(/[_+]/g, ' '));
      setMessage(
        done ? `Saved “${done.name}”.` : 'Could not save: use a name, and keep up to 30 layouts.',
      );
    } else if (args.load) {
      const l = findLayout([...useLayouts.getState().saved, ...PRESETS], args.load);
      if (l) loadWorkspace(restore(l));
      else setMessage(`No layout called “${args.load.replace(/[_+]/g, ' ')}”.`);
    }
    // Arguments act once, when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const card = (l: SavedLayout, own: boolean) => (
    <li key={l.id} className="border border-line bg-surface p-2.5">
      <div className="flex items-baseline gap-2">
        <p className="font-semibold text-text">{l.name}</p>
        <span className="font-mono text-[0.625rem] text-text-3">
          {l.layout === '1' ? '1 panel' : `${l.layout} panels`}
        </span>
      </div>
      {l.description && <p className="mt-0.5 text-[0.75rem] text-text-2">{l.description}</p>}
      <p className="mt-1 truncate font-mono text-[0.6875rem] text-text-3">{panelsText(l)}</p>
      <div className="mt-2 flex gap-3 text-[0.75rem]">
        <button onClick={() => load(l)} className="font-semibold text-blue-600 hover:underline">
          Open
        </button>
        {own && (
          <button
            onClick={() => {
              if (window.confirm(`Delete the layout "${l.name}"?`)) remove(l.id);
            }}
            className="text-text-3 hover:text-down"
          >
            Delete
          </button>
        )}
        {own && l.savedAt && (
          <span className="ml-auto font-mono text-[0.625rem] text-text-3">
            saved {l.savedAt.slice(0, 10)}
          </span>
        )}
      </div>
    </li>
  );

  return (
    <ViewShell
      footer={
        <ViewFooter
          source="Your layouts (this browser)"
          note="Opening a layout replaces all four panels"
        />
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const done = save(useTerminal.getState().workspace, name);
          setMessage(done ? `Saved “${done.name}”.` : 'Give the layout a name (up to 30 layouts).');
          if (done) setName('');
        }}
        className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-[0.75rem]"
      >
        <label htmlFor={`lp-name-${panel.id}`} className="text-text-2">
          Save the current layout as
        </label>
        <input
          id={`lp-name-${panel.id}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="e.g. My desk"
          className="h-6 w-40 rounded-sm border border-line bg-surface-2 px-1.5 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          className="h-6 rounded-sm bg-blue-600 px-2.5 font-semibold text-white hover:bg-blue-700"
        >
          Save
        </button>
        {message && <span className="text-text-2">{message}</span>}
      </form>

      {saved.length > 0 && (
        <>
          <SectionLabel>Your layouts</SectionLabel>
          <ul className="grid gap-2 px-3 pb-2 @lg:grid-cols-2">
            {saved.map((l) => card(l, true))}
          </ul>
        </>
      )}
      <SectionLabel>Ready-made</SectionLabel>
      <ul className="grid gap-2 px-3 pb-3 @lg:grid-cols-2">{PRESETS.map((l) => card(l, false))}</ul>
    </ViewShell>
  );
}
