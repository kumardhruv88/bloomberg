'use client';

import { FUNCTIONS, getFunction, type FunctionCategory, type PanelState } from '@kuber/core';
import { THEMES, THEME_LABELS } from '@kuber/ui';
import { useDataMode, type DataPreference } from '../data/mode';
import { UI_SCALES, useTerminal, type UiScale } from '../store';
import { AVAILABLE_FUNCTIONS } from './available';
import { SectionLabel, ViewFooter, ViewShell } from './ui';

// ── Sample headlines (TOP / N / NI in sample mode) ──────────────────────────────────────────────────────────────────
// Placeholder headlines: intentionally generic (no claims about specific companies).
const SAMPLE_NEWS: { time: string; topic: string; title: string; sentiment: number }[] = [
  {
    time: '09:42',
    topic: 'Markets',
    title: 'Global equities steady as investors await central-bank decisions',
    sentiment: 0.1,
  },
  {
    time: '09:31',
    topic: 'Rates',
    title: 'Treasury yields edge higher ahead of inflation data',
    sentiment: -0.2,
  },
  {
    time: '09:18',
    topic: 'India',
    title: 'Indian benchmark indices open higher, banks lead gains',
    sentiment: 0.4,
  },
  {
    time: '09:05',
    topic: 'FX',
    title: 'Dollar mixed against major currencies in early trade',
    sentiment: 0,
  },
  {
    time: '08:52',
    topic: 'Commodities',
    title: 'Oil prices hold range as supply outlook stays in focus',
    sentiment: -0.05,
  },
  {
    time: '08:40',
    topic: 'Crypto',
    title: 'Bitcoin volatility rises as trading volumes pick up',
    sentiment: 0.2,
  },
  {
    time: '08:22',
    topic: 'Tech',
    title: 'Semiconductor stocks in focus ahead of sector earnings',
    sentiment: 0.15,
  },
  {
    time: '08:10',
    topic: 'Banks',
    title: 'Bank stocks track yield-curve moves; net interest margins watched',
    sentiment: 0,
  },
  {
    time: '07:55',
    topic: 'Macro',
    title: 'Economists split on timing of next policy-rate move',
    sentiment: -0.1,
  },
  {
    time: '07:38',
    topic: 'Regulation',
    title: 'Regulators publish consultation on market-data transparency',
    sentiment: 0.05,
  },
];

