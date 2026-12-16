'use client';

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { INDICATOR_CATEGORIES, INDICATORS } from '@/lib/indicators';
import {
  asOfDate,
  compact,
  fractionPct,
  inr,
  inrCompact,
  money,
  monthYear,
  num,
  pct,
  pp,
  price,
  quarterLabel,
  signedPct,
  signedPercent,
  usd,
  usdCompact,
} from '../format';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Change,
  ChangePill,
  Chip,
  Container,
  Delta,
  EmptyState,
  ErrorState,
  Eyebrow,
  FilterChip,
  Flag,
  InfoTip,
  PageHeader,
  PillLive,
  RangeSlider,
  SectionHead,
  Segmented,
  Select,
  Skeleton,
  SkeletonRows,
  SkeletonText,
  SourceNote,
  Sparkline,
  Stat,
  TabPanel,
  Tabs,
  Tooltip,
  Unavailable,
  cx,
  range,
} from '../ui';

/**
 * The kit page (/kit, noindex): every shared component in its states, for visual review.
 * Data here is sample data, labelled as such.
 */

const SECTIONS = [
  ['type', 'Typography'],
  ['colour', 'Colour'],
  ['buttons', 'Buttons'],
  ['pills', 'Pills and badges'],
  ['cards', 'Cards'],
  ['numbers', 'Numbers'],
  ['controls', 'Controls'],
  ['states', 'States'],
  ['sources', 'Sources and flags'],
  ['format', 'Formatters'],
  ['catalog', 'Indicator catalog'],
] as const;

