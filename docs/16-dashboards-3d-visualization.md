# 16 — Dashboards, Charts & 3D Visualisation

> Rule: **3D must explain something 2D can't** (a third dimension of real data: time × tenor × yield, strike × expiry × IV, geography, network). Every 3D scene has a 2D fallback, respects `prefers-reduced-motion`, lazy-loads, and never blocks data panels.

## 1. Library map
| Need | Library |
|---|---|
| Price/time-series | TradingView Lightweight Charts |
| Dashboard charts (treemap, heatmap, bar, sankey, gauge, calendar heatmap, parallel coords) | Apache ECharts |
| Bespoke 2D (yield curve, term structures, small multiples) | visx / D3 |
| 3D scenes | three.js + @react-three/fiber + drei + postprocessing (subtle bloom only in dark themes) |
| 3D surfaces (quick) | echarts-gl `surface` (fallback/alt to custom R3F) |
| Geo 2D | deck.gl + MapLibre (free tiles) |
| Network 2D | Sigma.js / Cytoscape.js (fallback for G4) |

## 2. 3D scenes (catalogue)

| ID | Scene | Data | Interaction | Where used | Phase |
|---|---|---|---|---|---|
| **G1** | **Market Globe**: earth with country markers; bar height = index % change (green/red), pulsing ring = market open; arcs = top FX pairs | Index quotes, exchange sessions, FX | Drag-rotate, hover tooltip, click → opens `WEI` filtered to region | Home hero, `/markets/globe`, launchpad tile | P1 |
| **G2** | **Yield Curve Surface**: x = tenor (1M–30Y), z = date (last 2y), y = yield; colour = level | Treasury par yields (FRED/Treasury), India G-Sec | Orbit, slice plane to show the curve on a date, play animation through time | `YC 3D`, `/markets/macro` | P1 |
| **G3** | **Volatility Surface**: strike/moneyness × expiry × IV | Option chains (computed IV) | Orbit, hover point shows contract | `SKEW` | P2 |
| **G4** | **Ownership & Corporate-Hierarchy Network**: nodes = entities (size = assets/mkt cap, colour = type: bank/fund/insurer/corporate), edges = parent/child, 13F holdings | GLEIF L2, 13F, FDIC/NIC structures | Force-directed 3D (`r3f-forcegraph` / `3d-force-graph`), focus node, expand neighbours | Company Intelligence, `HDS` | P1 |
| **G5** | **Market City**: sector "districts", each stock a building (height = mkt cap, colour = day %change, glow = volume) | Snapshot + sectors | Fly-through, hover, click → load security | `IMAP 3D`, home showcase | P2 |
| **G6** | **Correlation Sphere**: securities on a sphere via MDS on correlation distance; clusters visible | Returns matrix | Rotate, lasso select → compare | `CORR 3D` | P2 |
| **G7** | **Portfolio Risk Landscape**: terrain where x/y = two factor shocks, height = portfolio P&L | Risk engine scenarios | Orbit, drag shock sliders | `RISK` | P2 |
| **G8** | **Hero ambient**: abstract ticker-tape bands/particles in brand colours (non-data, decorative) | — | Parallax on mouse | Marketing hero background | P1 |

### Performance budget (3D)
- Lazy `import()` per scene. Three.js is loaded only when a scene enters the viewport.
- Instanced meshes for thousands of points/buildings (one draw call). Target ≥ 50 fps on integrated GPUs; `frameloop="demand"` when idle.
- DPR clamp `[1, 1.75]`. Auto-degrade (drei `PerformanceMonitor`) → lower segments → 2D fallback.
- GPU memory: dispose on unmount. Bundle budget: 3D chunk ≤ 180KB gz excluding textures. Globe texture ≤ 400KB (KTX2/WebP).

## 3. Dashboard catalogue

| Dashboard | Tiles |
|---|---|
| **Market Overview** (`HOME`) | KPI strip (SPX, NDX, NIFTY, SENSEX, DXY, US10Y, Brent, Gold, BTC) · multi-index chart (normalised) · sector heatmap (treemap) · gainers/losers/most-active tables · breadth gauge (adv/dec) · FX matrix · ECO today · top news with sentiment dots · G1 globe mini |
| **India Market** | NIFTY 50 heatmap · sector indices bars · FII/DII flows (if available) · 52-week highs/lows · MF NAV leaders (AMFI) · INR crosses |
| **Macro** | Yield curve (2D, overlays) + G2 · inflation small multiples by country · policy-rate step chart · unemployment · recession-probability proxy (curve slope) · choropleth GDP growth |
| **Company** (`DES`) | Price + volume · KPI tiles (mkt cap, P/E, margin, growth, yield) · revenue/earnings bars (10y) · margin lines · segment donut · holders bar · news + sentiment timeline · peer scatter (P/E vs growth) |
| **Financial Institution** | Balance-sheet composition stacked area · capital ratio vs peers (box plot) · NPL / NIM trend · deposit growth · branch map (deck.gl) · hierarchy network G4 · health scorecard (M12) |
| **Portfolio** (`PORT`) | Equity curve vs benchmark · allocation sunburst (sector/country/asset) · contribution waterfall · drawdown chart · risk KPIs (vol, beta, Sharpe, VaR) · correlation heatmap · factor exposure bars |
| **Crypto** | Live price grid · 24h treemap · dominance area · order-book depth chart (live WS) |
| **News & Sentiment** | Headline stream · sentiment by sector heatmap · most-mentioned tickers bar · topic clusters |
| **Data Status** (`STAT`) | Provider health table · quota gauges · ingest run timeline · freshness per dataset |

## 4. Chart conventions (summary; full method in `dataviz` skill)
- Up/down colours from tokens only. Categorical series follow the token order.
- Mono tabular numbers in axes and tooltips. Direct labels where possible.
- Time axis respects market sessions (no weekend gaps for daily equities).
- Every chart footer: source · as-of · delay.
- Export PNG/SVG/CSV from the chart frame menu.