function SentimentDot({ v }: { v: number }) {
  const cls = v > 0.1 ? 'bg-up' : v < -0.1 ? 'bg-down' : 'bg-flat';
  const label = v > 0.1 ? 'Positive' : v < -0.1 ? 'Negative' : 'Neutral';
  return (
    <span
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${cls}`}
      title={`${label} sentiment`}
    />
  );
}

export function SampleHeadlines() {
  return (
    <ViewShell
      footer={<ViewFooter sample note="Example headlines shown while the API is offline" />}
    >
      <ul className="divide-y divide-line">
        {SAMPLE_NEWS.map((n) => (
          <li
            key={n.time + n.title}
            className="flex items-center gap-3 px-3 py-1.5 hover:bg-amber-50"
          >
            <span className="tabular w-10 shrink-0 font-mono text-[0.6875rem] text-text-3">
              {n.time}
            </span>
            <SentimentDot v={n.sentiment} />
            <span className="w-20 shrink-0 text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-blue-600">
              {n.topic}
            </span>
            <span className="truncate text-[0.8125rem] text-text">{n.title}</span>
            <span className="ml-auto shrink-0 rounded-sm bg-warn/10 px-1 font-mono text-[0.5625rem] font-semibold text-warn">
              SAMPLE
            </span>
          </li>
        ))}
      </ul>
    </ViewShell>
  );
}

// ── ECO ──────────────────────────────────────────────────────────────────────
const SAMPLE_ECO: {
  date: string;
  time: string;
  ccy: string;
  event: string;
  importance: 1 | 2 | 3;
  prior: string;
  consensus: string;
}[] = [
  {
    date: '2026-12-15',
    time: '13:30',
    ccy: 'USD',
    event: 'Empire State Manufacturing',
    importance: 2,
    prior: '31.2',
    consensus: '12.0',
  },
  {
    date: '2026-12-16',
    time: '05:30',
    ccy: 'INR',
    event: 'WPI Inflation (YoY)',
    importance: 2,
    prior: '2.4%',
    consensus: '2.2%',
  },
  {
    date: '2026-12-16',
    time: '13:30',
    ccy: 'USD',
    event: 'Retail Sales (MoM)',
    importance: 3,
    prior: '0.4%',
    consensus: '0.5%',
  },
  {
    date: '2026-12-17',
    time: '07:00',
    ccy: 'GBP',
    event: 'CPI (YoY)',
    importance: 3,
    prior: '2.3%',
    consensus: '2.6%',
  },
  {
    date: '2026-12-17',
    time: '19:00',
    ccy: 'USD',
    event: 'FOMC Rate Decision',
    importance: 3,
    prior: '4.75%',
    consensus: '4.50%',
  },
  {
    date: '2026-12-18',
    time: '03:00',
    ccy: 'JPY',
    event: 'BoJ Policy Rate',
    importance: 3,
    prior: '0.25%',
    consensus: '0.25%',
  },
  {
    date: '2026-12-18',
    time: '12:00',
    ccy: 'GBP',
    event: 'BoE Rate Decision',
    importance: 3,
    prior: '4.75%',
    consensus: '4.75%',
  },
  {
    date: '2026-12-19',
    time: '13:30',
    ccy: 'USD',
    event: 'GDP (QoQ, final)',
    importance: 2,
    prior: '2.8%',
    consensus: '2.8%',
  },
  {
    date: '2026-12-20',
    time: '13:30',
    ccy: 'USD',
    event: 'Core PCE Price Index (MoM)',
    importance: 3,
    prior: '0.3%',
    consensus: '0.2%',
  },
];

export function EcoView() {
  return (
    <ViewShell
      footer={
        <ViewFooter
          sample
          note="Times UTC · example calendar; live release dates are not connected yet"
        />
      }
    >
      <table className="w-full text-[0.75rem]">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.06em] text-text-2">
            {['Date', 'Time', 'Ccy', 'Event', 'Imp.', 'Prior', 'Consensus', 'Actual'].map(
              (h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={`px-3 py-1.5 font-semibold ${i >= 5 ? 'text-right' : 'text-left'}`}
                >
                  {h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody className="tabular font-mono">
          {SAMPLE_ECO.map((e, i) => (
            <tr key={e.date + e.event} className={`h-6 ${i % 2 ? 'bg-surface-2' : ''}`}>
              <td className="px-3 text-text-2">{e.date.slice(5)}</td>
              <td className="px-3 text-text-2">{e.time}</td>
              <td className="px-3 font-semibold">{e.ccy}</td>
              <td className="px-3 font-sans">{e.event}</td>
              <td className="px-3 text-amber-text" aria-label={`Importance ${e.importance} of 3`}>
                {'●'.repeat(e.importance)}
                <span className="text-line-strong">{'●'.repeat(3 - e.importance)}</span>
              </td>
              <td className="px-3 text-right">{e.prior}</td>
              <td className="px-3 text-right">{e.consensus}</td>
              <td className="px-3 text-right text-text-3">—</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ViewShell>
  );
}

// ── HELP ─────────────────────────────────────────────────────────────────────
const CATEGORY_LABELS: Record<FunctionCategory, string> = {
  company: 'Company',
  price: 'Price & charts',
  markets: 'Markets & monitors',
  macro: 'Macro & rates',
  news: 'News',
  analytics: 'Screening & analytics',
  portfolio: 'Portfolio',
  derivatives: 'Derivatives',
  ai: 'AI & agents',
  utility: 'Utility',
};

export function HelpView({ panel }: { panel: PanelState }) {
  const run = useTerminal((s) => s.run);
  const topic = panel.args.topic ? getFunction(panel.args.topic) : undefined;

  if (topic) {
    return (
      <ViewShell footer={<ViewFooter source="KUBER function catalog" />}>
        <div className="p-4">
          <p className="font-mono text-[1.25rem] font-bold text-amber-text">{topic.mnemonic}</p>
          <h2 className="text-[1rem] font-semibold">{topic.name}</h2>
          <p className="mt-2 max-w-lg text-text-2">{topic.description}</p>
          <dl className="mt-4 grid grid-cols-[140px_1fr] gap-y-1 text-[0.75rem]">
            <dt className="text-text-3">Needs a security</dt>
            <dd>{topic.requiresSecurity ? 'Yes' : 'No'}</dd>
            <dt className="text-text-3">Example</dt>
            <dd className="font-mono">
              {topic.requiresSecurity ? `AAPL US ${topic.mnemonic}` : topic.mnemonic}
            </dd>
            <dt className="text-text-3">Status</dt>
            <dd>
              {AVAILABLE_FUNCTIONS.has(topic.mnemonic)
                ? 'Available now'
                : `Not built yet (planned for ${topic.phase === 'P2' ? 'a later release' : 'v1.0'})`}
            </dd>
          </dl>
        </div>
      </ViewShell>
    );
  }

  const groups = Object.keys(CATEGORY_LABELS) as FunctionCategory[];
  return (
    <ViewShell footer={<ViewFooter source="KUBER function catalog" />}>
      <div className="border-b border-line px-3 py-2 text-[0.75rem] text-text-2">
        Type <kbd className="font-mono font-semibold text-text">TICKER MARKET FUNCTION</kbd> and
        press Enter, e.g. <span className="font-mono text-text">TCS IN GP</span>. Add{' '}
        <span className="font-mono">?</span> after a function for help (
        <span className="font-mono">FA?</span>). Functions marked Planned are not built yet.
      </div>
      <div className="grid gap-x-6 md:grid-cols-2">
        {groups.map((cat) => {
          const fns = FUNCTIONS.filter((f) => f.category === cat);
          if (fns.length === 0) return null;
          return (
            <div key={cat}>
              <SectionLabel>{CATEGORY_LABELS[cat]}</SectionLabel>
              <ul className="px-3 text-[0.75rem]">
                {fns.map((f) => (
                  <li key={f.mnemonic}>
                    <button
                      onClick={() => run(panel.id, `HELP ${f.mnemonic}`)}
                      className="flex w-full items-baseline gap-2 rounded-sm px-1 py-0.5 text-left hover:bg-amber-50"
                    >
                      <span className="w-12 font-mono font-semibold text-blue-600">
                        {f.mnemonic}
                      </span>
                      <span className="flex-1 truncate">{f.name}</span>
                      {!AVAILABLE_FUNCTIONS.has(f.mnemonic) && (
                        <span className="text-[0.625rem] text-text-3">Planned</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </ViewShell>
  );
}

// ── SET ──────────────────────────────────────────────────────────────────────
const DATA_MODES = [
  { key: 'auto', label: 'Auto', hint: 'Use the KUBER API when reachable, else sample data' },
  { key: 'live', label: 'Live API', hint: 'Always use the KUBER API (errors if offline)' },
  { key: 'sample', label: 'Sample', hint: 'Built-in offline sample universe' },
] as const satisfies readonly { key: DataPreference; label: string; hint: string }[];

function DataModeSetting() {
  const preference = useDataMode((s) => s.preference);
  const mode = useDataMode((s) => s.mode);
  const setPreference = useDataMode((s) => s.setPreference);
  return (
    <>
      <SectionLabel>Market data</SectionLabel>
      <div className="flex gap-2 px-3">
        {DATA_MODES.map((m) => (
          <button
            key={m.key}
            aria-pressed={preference === m.key}
            title={m.hint}
            onClick={() => setPreference(m.key)}
            className={`rounded border px-3 py-1.5 text-[0.75rem] font-semibold ${
              preference === m.key
                ? 'border-amber-500 bg-amber-50'
                : 'border-line hover:bg-surface-2'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="mt-2 px-3 text-[0.6875rem] text-text-3">
        Currently using{' '}
        <span className="font-mono font-semibold">
          {mode === null
            ? 'connecting…'
            : mode === 'live'
              ? 'KUBER API (end-of-day)'
              : 'sample data'}
        </span>
        . {DATA_MODES.find((m) => m.key === preference)?.hint}.
      </p>
    </>
  );
}

export function SetView() {
  const theme = useTerminal((s) => s.theme);
  const setTheme = useTerminal((s) => s.setTheme);
  const reset = useTerminal((s) => s.reset);
  const uiScale = useTerminal((s) => s.uiScale);
  const setUiScale = useTerminal((s) => s.setUiScale);
  return (
    <ViewShell footer={<ViewFooter source="Local settings" />}>
      <div className="max-w-md p-4">
        <SectionLabel>Theme</SectionLabel>
        <div className="flex gap-2 px-3">
          {THEMES.map((t) => (
            <button
              key={t}
              aria-pressed={theme === t}
              onClick={() => setTheme(t)}
              className={`rounded border px-3 py-1.5 text-[0.75rem] font-semibold ${
                theme === t ? 'border-amber-500 bg-amber-50' : 'border-line hover:bg-surface-2'
              }`}
            >
              {THEME_LABELS[t]}
            </button>
          ))}
        </div>
        <SectionLabel>Text size</SectionLabel>
        <div className="flex gap-2 px-3">
          {(Object.keys(UI_SCALES) as UiScale[]).map((k) => (
            <button
              key={k}
              aria-pressed={uiScale === k}
              onClick={() => setUiScale(k)}
              className={`rounded border px-3 py-1.5 text-[0.75rem] font-semibold ${
                uiScale === k ? 'border-amber-500 bg-amber-50' : 'border-line hover:bg-surface-2'
              }`}
            >
              {UI_SCALES[k].label}
            </button>
          ))}
        </div>
        <DataModeSetting />
        <SectionLabel>Workspace</SectionLabel>
        <div className="px-3">
          <button
            onClick={reset}
            className="rounded border border-line px-3 py-1.5 text-[0.75rem] font-semibold hover:bg-surface-2"
          >
            Reset panels to default
          </button>
          <p className="mt-2 text-[0.6875rem] text-text-3">
            Layout and panel history are saved in this browser. Accounts sync arrives with sign-in.
          </p>
        </div>
      </div>
    </ViewShell>
  );
}