function Block({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-28 pt-[clamp(56px,7vw,96px)]">
      <div className="mb-8 flex flex-col gap-2 border-b border-site-hairline pb-5 md:flex-row md:items-end md:justify-between">
        <h2 id={`${id}-h`} className="text-[clamp(28px,3vw,38px)] leading-[1.05] text-site-ink">
          {title}
        </h2>
        {note && (
          <p className="max-w-[52ch] text-[14px] leading-relaxed text-site-ink-muted md:text-right">
            {note}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-[12.5px] font-medium text-site-ink-faint">{children}</p>;
}

// Sample inflation readings for the histogram (percent values, not real data).
const SAMPLE = [
  1.2, 1.9, 2.1, 2.4, 2.6, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8, 3.9, 4.1, 4.2, 4.4, 4.6,
  4.9, 5.1, 5.3, 5.6, 5.8, 6.1, 6.4, 6.9, 7.2, 7.8, 8.4, 9.1, 9.9, 11.2, 12.8, 14.5, 17.9, 0.4,
  -0.6, 0.8, 2.2, 2.5, 2.7, 3.0, 3.0, 3.7, 4.0, 4.3, 4.8, 5.4, 6.6, 7.5, 10.4, 13.1, 19.6,
];
const SPARK_UP = [3.1, 3.4, 3.2, 3.8, 4.1, 4.0, 4.6, 4.9, 5.3, 5.2, 5.8];
const SPARK_DOWN = [6.8, 6.1, 6.4, 5.7, 5.2, 4.9, 5.0, 4.4, 4.1, 3.9, 3.6];

export function KitView() {
  const [seg, setSeg] = useState<'1d' | '1m' | 'ytd' | '1y' | '5y'>('1y');
  const [view, setView] = useState<'table' | 'map' | 'cards'>('table');
  const [tab, setTab] = useState<'overview' | 'economy' | 'markets' | 'trade' | 'news'>('overview');
  const [regions, setRegions] = useState<Set<string>>(new Set(['South Asia']));
  const [active, setActive] = useState<string[]>(['Inflation < 4%', 'Debt < 60%']);
  const [infl, setInfl] = useState<range.Range>([0, 4]);
  const [growth, setGrowth] = useState<range.Range>([-2, 10]);
  const [committed, setCommitted] = useState<range.Range>([0, 4]);
  const [busy, setBusy] = useState(false);
  const [sort, setSort] = useState('gdp_growth');

  const bounds = { min: -2, max: 20, step: 0.5 };
  const bins = useMemo(() => range.histogram(SAMPLE, 22, bounds), []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleRegion = (r: string) =>
    setRegions((s) => {
      const n = new Set(s);
      if (n.has(r)) n.delete(r);
      else n.add(r);
      return n;
    });

  return (
    <>
      <PageHeader
        eyebrow="Internal · not indexed"
        live={false}
        title="The KUBER site kit"
        lede="Every shared component in its states. Pages build only from these. Rules in docs/20-site-design-language.md; plan in docs/21-product-spec.md."
      >
        <nav
          aria-label="Kit sections"
          className="mt-8 flex max-w-[860px] flex-wrap justify-center gap-2"
        >
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="inline-flex min-h-[36px] items-center rounded-full bg-white/80 px-3.5 text-[13.5px] text-site-ink-muted ring-1 ring-white transition-colors hover:text-site-ink"
            >
              {label}
            </a>
          ))}
        </nav>
      </PageHeader>

      <Container size="content" className="pb-10">
        {/* ── typography ── */}
        <Block
          id="type"
          title="Typography"
          note="Fraunces at optical size 48 for display, Familjen Grotesk for UI, JetBrains Mono for small labels only."
        >
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="space-y-6">
              <div>
                <Label>h1 · inner page · clamp(40–80px) / 1.03</Label>
                <p className="font-serif text-[clamp(40px,6.2vw,80px)] leading-[1.03] tracking-[-0.032em] text-site-ink [font-variation-settings:'SOFT'_20,'WONK'_1,'opsz'_48]">
                  Where the money moves
                </p>
              </div>
              <div>
                <Label>h2 · section · clamp(32–54px) / 1.04</Label>
                <p className="font-serif text-[clamp(32px,4.4vw,54px)] leading-[1.04] tracking-[-0.025em] text-site-ink">
                  House prices against pay
                </p>
              </div>
              <div>
                <Label>h3 · card · clamp(25–34px) / 1.08</Label>
                <p className="font-serif text-[clamp(25px,2.6vw,34px)] leading-[1.08] text-site-ink">
                  Rates and the cost of a loan
                </p>
              </div>
            </div>
            <div className="space-y-6">
              <div>
                <Label>Lede · 15–17px / 1.6 · max 58ch</Label>
                <p className="max-w-[58ch] text-[clamp(15px,1.4vw,17px)] leading-[1.6] text-site-ink-muted">
                  Growth, inflation, house prices and interest rates for 217 economies, with the
                  source beside every number.
                </p>
              </div>
              <div>
                <Label>Body · 14.5px / 1.6</Label>
                <p className="text-[14.5px] leading-[1.6] text-site-ink">
                  Real house prices strip out inflation, so a 6% nominal rise with 5% inflation is
                  only about 1% in real terms.
                </p>
              </div>
              <div>
                <Label>Stat number · serif 42px, tabular</Label>
                <p className="tabular font-serif text-[42px] leading-none tracking-[-0.03em] text-site-ink">
                  4.9
                  <small className="ml-1 font-ui text-[15px] tracking-normal opacity-70">%</small>
                </p>
              </div>
              <div>
                <Label>Mono eyebrow · second tier only</Label>
                <Eyebrow>GDP · 2024</Eyebrow>
              </div>
            </div>
          </div>
        </Block>

        {/* ── colour ── */}
        <Block
          id="colour"
          title="Colour"
          note="Each hue owns one meaning. Green: positive change and the go action. Coral: negative. Gold: warnings. Ink: the primary button."
        >
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {(
              [
                ['ink', 'var(--site-ink)', 'Text, primary'],
                ['ink-muted', 'var(--site-ink-muted)', 'Body, ledes'],
                ['ink-faint', 'var(--site-ink-faint)', 'Captions'],
                ['bg', 'var(--site-bg)', 'Page ground'],
                ['cloud', 'var(--site-cloud)', 'Tray'],
                ['hairline', 'var(--site-hairline)', 'Rules'],
                ['sage', 'var(--site-sage)', 'Sage card'],
                ['leaf', 'var(--site-leaf)', 'Up / good'],
                ['go', 'var(--site-go)', 'Go action'],
                ['leaf-deep', 'var(--site-leaf-deep)', 'Accent text'],
                ['coral', 'var(--site-coral)', 'Down / bad'],
                ['gold', 'var(--site-gold)', 'Warning'],
                ['tide', 'var(--site-tide)', 'Focus, info'],
                ['forest', 'var(--site-forest)', 'Live card'],
              ] as const
            ).map(([name, c, use]) => (
              <li
                key={name}
                className="overflow-hidden rounded-[14px] bg-site-surface ring-1 ring-site-hairline"
              >
                <span className="block h-14" style={{ background: c }} />
                <span className="block px-3 py-2">
                  <span className="block font-mono text-[11px] text-site-ink">{name}</span>
                  <span className="block text-[12px] text-site-ink-faint">{use}</span>
                </span>
              </li>
            ))}
          </ul>
        </Block>

        {/* ── buttons ── */}
        <Block
          id="buttons"
          title="Buttons"
          note="Ink is primary. Leaf is reserved for the one affirmative action in a flow. Hover: 1px lift and a single sheen."
        >
          <div className="space-y-6">
            {(['ink', 'leaf', 'white', 'ghost'] as const).map((v) => (
              <div key={v} className="flex flex-wrap items-center gap-3">
                <span className="w-14 text-[12.5px] text-site-ink-faint">{v}</span>
                <Button variant={v} size="sm">
                  Small
                </Button>
                <Button variant={v}>Medium</Button>
                <Button variant={v} size="lg" arrow>
                  Large with arrow
                </Button>
                <Button variant={v} disabled>
                  Disabled
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-14 text-[12.5px] text-site-ink-faint">states</span>
              <Button
                loading={busy}
                onClick={() => {
                  setBusy(true);
                  setTimeout(() => setBusy(false), 1600);
                }}
              >
                {busy ? 'Running screen' : 'Run screen'}
              </Button>
              <ButtonLink href="/countries" variant="white" arrow>
                Link button
              </ButtonLink>
            </div>
          </div>
        </Block>

        {/* ── pills ── */}
        <Block
          id="pills"
          title="Pills and badges"
          note="The live pill is the section eyebrow; its dot pulses only over live data."
        >
          <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-sky-wash p-8">
            <PillLive>Live · 43 markets updated 2 min ago</PillLive>
            <PillLive live={false}>Annual data · World Bank</PillLive>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {(['neutral', 'good', 'bad', 'warn', 'info', 'sage', 'ink', 'go'] as const).map((t) => (
              <Badge key={t} tone={t} dot={t === 'warn'}>
                {t === 'warn' ? 'Limited data' : t}
              </Badge>
            ))}
          </div>
        </Block>

        {/* ── cards ── */}
        <Block
          id="cards"
          title="Cards"
          note="Light and surface for content; glass over painted scenes; forest, ink and sage give a bento grid rhythm. Hover the first row (tilt for mouse users only)."
        >
          <Label>Light, interactive (lift, pointer light, foot line, tilt)</Label>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {['Housing', 'Rates & loans', 'Trade', 'Markets'].map((t, i) => (
              <div key={t} data-reveal style={{ '--i': i } as CSSProperties}>
                <Card
                  href="/kit#cards"
                  interactive
                  tilt
                  className="flex h-full min-h-[200px] flex-col"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-site-sage-soft text-site-sage-ink">
                    <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden>
                      <path
                        d="M2 12l4-4 3 3 5-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span className="mt-auto pt-8 font-serif text-[21px] leading-tight text-site-ink">
                    {t}
                  </span>
                  <span className="mt-1 text-[14px] text-site-ink-muted">
                    One line on what the page answers.
                  </span>
                </Card>
              </div>
            ))}
          </div>
          <Label>
            <span className="mt-8 block">
              Bento: forest live card, then surface, ink and sage on a cloud tray
            </span>
          </Label>
          <div className="grid grid-cols-1 gap-3 rounded-tray bg-site-cloud p-3 shadow-stage md:grid-cols-[1.15fr_1fr]">
            <Card variant="forest" padding="lg" className="flex min-h-[300px] flex-col">
              <p className="text-[13px] text-white/60">India · Nifty proxy (INDA)</p>
              <p className="tabular mt-auto font-serif text-[56px] leading-none tracking-[-0.03em]">
                $52.18
              </p>
              <p className="mt-2 text-[14px] text-white/80">+0.84% today · sample data</p>
              <Sparkline values={SPARK_UP} fluid height={56} color="#4fd672" className="mt-5" />
            </Card>
            <div className="grid grid-cols-2 gap-3">
              <Card variant="surface">
                <p className="text-[13px] text-site-ink-faint">Surface</p>
                <p className="mt-10 font-serif text-[22px] text-site-ink">GDP growth</p>
              </Card>
              <Card variant="ink">
                <p className="text-[13px] text-white/60">Ink</p>
                <p className="mt-10 font-serif text-[22px]">Inflation</p>
              </Card>
              <Card variant="sage">
                <p className="text-[13px] opacity-75">Sage</p>
                <p className="mt-10 font-serif text-[22px]">Policy rate</p>
              </Card>
              <Card variant="tinted">
                <p className="text-[13px] text-site-ink-faint">Tinted</p>
                <p className="mt-10 font-serif text-[22px] text-site-ink">Currency</p>
              </Card>
            </div>
          </div>
          <Label>
            <span className="mt-8 block">Glass, over a painted scene</span>
          </Label>
          <div className="relative overflow-hidden rounded-[28px] bg-sky-wash p-[clamp(20px,4vw,48px)]">
            <Card variant="glass" padding="lg" className="mx-auto max-w-[420px]" tilt>
              <p className="text-[13px] text-site-ink-faint">Country snapshot · sample</p>
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[12.5px] text-site-ink-muted">GDP growth</p>
                  <p className="tabular font-serif text-[30px] text-site-ink">6.5%</p>
                </div>
                <div>
                  <p className="text-[12.5px] text-site-ink-muted">Inflation</p>
                  <p className="tabular font-serif text-[30px] text-site-ink">4.9%</p>
                </div>
              </div>
            </Card>
          </div>
        </Block>

        {/* ── numbers ── */}
        <Block
          id="numbers"
          title="Numbers"
          note="Delta colours by whether the move is good news: inflation up is coral. Fractions, percents and points are formatted differently on purpose."
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="GDP growth"
              hint="Real, year on year"
              value="6.5"
              unit="%"
              delta={<Delta value={0.4} kind="points" suffix="vs 2023" />}
              spark={{ values: SPARK_UP, label: 'GDP growth 2014–2024, rising' }}
              source="World Bank · 2024"
            />
            <Stat
              tone="ink"
              label="Inflation"
              value="4.9"
              unit="%"
              delta={<Delta value={-0.8} kind="points" better="lower" suffix="vs 2023" onDark />}
              spark={{ values: SPARK_DOWN, better: 'lower', color: '#4fd672' }}
              source="World Bank · 2024"
            />
            <Stat
              tone="sage"
              label="Policy rate"
              value="6.50"
              unit="%"
              delta={
                <Delta
                  value={-0.25}
                  kind="points"
                  decimals={2}
                  better="neutral"
                  suffix="since Oct"
                />
              }
              source="Central bank · Dec 2026"
            />
            <Stat label="10-year yield" value="" loading source="FRED · loading" />
          </div>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            <div className="space-y-3 text-[15px]">
              <Label>Delta</Label>
              <p className="flex justify-between">
                Market move (fraction) <Delta value={0.0123} />
              </p>
              <p className="flex justify-between">
                Market move down <Delta value={-0.0041} />
              </p>
              <p className="flex justify-between">
                Inflation up (bad) <Delta value={1.2} kind="points" better="lower" />
              </p>
              <p className="flex justify-between">
                Flat <Delta value={0} />
              </p>
              <p className="flex justify-between">
                Rounds to zero (flat) <Delta value={-0.00004} />
              </p>
              <p className="flex justify-between">
                No data <Delta value={null} />
              </p>
            </div>
            <div className="space-y-3 text-[15px]">
              <Label>Change and ChangePill (fractions)</Label>
              <p className="flex items-center justify-between">
                S&amp;P 500 ETF <Change fraction={0.0062} />
              </p>
              <p className="flex items-center justify-between">
                Brazil ETF <ChangePill fraction={-0.0214} />
              </p>
              <p className="flex items-center justify-between">
                Japan ETF <ChangePill fraction={0.0108} />
              </p>
              <p className="flex items-center justify-between">
                Unchanged <ChangePill fraction={0} />
              </p>
            </div>
            <div className="space-y-3">
              <Label>Sparkline</Label>
              <div className="flex items-center gap-6">
                <Sparkline values={SPARK_UP} dot label="Rising series" />
                <Sparkline values={SPARK_DOWN} dot label="Falling series" />
                <Sparkline
                  values={SPARK_DOWN}
                  better="lower"
                  dot
                  label="Falling inflation (good)"
                />
              </div>
              <Sparkline values={[...SPARK_UP, ...SPARK_DOWN]} fluid height={40} fill={false} />
            </div>
          </div>
        </Block>

        {/* ── controls ── */}
        <Block
          id="controls"
          title="Controls"
          note="Keyboard: arrows move within Segmented and Tabs; sliders take arrows, Page Up/Down, Home and End."
        >
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
            <div className="space-y-7">
              <div>
                <Label>Segmented · range</Label>
                <Segmented
                  label="Time range"
                  value={seg}
                  onChange={setSeg}
                  options={[
                    { key: '1d', label: '1D' },
                    { key: '1m', label: '1M' },
                    { key: 'ytd', label: 'YTD' },
                    { key: '1y', label: '1Y' },
                    { key: '5y', label: '5Y' },
                  ]}
                />
              </div>
              <div>
                <Label>Segmented · small, with a disabled option</Label>
                <Segmented
                  size="sm"
                  label="View"
                  value={view}
                  onChange={setView}
                  options={[
                    { key: 'table', label: 'Table' },
                    { key: 'map', label: 'Map' },
                    { key: 'cards', label: 'Cards', disabled: true, title: 'Not built yet' },
                  ]}
                />
              </div>
              <div>
                <Label>Tabs</Label>
                <Tabs
                  idBase="kit-tabs"
                  label="Country sections"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { key: 'overview', label: 'Overview' },
                    { key: 'economy', label: 'Economy' },
                    { key: 'markets', label: 'Markets' },
                    { key: 'trade', label: 'Trade' },
                    { key: 'news', label: 'News' },
                  ]}
                />
                <TabPanel
                  idBase="kit-tabs"
                  tab={tab}
                  key={tab}
                  className="pt-4 text-[14.5px] text-site-ink-muted"
                >
                  The {tab} panel. Panels fade up when they change.
                </TabPanel>
              </div>
              <div>
                <Label>Filter chips · toggles with counts</Label>
                <div className="mask-fade-x -mx-2 flex gap-2 overflow-x-auto px-2 py-1 [scrollbar-width:none]">
                  {[
                    ['South Asia', 8],
                    ['East Asia & Pacific', 37],
                    ['Europe & Central Asia', 58],
                    ['Latin America', 42],
                    ['Sub-Saharan Africa', 48],
                  ].map(([r, n]) => (
                    <FilterChip
                      key={r}
                      selected={regions.has(r as string)}
                      count={n as number}
                      onClick={() => toggleRegion(r as string)}
                    >
                      {r}
                    </FilterChip>
                  ))}
                </div>
              </div>
              <div>
                <Label>Active filters · removable</Label>
                <div className="flex flex-wrap gap-2">
                  {active.map((a) => (
                    <FilterChip
                      key={a}
                      selected
                      onRemove={() => setActive((s) => s.filter((x) => x !== a))}
                    >
                      {a}
                    </FilterChip>
                  ))}
                  {active.length === 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setActive(['Inflation < 4%', 'Debt < 60%'])}
                    >
                      Reset sample filters
                    </Button>
                  )}
                </div>
              </div>
              <div>
                <Label>Chip · static</Label>
                <div className="flex flex-wrap gap-2">
                  <Chip
                    icon={
                      <i
                        aria-hidden
                        className="h-2 w-2 rounded-full bg-site-go shadow-[0_0_0_3px_rgba(52,199,89,0.2)]"
                      />
                    }
                  >
                    Updated 2 min ago
                  </Chip>
                  <Chip>Source: IMF / World Bank</Chip>
                </div>
              </div>
            </div>
            <div className="space-y-8">
              <Card variant="surface" className="ring-1 ring-site-hairline">
                <RangeSlider
                  label="Inflation"
                  {...bounds}
                  value={infl}
                  onChange={setInfl}
                  onCommit={setCommitted}
                  bins={bins}
                  format={(v) => pct(v, 1)}
                />
                <p className="mt-2 text-[12.5px] text-site-ink-faint">
                  Committed on release: {pct(committed[0])} – {pct(committed[1])} ·{' '}
                  {SAMPLE.filter((v) => v >= committed[0] && v <= committed[1]).length} of{' '}
                  {SAMPLE.length} sample countries
                </p>
              </Card>
              <Card variant="surface" className="ring-1 ring-site-hairline">
                <RangeSlider
                  label="GDP growth"
                  min={-10}
                  max={15}
                  step={0.1}
                  minGap={0.5}
                  value={growth}
                  onChange={setGrowth}
                  format={(v) => signedPercent(v, 1)}
                />
              </Card>
              <Card variant="surface" className="ring-1 ring-site-hairline">
                <RangeSlider
                  label="Disabled"
                  min={0}
                  max={100}
                  value={[20, 80]}
                  onChange={() => {}}
                  disabled
                />
              </Card>
              <div className="flex flex-wrap items-end gap-6">
                <Select
                  label="Sort by"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  options={INDICATOR_CATEGORIES.map((c) => ({
                    group: c,
                    options: INDICATORS.filter((i) => i.category === c).map((i) => ({
                      value: i.key,
                      label: i.label,
                    })),
                  }))}
                  className="w-[260px]"
                />
                <div className="flex items-center gap-2 pb-3 text-[14px] text-site-ink">
                  Rule of law
                  <InfoTip label="Rule of law">
                    Confidence in contracts, property rights, police and courts, from −2.5 to +2.5.
                  </InfoTip>
                </div>
                <div className="pb-1.5">
                  <Tooltip content="Opens the full country profile" side="bottom">
                    <Button variant="white" size="sm">
                      Hover or focus me
                    </Button>
                  </Tooltip>
                </div>
              </div>
            </div>
          </div>
        </Block>

        {/* ── states ── */}
        <Block
          id="states"
          title="States"
          note="Skeletons take the final shape. Empty says what to try next. Errors say what failed and offer a retry."
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Card variant="surface" className="ring-1 ring-site-hairline">
              <Label>Skeleton, in a card's shape</Label>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-6 h-10 w-32" />
              <SkeletonText lines={3} className="mt-5" />
            </Card>
            <Card variant="surface" className="ring-1 ring-site-hairline">
              <Label>Skeleton rows</Label>
              <SkeletonRows rows={4} />
            </Card>
            <Card variant="surface" className="ring-1 ring-site-hairline">
              <Label>Unavailable, inline</Label>
              <Unavailable what="The 10-year yield" onRetry={() => {}} />
            </Card>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <EmptyState
              title="No country matches every filter"
              action={
                <Button variant="white" size="sm">
                  Clear the last filter
                </Button>
              }
            >
              Debt under 20% with growth over 7% leaves nothing. Loosen one range to see the nearest
              matches.
            </EmptyState>
            <ErrorState
              error={new Error('GET /v1/countries failed: network error')}
              onRetry={() => {}}
            />
          </div>
        </Block>

        {/* ── sources ── */}
        <Block
          id="sources"
          title="Sources and flags"
          note="Every data block ends with its source and date. Flags fall back to the ISO code if the image fails."
        >
          <Card variant="surface" className="ring-1 ring-site-hairline">
            <p className="text-[15px] text-site-ink">A data block’s content goes here.</p>
            <SourceNote
              source="World Bank, World Development Indicators"
              href="https://data.worldbank.org"
              asOf="2024"
            />
            <SourceNote source="Twelve Data" asOf="2026-12-15" note="Prices end of day" advice />
          </Card>
          <div className="mt-6 flex flex-wrap items-center gap-5">
            {[
              ['in', 'India'],
              ['jp', 'Japan'],
              ['br', 'Brazil'],
              ['de', 'Germany'],
              ['ng', 'Nigeria'],
            ].map(([c, n]) => (
              <span key={c} className="inline-flex items-center gap-2 text-[14px] text-site-ink">
                <Flag iso2={c} name={n!} size={24} />
                {n}
              </span>
            ))}
            <span className="inline-flex items-center gap-2 text-[14px] text-site-ink">
              <Flag iso2="in" name="India" size={40} rounded="full" /> Round
            </span>
            <span className="inline-flex items-center gap-2 text-[14px] text-site-ink">
              <Flag iso2={null} name="Kosovo" size={24} /> No code (fallback)
            </span>
            <span className="inline-flex items-center gap-2 text-[14px] text-site-ink">
              <Flag iso2="xx" name="Unknown" size={24} /> Image fails (fallback)
            </span>
          </div>
        </Block>

        {/* ── formatters ── */}
        <Block
          id="format"
          title="Formatters"
          note="features/site/format.ts. Market moves arrive as fractions; indicators as percent values. The names say which."
        >
          <div className="overflow-x-auto rounded-tile bg-site-surface ring-1 ring-site-hairline">
            <table className="w-full min-w-[560px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-site-hairline text-[12.5px] text-site-ink-faint">
                  <th className="px-5 py-3 font-medium">Call</th>
                  <th className="px-5 py-3 font-medium">Output</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {(
                  [
                    ['signedPct(0.0123)', signedPct(0.0123)],
                    ['signedPct(-0.004)', signedPct(-0.004)],
                    ['fractionPct(0.0123)', fractionPct(0.0123)],
                    ['pct(3.42)', pct(3.42)],
                    ['signedPercent(3.42)', signedPercent(3.42)],
                    ['pp(-0.35)', pp(-0.35)],
                    ['num(1234.5)', num(1234.5)],
                    ['price(0.000123)', price(0.000123)],
                    ['compact(1_234_000)', compact(1_234_000)],
                    ['usd(-12.5)', usd(-12.5)],
                    ['usdCompact(3.94e12)', usdCompact(3.94e12)],
                    ['inr(108288)', inr(108288)],
                    ['inrCompact(13_500_000)', inrCompact(13_500_000)],
                    ["money(1234.5, 'EUR')", money(1234.5, 'EUR')],
                    ["asOfDate('2026-12-15')", asOfDate('2026-12-15')],
                    ["monthYear('2026-12')", monthYear('2026-12')],
                    ["quarterLabel('2024-08-01')", quarterLabel('2024-08-01')],
                    ['pct(null)', pct(null)],
                  ] as const
                ).map(([call, out]) => (
                  <tr key={call} className="border-b border-site-hairline/70 last:border-0">
                    <td className="px-5 py-2.5 font-mono text-[12.5px] text-site-ink-muted">
                      {call}
                    </td>
                    <td className="px-5 py-2.5 text-site-ink">{out}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Block>

        {/* ── catalog ── */}
        <Block
          id="catalog"
          title="Indicator catalog"
          note={`lib/indicators.ts · ${INDICATORS.length} indicators, mirrored from the Python catalog. Sample values formatted by unit.`}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {INDICATOR_CATEGORIES.map((cat) => (
              <Card key={cat} variant="surface" className="ring-1 ring-site-hairline">
                <SectionHead title={cat} align="left" className="!mb-3 [&_h2]:!text-[22px]" />
                <ul className="divide-y divide-site-hairline/70">
                  {INDICATORS.filter((i) => i.category === cat).map((i) => (
                    <li key={i.key} className="flex items-baseline justify-between gap-4 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] text-site-ink">{i.label}</span>
                        <span className="block font-mono text-[11px] text-site-ink-faint">
                          {i.key} · {i.short} · {i.better}
                        </span>
                      </span>
                      <span className={cx('tabular shrink-0 text-[14px] text-site-ink')}>
                        {i.format(sampleFor(i.unit))}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </Block>
      </Container>
    </>
  );
}

function sampleFor(unit: string): number {
  switch (unit) {
    case 'usd':
      return 3.94e12;
    case 'pct':
      return 4.87;
    case 'count':
      return 1_438_000_000;
    case 'years':
      return 72.3;
    case 'score':
      return -0.18;
    case 'months':
      return 7.25;
    case 'ratio':
      return 1.05;
    default:
      return 32.8;
  }
}
