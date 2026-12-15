# 11 — Design System: "Ledger"

> KUBER's design system is **Ledger**: an editorial, information-dense, **light-first** terminal aesthetic.
> **References:** the professional-terminal marketing pages in `docs/00` §4 (black nav, white editorial sections, amber accent bands, black chip buttons, blue primary CTA, dotted "ticker-tape" rules) plus classic terminal density. **Original identity:** no third-party logos, names, fonts or imagery.

## 1. Principles
1. **Density with calm.** Show a lot, but with a strict grid, a mono numeric column and quiet chrome.
2. **Light paper, black frame, amber signal.** The app is not a dark hacker screen. Content sits on warm paper and white, framed by black bars, with amber marking what matters.
3. **Blue means action, amber means attention.** Never swap them.
4. **Every number is legible and traceable.** Tabular figures, right-aligned, with source on hover.
5. **Keyboard first, mouse friendly.** Every interactive element has a shortcut or command.
6. **Motion has meaning.** Tick flashes, panel transitions under 150ms; 3D only where it explains something (doc 16).

## 2. Colour tokens

### 2.1 Brand
| Token | Hex | Use |
|---|---|---|
| `--ink-900` | `#0A0A0B` | Nav bars, panel headers, chip buttons, footer |
| `--ink-800` | `#16171C` | Feature cards on light pages, tooltips |
| `--slate-700` | `#23252F` | Hero bands (dark sections), code blocks |
| `--slate-600` | `#2E313D` | Hero band layer 2 |
| `--amber-500` | `#F5901E` | **Primary accent**: rules, icons, active mnemonic, citation chips |
| `--amber-400` | `#F7A93B` | Hover / gradient mid |
| `--amber-200` | `#FAD48A` | Gradient end (topic band), highlight backgrounds |
| `--amber-50`  | `#FFF4E0` | Selected row, focused-panel tint |
| `--blue-600`  | `#0B5FFF` | **Primary action buttons**, links, active nav underline |
| `--blue-700`  | `#0849C7` | Button hover |
| `--blue-50`   | `#EAF1FF` | Info backgrounds |

### 2.2 Neutrals (light, default)
| Token | Hex | Use |
|---|---|---|
| `--paper` | `#F7F6F2` | App canvas (warm off-white) |
| `--surface` | `#FFFFFF` | Panels, cards |
| `--surface-2` | `#FBFAF7` | Zebra rows, input background |
| `--line` | `#E3E1DA` | Borders, grid lines |
| `--line-strong` | `#C9C6BC` | Panel dividers |
| `--text` | `#111216` | Primary text |
| `--text-2` | `#4C505C` | Labels |
| `--text-3` | `#868A96` | Meta, timestamps |

### 2.3 Data semantics
| Token | Light | Classic Amber (dark) | Use |
|---|---|---|---|
| `--up` | `#0A7F45` | `#2BD576` | Positive change |
| `--down` | `#C8231B` | `#FF4D4D` | Negative change |
| `--flat` | `#4C505C` | `#BFBFBF` | Unchanged |
| `--flash-up` | `#D9F5E6` | `#0F3D24` | Tick flash bg (300ms) |
| `--flash-down` | `#FDE2DF` | `#4A1414` | Tick flash bg |
| `--warn` | `#B25E00` | `#FFB020` | Delayed data badge |
| Categorical (charts) | `#F5901E #0B5FFF #0A7F45 #7A3FF2 #D6336C #0E9AA7 #5C6370 #B8860B` | Series |
| Sequential (heatmap) | red `#C8231B` → paper `#F7F6F2` → green `#0A7F45` | Diverging %-change |

All text/background pairs meet WCAG AA (≥ 4.5:1). Amber on white is only for **icons, rules and large text**. For small amber text on light, use `--amber-text #A85A00`.

### 2.4 Themes
| Theme | Canvas | Panels | Header bars | Notes |
|---|---|---|---|---|
| **Ledger Light** (default) | paper | white | ink-900 with amber mnemonic | Editorial terminal |
| **Classic Amber** | `#000000` | `#0B0B0C` | `#1A1A1A` | Amber `#FFA028` data on black, the nostalgic terminal |
| **Midnight** | slate-700 | ink-800 | ink-900 | Soft dark for evenings |

## 3. Typography
| Role | Font | Size / line-height / weight | Notes |
|---|---|---|---|
| Display (marketing) | **Space Grotesk** | 64/68/700, tracking −2% | Hero headlines |
| H1 / H2 / H3 | Inter | 40/48/700 · 28/36/700 · 20/28/600 | |
| Body | Inter | 16/26/400 (marketing), 13/18/400 (app) | |
| UI label | Inter | 11/14/600, uppercase, +4% tracking | Column headers, section labels ("ARTICLE", "REPORT") |
| **Data** | **JetBrains Mono** (tabular) | 12/16/500 (dense), 13/18 (comfortable) | All numbers, tickers, mnemonics |
| Command line | JetBrains Mono | 14/20/600 | |

`font-variant-numeric: tabular-nums` is on everywhere numbers appear. Formats: international `1,234,567.89` or Indian `12,34,567.89` / `₹12.3 Cr` (user setting).

