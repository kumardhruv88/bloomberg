'use client';

import { getFunction, type PanelState } from '@kuber/core';
import type { ComponentType } from 'react';
import { CompView, CorrView, StatView, TechView, WcrsView, YcView } from './analytics';
import { DesView, HpView, QView } from './company';
import { ErnView, HdsView, RvView } from './company-data';
import { CfView, FaView } from './fundamentals';
import { EqsView, ImapView, SectView } from './equities';
import { GpView } from './gp';
import { CrypView, EcstView, GlcoView } from './global';
import { EcoView, HelpView, SetView } from './info';
import { MostView, WeiView, WView } from './markets';
import { CnView, NiView, NView, TopView } from './news';
import { ComingSoon } from './ui';

/** Function module registry: mnemonic → view. Unregistered functions show their roadmap note. */
const VIEWS: Record<string, ComponentType<{ panel: PanelState }>> = {
  DES: DesView,
  Q: QView,
  GP: GpView,
  HP: HpView,
  FA: FaView,
  COMP: CompView,
  TECH: TechView,
  CORR: CorrView,
  YC: YcView,
  WCRS: WcrsView,
  STAT: StatView,
  CRYP: CrypView,
  GLCO: GlcoView,
  ECST: EcstView,
  EQS: EqsView,
  SECT: SectView,
  IMAP: ImapView,
  CF: CfView,
  W: WView,
  WEI: WeiView,
  MOST: MostView,
  TOP: TopView,
  N: NView,
  NI: NiView,
  CN: CnView,
  ERN: ErnView,
  HDS: HdsView,
  RV: RvView,
  ECO: EcoView,
  HELP: HelpView,
  SET: SetView,
};

const ROADMAP: Record<string, string> = {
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
