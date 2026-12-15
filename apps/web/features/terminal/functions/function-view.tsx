'use client';

import { getFunction, type PanelState } from '@kuber/core';
import type { ComponentType } from 'react';
import { DesView, HpView, QView } from './company';
import { GpView } from './gp';
import { EcoView, HelpView, SetView, TopView } from './info';
import { MostView, WeiView, WView } from './markets';
import { ComingSoon } from './ui';

/** Function module registry: mnemonic → view. Unregistered functions show their roadmap note. */
const VIEWS: Record<string, ComponentType<{ panel: PanelState }>> = {
  DES: DesView,
  Q: QView,
  GP: GpView,
  HP: HpView,
  W: WView,
  WEI: WeiView,
  MOST: MostView,
  TOP: TopView,
  N: TopView,
  CN: TopView,
  ECO: EcoView,
  HELP: HelpView,
  SET: SetView,
};

const ROADMAP: Record<string, string> = {
  FA: 'Financial statements from SEC EDGAR XBRL (US) arrive in Sprint 3.',
  CF: 'Company filings with an in-app viewer arrive in Sprint 3.',
  ASK: 'Ask KUBER — the AI analyst with cited answers — arrives in Phase 2 (Sprint 5).',
};

export function FunctionView({ panel }: { panel: PanelState }) {
  const View = VIEWS[panel.fn];
  if (View) return <View panel={panel} />;
  const meta = getFunction(panel.fn);
  return (
    <ComingSoon
      fn={`${panel.fn} · ${meta?.name ?? 'Unknown function'}`}
      detail={
        ROADMAP[panel.fn] ??
        `${meta?.description ?? ''}. Scheduled for ${meta?.phase === 'P2' ? 'a later phase' : 'v1.0'} (see docs/14-roadmap.md).`
      }
    />
  );
}
