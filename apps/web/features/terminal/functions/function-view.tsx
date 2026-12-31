'use client';

import { getFunction, type PanelState } from '@kuber/core';
import type { ComponentType } from 'react';
import { AgntView, NoteView } from './agents';
import { AlrtView } from './alerts';
import { LpView } from './launchpad';
import { AskView, SummView } from './ask';
import { CompView, CorrView, StatView, TechView, VolaView, WcrsView, YcView } from './analytics';
import { DesView, HpView, QView } from './company';
import { AnrView, ErnView, HdsView, IpoView, RvView } from './company-data';
import { CfView, DvdView, FaView, MgmtView } from './fundamentals';
import { EqsView, ImapView, SectView } from './equities';
import { GpView } from './gp';
import { CrypView, EcstView, GlcoView } from './global';
import { HelpView, SetView } from './info';
import { GipView } from './intraday';
import { CbnkView, EcoView, FearView, FredView, SprdView } from './macro';
import { MostView, WeiView, WView } from './markets';
import { CnView, NiView, NView, TopView } from './news';
import { OmonView, OvmeView } from './options';
import { BetaView, PerfView, SeagView } from './performance';
import { PortView, PrtuView, RiskView } from './portfolio';
import {
  AnltView,
  BtstView,
  IndsView,
  MembView,
  MktsView,
  RankView,
  ScorView,
  TsigView,
} from './trading';
import { ComingSoon } from './ui';
import { CmktView, FxcaView, HpiView, TrdeView, WbView, WebView, WeoView } from './world';

/** Function module registry: mnemonic → view. Unregistered functions show their roadmap note. */
export const VIEWS: Record<string, ComponentType<{ panel: PanelState }>> = {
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
  ASK: AskView,
  SUMM: SummView,
  ALRT: AlrtView,
  LP: LpView,
  DVD: DvdView,
  MGMT: MgmtView,
  ANR: AnrView,
  IPO: IpoView,
  VOLA: VolaView,
  SPRD: SprdView,
  FEAR: FearView,
  GIP: GipView,
  NOTE: NoteView,
  AGNT: AgntView,
  FRED: FredView,
  CBNK: CbnkView,
  PORT: PortView,
  PRTU: PrtuView,
  RISK: RiskView,
  TSIG: TsigView,
  RANK: RankView,
  ANLT: AnltView,
  INDS: IndsView,
  MEMB: MembView,
  MKTS: MktsView,
  BTST: BtstView,
  SCOR: ScorView,
  OMON: OmonView,
  OVME: OvmeView,
  SEAG: SeagView,
  PERF: PerfView,
  BETA: BetaView,
  CMKT: CmktView,
  FXCA: FxcaView,
  WB: WbView,
  WEO: WeoView,
  HPI: HpiView,
  TRDE: TrdeView,
  WEB: WebView,
};

/** Identity of a panel's command (function, security, args; not menu picks). */
export function viewKey(panel: PanelState): string {
  const { menu: _menu, ...args } = panel.args;
  const sec = panel.security;
  const secKey = sec ? [sec.ticker, sec.market ?? '', sec.assetClass ?? ''].join(':') : '';
  const argKey = Object.keys(args)
    .sort()
    .map((k) => `${k}=${args[k]}`)
    .join('&');
  return `${panel.fn}|${secKey}|${argKey}`;
}

export function FunctionView({ panel }: { panel: PanelState }) {
  const View = VIEWS[panel.fn];
  // Views seed local state (tab, range, query) from their args on mount. Keying on the command
  // remounts them when the same function is re-run with new args or another security, so
  // "N q=gold" over an open N search really searches. Menu picks stay in place (handled live).
  if (View) return <View key={viewKey(panel)} panel={panel} />;
  const meta = getFunction(panel.fn);
  return (
    <ComingSoon
      fn={`${panel.fn} · ${meta?.name ?? 'Unknown function'}`}
      detail={`${meta?.description ?? ''}. Not built yet: planned for ${meta?.phase === 'P2' ? 'a later release' : 'v1.0'}. Type HELP to see every function you can run today.`}
    />
  );
}