## 4. Space, grid, radius, elevation
- Base unit **4px**. App spacing: 4/8/12/16. Marketing: 8/16/24/32/48/80/120.
- Marketing grid: 12 col, 1280 max, 24 gutter. Feature cards in a **4-up** row (as in the reference).
- App: panels on a **CSS grid**, 1px `--line-strong` dividers, **no gaps** (dense).
- Radius: buttons/chips **4px**, cards 6px, panels 0 (square, terminal feel).
- Elevation: none in panels; marketing cards use a 1px border, popovers `0 8px 24px rgba(10,10,11,.12)`.

## 5. Signature motifs
1. **Ticker-tape rule:** a solid amber segment followed by an amber dotted line (`background: linear-gradient(...)` + `radial-gradient` dots). Used as a top border on feature cards, section dividers and the panel focus indicator.
2. **Layered bands:** hero backgrounds made of horizontal slate rectangles at different heights (a "skyline of data").
3. **Amber gradient band:** `linear-gradient(180deg, #E9850F 0%, #F5A433 45%, #FAD48A 100%)` behind topic chips on light pages.
4. **Black chip buttons:** `ink-900` bg, white 16/600 text, 4px radius, 16×24 padding, for topics and filters.
5. **Amber line icons**, 1.5px stroke, 32–48px, for feature cards.

## 6. Components (packages/ui)

### Marketing
`UtilityBar` · `NavBar` (wordmark, links with 3px blue active underline, blue CTA) · `Hero` (headline, sub, CTA, product visual / 3D scene slot) · `SubNav` (sticky, white, underline active) · `FeatureCard` (ticker-tape top rule, amber icon, title, body) · `TopicChips` · `InsightCard` (image, uppercase blue type label, title, excerpt) · `FilterSidebar` (collapsible checkbox groups) · `StatStrip` (big numbers) · `LogoCloud` (data sources) · `CTASection` · `Footer`

### Terminal app
| Component | Spec |
|---|---|
| `AppBar` | 36px, ink-900. Left: KUBER mark + workspace name. Centre: global search (`Ctrl+K`). Right: market clock(s) (NY · LDN · MUM), data-status dot, Ask KUBER button, avatar |
| `TickerTape` | 24px marquee under AppBar. Indices/FX/crypto, mono 12px, up/down colours, pauses on hover |
| `Panel` | Header 28px ink-900: colour-link dot · command input (mono, amber caret, yellow-tinted when focused `#FFF6CC`) · mnemonic badge amber · actions (pop-out, export, AI-summarise, close). Body white. Footer 20px: source · as-of · delay badge |
| `CommandInput` | Parses as you type; tokens coloured: security (ink bold), class (amber), function (blue). Dropdown: grouped results (Securities / Functions / Entities / Macro) with mnemonic + description |
| `DataGrid` | 24px rows dense / 32 comfortable, sticky header, zebra `surface-2`, right-aligned mono numbers, sparkline cells, heat cells, column chooser, keyboard nav |
| `QuoteCell` | Value + change; flashes bg on tick |
| `KPI tile` | Label (11 uppercase), value (mono 20/600), delta chip, mini sparkline |
| `Chart frame` | Toolbar (range pills 1D 5D 1M 6M YTD 1Y 5Y MAX, interval, indicators, compare, type), crosshair legend in mono |
| `MenuList` | Numbered items `1) Income Statement`, typing a number opens it |
| `CitationChip` | Amber outline pill `[1] SEC 10-K` with hover card |
| `AskPanel` | Right drawer 420px or full panel; message bubbles without avatars; tool trace accordion; inline charts |
| `Toast/Alert` | Ink bg, amber left bar |
| `Badge` | `DELAYED 15M` (warn), `LIVE` (green dot pulse), `EOD` (neutral) |
| `EmptyState` | Mono text + suggested commands |

## 7. Dashboard patterns
- **Launchpad:** 12-column snapping grid of tiles (watchlist, mini-chart, news ticker, ECO list, heatmap, KPI tiles, 3D widget).
- **Market overview (`HOME`)**: KPI strip → index chart + heatmap → movers tables → news → calendar.
- **Company page (`DES`)**: header (name, ticker, price, mini chart) → KPI tiles → tabs mapping to functions.
- **Chart rules:** follow the `dataviz` method. One y-axis, direct labels over legends, grid lines `--line`, no chart junk, tooltips in mono.

## 8. Iconography & illustration
Line icons (Lucide plus custom: candlestick, yield-curve, filing, globe-node, bank-column). Illustrations are **abstract data geometry** (bands, dots, curves) or 3D renders from our own scenes. No stock photos of people.

## 9. Accessibility
Focus ring 2px `--blue-600` with a 2px offset. Colour is never the only signal (▲▼ arrows with up/down). Reduced motion disables tick flashes and 3D auto-rotation. Tables use proper `<th scope>`. Live regions announce alerts.

## 10. Token file (to implement)
`packages/ui/tokens.css` defines CSS variables per theme (`[data-theme="ledger"|"amber"|"midnight"]`). Tailwind v4 `@theme` maps tokens to utilities (`bg-paper`, `text-up`, `border-line`).
