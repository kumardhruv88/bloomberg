# 20 — Public site design language

A design spec for KUBER's public site (`app/(site)`), taken from the frontend of the reference app the user supplied. It covers patterns and values only. No brand names, copy, logos or images were taken, and every snippet has been adapted to KUBER's `site-*` tokens.

The reference look in one line: **a calm, light editorial page.** It has a mint "sky" over a pale ground, white glass cards with wide, soft shadows tinted green, a warm variable serif for headings, a neat grotesk for the UI, and one green that means "go". Something always moves slowly, nothing moves fast, and everything stops for reduced motion.

---

## 1. Typography

### 1.1 Faces and loading

| Role | Face | next/font options | CSS var |
|---|---|---|---|
| Display (h1–h3, big numbers, wordmark, step titles) | Fraunces (variable) | `subsets:['latin'], display:'swap', axes:['SOFT','WONK','opsz']` | `--font-fraunces` |
| UI and body | Familjen Grotesk | `subsets:['latin'], display:'swap'` | `--font-familjen` |
| Labels, numbers, codes | JetBrains Mono | `subsets:['latin'], display:'swap'` | `--font-jetbrains` (KUBER) |
| Non-Latin scripts | Noto Sans per script (Devanagari, Tamil, …) | one family per script, `subsets:[<script>]` | appended to **every** stack |

KUBER already loads the first three. The reference appends the script faces to each stack (`--font-display: Fraunces, Georgia, var(--indic), serif`). Browsers fall back **per glyph**, so a mixed-script line renders correctly without extra classes. KUBER shows native country names, so it should do the same (see §7.6).

The script faces also get more leading, set by `lang` attribute rather than by class:

```css
:lang(hi), :lang(mr) { line-height: 1.75; }
:lang(ta), :lang(te), :lang(kn), :lang(ml) { line-height: 1.8; }
```

### 1.2 Scale

The body is 14px/1.55 with antialiasing and `text-rendering: optimizeLegibility`. All headings are **weight 500** with tight tracking.

| Token | Size | Line height | Tracking | Notes |
|---|---|---|---|---|
| h1 hero | `clamp(40px, 6.8vw, 86px)` | 1.04 | -0.032em | `font-variation-settings:'SOFT' 20,'WONK' 1,'opsz' 48` |
| h1 inner page | `clamp(40px, 6.2vw, 80px)` | 1.03 | -0.032em | same FVS |
| h2 section | `clamp(32px, 4.4vw, 54px)` | 1.04 | -0.025em | `text-wrap: balance`; author `<br>`s hidden below 560px |
| h2 sticky/split | `clamp(34px, 3.5vw, 50px)` | 1.04 | -0.025em | |
| h2 close card | `clamp(28px, 3vw, 36px)` | 1.06 | | |
| h3 feature card | `clamp(25px, 2.6vw, 34px)` | 1.08 | | |
| h3 small card | 19px | default | | pushed to the card's bottom with `margin-top:auto` |
| Step title (serif) | `clamp(19px, 1.6vw, 23px)` | 1.2 | -0.02em | |
| Stat number (serif) | 42px | 1 | -0.03em | unit `<small>` is 15px/400/0 tracking |
| Dashboard page title | `clamp(26px, 3vw, 34px)` | | -0.03em | weight 600, grotesk |
| Lede | `clamp(15px, 1.4vw, 17px)` | 1.6 | | `max-width: 58ch`, muted |
| Section sub | `clamp(15px, 1.3vw, 16.5px)` | 1.6 | | `max-width: 54ch`, muted |
| Card/step body | 14–15px | 1.55–1.6 | | `max-width: 46ch` in steps |
| Nav link | 14.5px | | | `opacity:.85` → 1 on hover |
| Logo text | 24px / 500 | | -0.04em | |
| Button | 15px / 500 (sm 14px) | | | |
| Eyebrow pill | 13.5px / 500 | | 0.005em | green-deep text |
| Mono label | 10–11.5px | | 0.08–0.13em | uppercase, faint |
| Giant footer wordmark | `clamp(130px, 27vw, 400px)` | 1 | -0.045em | gradient-clipped text |

**Fraunces optical size.** The reference sets `opsz 48` even at 86px. Holding the optical axis low keeps the face soft and friendly rather than high-contrast "newspaper". KUBER's `.site h1` uses `opsz 144`. **Switch to 48–72** to match the reference's feel.

### 1.3 Accent word, underline stroke, rotating script word

The **accent word** is a plain `<em>` with `font-style: normal; color: var(--site-leaf-deep)`. It is never italic.

The **rotating word** works like this:
- The headline's last word cycles every 2.2s through translations.
- Each word is a keyed `<span>`, so it remounts and replays the animation, and it carries `lang` and `aria-hidden`. A `sr-only` span holds the stable English word.
- Non-Latin words use `font-size: 0.86em`, so the larger script glyphs don't jump the line.

```css
.turn { position: relative; display: inline-block; white-space: nowrap; color: var(--site-leaf-deep); }
.turn-word { position: relative; display: inline-block;
  animation: turn 2.2s var(--ease-out-quint) both; }
.turn-word:not(:lang(en)) { font-size: .86em; }
@keyframes turn {
  0%   { opacity: 0; transform: translateY(.35em); filter: blur(6px); }
  18%, 82% { opacity: 1; transform: none; filter: none; }
  100% { opacity: 0; transform: translateY(-.3em); filter: blur(6px); }
}
```

The **hand-drawn underline** is an SVG path with `pathLength={1}`, drawn with a dash offset after the word lands:

```tsx
<svg className="turn-line" viewBox="0 0 200 12" preserveAspectRatio="none">
  <path d="M3 8 C 48 2, 118 12, 197 4" pathLength={1} />
</svg>
```
```css
.turn-line { position:absolute; inset-inline:0; bottom:-.06em; width:100%; height:.2em; overflow:visible; }
.turn-line path { fill:none; stroke:#4fd672; stroke-width:3.5; stroke-linecap:round;
  vector-effect:non-scaling-stroke; stroke-dasharray:1; stroke-dashoffset:1;
  animation: draw 700ms cubic-bezier(.65,0,.35,1) 380ms forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
```

The **headline arrives word by word**. Each word is an `inline-block` span with `--w: n`, and the spaces sit *between* the spans, never inside them.

```css
.site-motion h1.is-in .w { animation: word 950ms var(--ease-out-quint) both;
  animation-delay: calc(var(--w) * 95ms + 80ms); }
.site-motion h1 .w { opacity:0; transform:translateY(.38em); filter:blur(10px); }
@keyframes word { to { opacity:1; transform:none; filter:blur(0); } }
```

### 1.4 Text colours

| Level | Value | Use |
|---|---|---|
| Ink | `#0e1110` | headings, active step, values |
| Muted | `#5d6662` | ledes, body, card copy |
| Faint | `#939c97` | numbers, captions, labels |
| Ghost | `#a9b0ac` / `#a7aca9` | inactive step titles, marquee items (turn ink or green on hover/active) |
| On dark | `#fff`, then `rgba(255,255,255,.82)`, then `.6` | sage-dark and ink cards |
| On sage | `#2f4a3a`; labels at `rgba(47,74,58,.75)` | sage cards |

---

## 2. Colour and tokens

### 2.1 Palette

KUBER's `site-*` tokens already match the reference's base ground, ink, sage, sky and alert values one for one. These are **missing**:

| Reference role | Value | Proposed KUBER token |
|---|---|---|
| Bright action green (filled buttons, dots, gradients' light end) | `#34c759`, light stop `#4fd672` | `--site-go`, `--site-go-light` |
| Deep green (eyebrow text, accent word, done states) | `#1f9d47` | `--site-leaf-deep` |
| Mint (sky top, pills) | `#cfe9df` | `--site-mint` |
| Cloud (dashboard tray ground) | `#f4f4f4` | `--site-cloud` |
| Sage-dark "room" (live card) | `#2c3f33` → `#3d5546` → `#22322a` | `--site-forest` |
| Soft coral (needs-attention pill) | `#ff8b8b` / `#ffe6e6` | `--site-rose`, `--site-rose-soft` |

**The colour rule.** Each hue owns one meaning, and decoration never borrows it. The reference uses green for "action/desk", blue for "the other party", amber for "slow, needs a look" and red only for "end/emergency". For KUBER, keep green **only** for positive change and the "go" action, coral for negative, and gold for warnings. Use **ink (dark) for the primary CTA** so a button is never read as "up".

### 2.2 Gradients

```css
/* Hero sky: mint top → warm horizon → white floor */
--grad-sky: radial-gradient(70% 40% at 50% 62%, rgba(255,246,222,.95), transparent 70%),
  linear-gradient(180deg, #b9ddd8 0%, #cfe7e1 30%, #e9f2ea 52%, #fbf7ec 64%, #fff 82%);
/* Room variant (inside sticky stages) */
--grad-room: radial-gradient(60% 50% at 70% 30%, rgba(255,248,228,.9), transparent 70%),
  linear-gradient(160deg, #e8efe2 0%, #d5e8dd 45%, #c7e2d4 100%);
/* Sage-dark live card */
--grad-forest: radial-gradient(42% 46% at 50% 52%, rgba(189,213,196,.38), transparent 70%),
  radial-gradient(70% 60% at 85% 10%, rgba(255,255,255,.1), transparent 70%),
  radial-gradient(60% 60% at 10% 100%, rgba(110,139,119,.65), transparent 70%),
  linear-gradient(160deg, #3d5546 0%, #2c3f33 55%, #22322a 100%);
/* Progress / rail fill */
--grad-go: linear-gradient(90deg, #4fd672, #1f9d47);
```

Other painted pieces:
- **Clouds and blobs** use `radial-gradient(closest-side, rgba(255,255,255,.92), rgba(255,255,255,.6) 45%, transparent)`, softened by the gradient itself rather than by `filter: blur`, because a blur on a moving layer repaints every frame. They drift ±4% over 38s with `alternate`.
- **Thin ellipses** sit behind the hero and the closing section: `border: 1px solid rgba(14,40,26,.12); border-radius: 50%`. They "breathe" from scale 1 to 1.03 over 9s.
- **Floor fade**: `linear-gradient(180deg, transparent, #fff 70%)` on the bottom 30%, so each scene melts into the page.
- **Schematic grid** on dark boards: 40px lines at `rgba(255,255,255,.05)`, masked with `radial-gradient(70% 70% at 50% 50%, #000, transparent)`.

### 2.3 Shadows

All shadows are **negative-spread and green-tinted** (`rgba(14,40,26,…)`). They hang low and wide instead of forming a grey halo.

| Name | Value | Use |
|---|---|---|
| btn | `0 6px 18px -10px rgba(14,40,26,.35)`, hover `0 12px 26px -12px …/.45` | buttons |
| float | `0 14px 34px -18px rgba(14,40,26,.35)` | lifted nav (KUBER has it) |
| pill | `0 10px 26px -16px rgba(14,40,26,.45)` | eyebrow, chips |
| card | `0 24px 50px -32px rgba(14,40,26,.4)`, hover `0 30px 60px -30px …/.45` | feature cards |
| panel | `0 40px 70px -40px rgba(14,40,26,.5), 0 2px 6px rgba(14,40,26,.04)` | glass panel in stage |
| stage | `0 50px 90px -60px rgba(14,40,26,.55), inset 0 0 0 1px rgba(255,255,255,.7)` | big tray / sticky stage |
| hairline | `0 1px 2px rgba(14,17,16,.04)` | white card on grey tray |

### 2.4 Radii

| Value | Use |
|---|---|
| 6px | skeleton bars, small focus |
| 10px | buttons, segmented options, pills in tables |
| 12–14px | icon tiles, nav links, segmented track, KV boxes |
| 16px | diagram nodes |
| 18px | nav pill, small feature cards, menu sheet |
| 22px | dashboard cards (white, ink, sage) |
| 24–26px | glass panel, live card |
| 28px | stage cards on a spine |
| 30–34px | sticky stage, bento tray, hero frame (`clamp(20px, 2.6vw, 34px)`) |
| 999px | eyebrow pill, chips, status pills |

---

## 3. Layout

- **Gutter**: `--gutter: clamp(20px, 5vw, 64px)`. **Measure**: `1180px` for content, `1240px` for the nav, `1400px` for dashboards.
- **Hero frame**: inset from the viewport (`margin: 10px clamp(8px, 1.4vw, 20px) 0`) with top-only radius `clamp(20px,2.6vw,34px)`. It reads as a framed "window" rather than full bleed. Top padding is `clamp(48px, 7vw, 92px) + 76px` to clear the fixed nav.
- **Section rhythm**: `padding-top: clamp(84px, 11vw, 140px)`. The section head is centred, `max-width: 760px`, with `margin-bottom: clamp(40px, 5vw, 64px)`.
- **Framed sections** (scene behind cards) reuse the hero frame: the same margins and radius, plus `overflow: hidden; isolation: isolate`.
- **Card grid**: `repeat(4, minmax(0,1fr))`, gap 14px. It drops to 2 columns at 960px and 1 column at 560px. Cards use `min-height: 210px` with the title pushed to the bottom (`margin-top: auto`): icon on top, words at the foot.
- **Dashboard grid**: `minmax(0, 2.15fr) minmax(320px, 1fr)` with a 12px gap. Each column is a flex column with a 12px gap.
- **Bento tray**: a grey `--site-cloud` tray with 12px padding, a 12px gap, radius 32 and the stage shadow, holding:
  - left: one large dark live card;
  - right: a `1fr 1fr` grid of white, ink and sage cards;
  - bottom: a full-width step rail (`grid-column: 1 / -1`).
  - It collapses to one column at 860px.
- **Sticky split**: `minmax(0, .86fr) minmax(0, 1.2fr)`, gap `clamp(32px, 4.5vw, 72px)`.
- **Stage card**: `minmax(0,1fr) minmax(0,.95fr)` with copy on the left and an illustration on the right.

---

## 4. Components

### 4.1 Floating glass nav

The nav is `position: fixed`, transparent at the top, and lifts into a frosted pill after 12px of scroll.

```css
.nav { position: fixed; inset: 0 0 auto; z-index: 40;
  padding: 20px clamp(20px, 4.4vw, 48px) 0; transition: padding 300ms ease; }
.nav.is-lifted { padding-top: 10px; }
.nav-in { position: relative; display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr);
  align-items: center; gap: 20px; max-width: 1240px; margin: 0 auto; padding: 8px 10px 8px 22px;
  border: 1px solid transparent; border-radius: 18px;
  transition: background 300ms ease, border-color 300ms ease, box-shadow 300ms ease; }
.nav.is-lifted .nav-in { @apply glass; }            /* KUBER's glass utility */
```

- **Three-column grid**: logo, links and actions. The `1fr auto 1fr` columns keep the links truly centred.
- **Scroll listener**: `passive: true`, and it sets state only on a boolean change.
- **Hover underline**: a background-size trick with no pseudo-element.

  ```css
  .nav-links a { background: linear-gradient(currentColor,currentColor) 0 100% / 0 1px no-repeat;
    transition: background-size 320ms var(--ease-out-quint), opacity 160ms ease; }
  .nav-links a:hover, .nav-links a[aria-current] { background-size: 100% 1px; }
  ```
- **Active page**: the reference's app bar fills the active link with sage (`border-radius: 12px; background: var(--site-sage)`), and hover uses `--site-cloud`. KUBER can use the same pill, or the underline held at 100%. Set `aria-current="page"` either way.
- **Read-progress line**: a 2px `--grad-go` bar at the pill's foot, `transform: scaleX(var(--progress))`, visible only when lifted. `--progress` is written on a rAF from the scroll position.
- **Mobile (≤900px)**:
  - The links and the secondary action hide, and a 44×44 burger appears: two 1.6px bars that rotate ±45° into an X.
  - The menu is an absolutely positioned white sheet (`radius 18`, `shadow-lg`, `rise 220ms`) with 48px tap rows.
  - Set `aria-expanded` and `aria-controls` on the burger.
- **Anchors**: `html { scroll-behavior: smooth; scroll-padding-top: 96px; }`.

### 4.2 Pill badge (eyebrow with a live dot)

```css
.pill-live { display:inline-flex; align-items:center; gap:9px; padding:6px 15px 6px 11px;
  border:1px solid rgba(255,255,255,.95); border-radius:999px;
  background:linear-gradient(180deg, rgba(255,255,255,.92), rgba(236,248,240,.88));
  box-shadow:0 10px 26px -16px rgba(14,40,26,.45), 0 0 0 1px rgba(31,157,71,.12);
  font-size:13.5px; font-weight:500; color:var(--site-leaf-deep); }
.pill-live > i { width:7px; height:7px; border-radius:50%; background:var(--site-go);
  animation: live 2.4s ease-out infinite; }
@keyframes live { 0% { box-shadow:0 0 0 0 rgba(52,199,89,.5) } 70%,100% { box-shadow:0 0 0 7px rgba(52,199,89,0) } }
```

Use it as the eyebrow above every section h2. KUBER's mono `eyebrow` is the *second* tier, for card labels such as "01 · GDP".

### 4.3 Buttons

The base button:
- `min-height: 46px` (sm 40px, and never below 44px on touch), padding `11px 22px`, radius 10px.
- 15px/500 text, `border: 1px solid rgba(14,17,16,.08)`, the btn shadow, and a `translateY(-1px)` lift on hover over 160ms.

| Variant | Background | Text |
|---|---|---|
| dark (primary) | `linear-gradient(180deg, #2b2f2d, #0b0d0c)` | white |
| green | `linear-gradient(180deg, #4fd672, #34c759)` | white |
| white | `--site-surface` | ink |
| glass (in nav) | `rgba(255,255,255,.8)` with no blur, because the bar already blurs | ink |

Micro-interactions on hover:
- A **one-pass sheen** (`::after`, a 115° white band, `translateX(-120%) → 120%` over 720ms) plays on hover only and never loops.
- A trailing **arrow** nudges `translate: 4px 0` with spring easing.

### 4.4 Cards

- **Light feature card**:
  - `rgba(255,255,255,.84)`, a `1px rgba(255,255,255,.9)` border, radius 18 and the card shadow.
  - On hover it lifts `translate: 0 -4px`. A radial light follows the pointer (`::before`, `radial-gradient(260px circle at var(--gx) var(--gy), rgba(79,214,114,.16), transparent 65%)`).
  - A 2px `--grad-go` line along the foot grows from `scaleX(0)` to `scaleX(1)` over 600ms.
  - The icon tile (36px circle) does a spring `translateY(-3px) rotate(-8deg)`.
- **Dashboard card**: `--site-surface` on `--site-cloud`, radius 22, padding 20, no border. It enters with `cf-in 520ms cubic-bezier(.2,.8,.2,1)`, staggered 70ms per card.
- **Ink card** (`--site-ink`, white text, labels at `.6`) and **sage card** (`--site-sage`, `--site-sage-ink` text) go in the same grid for rhythm: white, ink, sage.
- **Sage-dark live card**: the `--grad-forest` background, white text and a min-height of `clamp(420px, 46vw, 600px)`.
  - A slow light drifts across it: `::after` holds a 30% radial that moves `translate(-18%,-8%) → (18%,10%)` over 14s, alternating.
  - A faint tilted ring (`1.5px rgba(255,255,255,.22)`, `rotate:-8deg`) sits behind the focal object.
- **Glass inner panel** (on a painted scene): `rgba(255,255,255,.93)`, radius 26, panel shadow. It is opaque enough that it needs **no backdrop blur** over moving scenery.

### 4.5 Chips, pills and the segmented control

- **Floating chip**:
  - Pill shape, `rgba(255,255,255,.95)`, `0 18px 36px -22px` shadow and 13px text, with a leading dot (8px go dot plus a `0 0 0 3px rgba(52,199,89,.2)` ring).
  - Chips bob 10px over 6s, alternating, each with its own `animation-delay` (-2s, -4s).
  - On phones they become static and sit in a row under the card.
- **Status pill**:
  - `min-height: 26px`, padding `0 11px`, radius 999 and 12px text.
  - States: grey (`--site-cloud`), busy (`--site-sky`), held (`--site-sage-soft`), done (`--site-leaf-deep`, white). Colour changes transition over 400ms.
- **Table pill**: radius 10, `min-width: 86px`, in sage, coral, sky or grey.
- **Segmented control**: a white track (padding 5px, radius 14px) holding 38px options with radius 10. The active option is ink with white text.

### 4.6 Step list, accordion style (sticky left column)

- **Rows**: each `li` has a 2px rail on its top edge that fills with `scaleX(var(--fill))`, where `--fill: clamp(0, calc(var(--p) - var(--s)), 1)`.
- **Header**: each row has a button with a 38px mono number column and a serif title.
- **Inactive**: grey title (`#a9b0ac`).
- **Active**: ink title and green number.
- **Done**: green number.
- **Open/close**: the body opens with a `grid-template-rows: 0fr → 1fr` transition (650ms, ease-out-quint), and the paragraph fades and rises 8px after a 120ms delay. Steps below glide down rather than jump.

### 4.7 Timeline with progress line (spine)

- **Layout**: the list has `padding-left: 72px`. The spine is a 2px hairline at `left: 21px`, and its child `<i>` holds `--grad-go` with `transform-origin: top`.
- **Glowing head**: a 14px dot with `0 0 0 5px rgba(79,214,114,.22), 0 0 16px 4px rgba(79,214,114,.6)` rides the end of the fill.
- **Driver**: a CSS scroll timeline. Browsers without `animation-timeline` show a static spine.

  ```css
  .spine-list { view-timeline-name: --spine; }
  @supports (animation-timeline: view()) { @media (prefers-reduced-motion: no-preference) {
    .spine i { animation: fill-y linear both; animation-timeline: --spine; animation-range: entry 50% exit 50%; }
  }}
  @keyframes fill-y { from { transform: scaleY(0) } to { transform: scaleY(1) } }
  ```
- **Stage dots**: each stage has a 44px dot on the spine. It turns green with a spring `scale(1.06)` 300ms after its card reveals.

**Horizontal step rail** (in the bento): five columns, a rail running between the first and last dot centres (`left/right: calc(pad + 10%)`) and 28px dots. The current dot pulses with the `live` ring, and done dots fill green.

### 4.8 Marquee

```css
.marquee { overflow:hidden; mask-image:linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); }
.marquee-track { display:flex; width:max-content; animation: marquee 48s linear infinite; }
.marquee:hover .marquee-track { animation-play-state: paused; }
```

- **Seamless loop**: render the list twice (the second copy `aria-hidden`) and translate by -50%.
- **Reduced motion**: stop the animation, wrap and centre the first list, and hide the duplicate.
- **Phones**: a horizontal scroll strip with a masked edge fade and the scrollbar hidden.

### 4.9 Stage card on a spine

Stage cards are 28-radius cards in rotating fills: white with a hairline border, sage, ink, coral-soft, then forest gradient. Each has:
- a mono label (`11.5px, .08em, uppercase, opacity .6`);
- a serif h3;
- copy at `opacity .82`;
- a code/source pill (`rgba(14,40,26,.06)` on light, `rgba(255,255,255,.12)` on dark);
- an illustration on the right.

### 4.10 Diagram nodes

- **Board**: the dark forest board carries the schematic grid. Nodes are absolutely placed in a container that uses `container-type: inline-size`, and all node sizes are in **`cqi`**, so the diagram scales as one image.
- **Idle node**: `rgba(255,255,255,.12)`, a `.3` border, `backdrop-filter: blur(10px)`, radius 16.
- **Lit node**: white `.94`, ink text, `0 0 0 4px rgba(255,255,255,.12)` focus ring, and `scale(1.04)` with spring easing over 500ms.
- **Wires**: SVG strokes at `rgba(255,255,255,.18)`. A hot wire brightens to `.5` and shows a 6px glow stroke at `.25` opacity, and its packet dot fades in with `drop-shadow` in the edge's colour.

### 4.11 Loading and skeletons

- **Skeletons in the final shape**: build the skeleton from the page's real grid with the same card sizes, so the layout never jumps. Mark it `aria-hidden` and add one `role="status"` sr-only line.

  ```css
  .sk { display:block; background:var(--site-tint);
    background-image:linear-gradient(90deg, transparent 0%, rgba(255,255,255,.62) 46%, transparent 92%);
    background-size:220% 100%; background-repeat:no-repeat; animation: sk 1.35s ease-in-out infinite; }
  @keyframes sk { from { background-position:120% 0 } to { background-position:-120% 0 } }
  ```
- **Inline pending value**: a bar `0.72em` tall with `width: var(--sk, 60%)` shimmers until the value arrives. The value then enters with `translateY(6px)` and `blur(4px)`, settling to sharp over 650ms ease-out-expo.
- **Spinner**: a 900ms linear rotation of a ring with one coloured arc.
- **Full-screen intro** (optional):
  - It is a curtain, not a gate: the page renders underneath, and the curtain lifts on a timer that cannot hang (2.1s hold, then a 0.85s open).
  - It plays once per session (`sessionStorage`) and never mounts under reduced motion.
  - **Exit**: a registered `@property --hole: <length>` animates a radial mask from 0 to 75vmax, so the page appears through a growing circle.

---

## 5. Motion

### 5.1 Curves and durations

| Name | Curve | Use |
|---|---|---|
| ease-out-expo | `cubic-bezier(.16,1,.3,1)` | reveals, value arrivals, wipes (KUBER has it) |
| ease-out-quint | `cubic-bezier(.22,1,.36,1)` | word-in, accordions, underline, dots (KUBER has it) |
| ease-spring | `cubic-bezier(.34,1.56,.64,1)` | pop-ins, icon nudge, arrow, lit node (KUBER has it) |
| ease-settle | `cubic-bezier(.2,.8,.2,1)` | tilt return, card enter |
| ease-in-out | `cubic-bezier(.65,0,.35,1)` | line draws, curtain open |

| Duration | Use |
|---|---|
| 140–200ms | hovers (colour, lift, opacity) |
| 300–500ms | nav lift, state colours, rotate return |
| 600–700ms | reveal opacity, underline draw, card foot line |
| 900–1200ms | reveal transform, heading wipe, stage scene build |
| 5–16s | ambient bobs and orbits; 38–48s for clouds and marquee |

**Stagger**: 80ms per `--i` for reveals, 95ms per word, 120–150ms per card or scene piece, and 70ms per dashboard card.

**Opacity finishes before transform.** For example, 700ms opacity against 950ms transform makes text readable before it stops moving.

### 5.2 Scroll reveal (IntersectionObserver)

```ts
// useReveal(): add once in the (site) layout
useEffect(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const root = document.documentElement; root.classList.add('site-motion')
  const show = (el: Element) => { el.classList.add('is-in'); io.unobserve(el) }
  const io = new IntersectionObserver(es => { for (const e of es)
      if (e.isIntersecting || e.boundingClientRect.top < 0) show(e.target) },   // also "already scrolled past"
    { rootMargin: '0px 0px -12% 0px', threshold: 0.15 })
  const watch = () => document.querySelectorAll('[data-reveal]:not(.is-in)').forEach(el => io.observe(el))
  watch(); const mo = new MutationObserver(watch); mo.observe(document.body, { childList: true, subtree: true })
  return () => { io.disconnect(); mo.disconnect(); root.classList.remove('site-motion') }
}, [])
```

The hiding styles live **only** under `.site-motion`, so readers without JS (and crawlers) get the finished page. A rAF scroll "sweep" reveals anything above `top < 0` that the observer missed when the page was flung or opened at an anchor.

**Heading wipe**: the h2 text sits in a `display:block` span with `clip-path: inset(0 -6% 100% -6%); transform: translateY(.45em)`, which opens to `inset(-12% -6% -12% -6%)` over 1000ms ease-out-expo.

**Card stand-up**: cards start at `perspective(900px) translateY(70px) rotateX(18deg) scale(.96)` from `transform-origin: 50% 100%`. Their inner parts then fade in on later delays: the icon at +420ms, the title at +520ms and the copy at +620ms.

### 5.3 Sticky scrollytelling

- **Structure**: a tall track (`height: 330vh` for three steps) holds a `position: sticky; top: 0; height: 100vh` grid with the steps on the left and the stage on the right.
- **Choosing the active step**: a rAF-throttled scroll handler computes

  ```ts
  const r = track.getBoundingClientRect(); const total = r.height - innerHeight
  const p = Math.min(.9999, Math.max(0, -r.top / total)) * STEPS.length   // 0..N
  list.style.setProperty('--p', p.toFixed(4))   // rails fill from CSS, no React render per frame
  setStep(s => s === Math.floor(p) ? s : Math.floor(p))                     // React only on step change
  ```
- **Clicking a step** scrolls to `top + total * ((i + .08) / N)` with `behavior: 'smooth'`.
- **Swapping the right-hand visual**:
  - All scenes are stacked `absolute; inset: 0`. The active one is `visibility: visible`. Inactive scenes use `transition: visibility 0s linear 450ms`, so they fade before they are hidden.
  - Every piece in a scene is marked `.a`, with `--k` as its order.
  - Pieces **arrive in turn** (`delay: k*150ms + 180ms`, 900ms ease-out-expo) and **leave all at once** (300ms, no delay), so the outgoing scene never overlaps the incoming one.
- **Stage extras**:
  - A pill caption (keyed, so it re-animates).
  - Dots in which the active one widens from 6px to 22px.
  - A warm radial glow that moves (`translate` and `scale` over 1200ms) to where each scene's weight is.
- **Below 900px**, the track is `display: none`. Each step becomes a stacked card with its own small stage, and the build is triggered by that card's `.is-in` reveal. **Never pin on phones.**
- **Short laptops** (`min-width: 901px` and `max-height: 760px`) shrink the title and panel padding.

### 5.4 Scroll-linked (no JS)

The reference layers scroll-driven animations inside `@supports (animation-timeline: view())` and `prefers-reduced-motion: no-preference`. Each one uses the individual `translate`, `scale` and `rotate` properties, so none fights the reveal's `transform`.

| Effect | Keyframes | Range |
|---|---|---|
| Hero copy recedes | `to { opacity: 0; scale: .92 }` | `exit 0% exit 100%` |
| Panel tilts up | `rotate: x 24deg → 0` (parent `perspective: 1600px`) | `entry 0% cover 42%` |
| Headings parallax | `translate: 0 40px → 0 -40px` | `cover` |
| Framed section widens | `from { scale: .93 }` | `entry 0% entry 55%` |
| Depth layers | `translate: 0 calc(var(--z)*56px) → calc(var(--z)*-56px)` | `cover` |
| Closing card rises | `from { scale: .86; translate: 0 70px }` | `entry 0% cover 45%` |

Values that change every scroll frame have **no CSS transition**: a transition restarted each frame stutters. The pointer is eased in JS instead (`p += (target - p) * 0.1` per rAF, stopping once it has settled).

### 5.5 Pointer micro-interactions

- **Tilt**: on `[data-tilt]`, with the parent at `perspective: 1100px`.

  ```ts
  el.style.rotate = `${-dy} ${dx} 0 ${Math.min(1, Math.hypot(dx, dy)) * 6}deg`
  ```
  `--gx` and `--gy` hold the pointer's position on the card, which drives the hover light. Return is `rotate 500ms cubic-bezier(.2,.8,.2,1)`.
- **Hero parallax**: `--mx` and `--my` run from -1 to 1. Each layer translates by its own depth (clouds 28px, glass -14px, greenery -36px).
- **Fine pointers only**: pointer effects run only for `(pointer: fine)`. A card that tilts under a scrolling thumb just wobbles.

### 5.6 The orb

The orb is a **Canvas 2D** component, not WebGL, SVG or CSS. Per frame it draws:
1. A 96-point membrane path whose radius "breathes": `R*(1 + .011 sin(3a+2φ) + .007 sin(5a−3φ))`, scaled up by `energy`.
2. A soft outer halo (radial).
3. A near-white body (radial, highlight offset up-left).
4. Inside a clip, three "fold" planes that orbit the centre, each a linear-gradient colour wash. A thin crease ellipse appears only when a plane is nearly edge-on.
5. A rim stroked with a **conic gradient** whose glint rotates.
6. A specular highlight.

Energy and hue are **eased** every frame (`x += (target - x) * .05–.12`), so state changes feel physical. Time is accumulated rather than read from the clock, so a change of pace never jumps the shape. One cycle takes about 15s.

Performance rules:
- `dpr` is capped at 2.
- A `ResizeObserver` keeps the backing store in sync with the element.
- An **IntersectionObserver** stops the rAF loop when the canvas is off-screen, and `visibilitychange` stops it in background tabs.
- Under reduced motion the clock doesn't advance, so the orb is drawn still.

**KUBER use**: a "pulse" orb next to the live data badge, with hue easing between green and coral according to the day's breadth. Keep it to one per viewport.

### 5.7 Reduced motion

- Remove the **reveal**: never add `.site-motion`.
- Stop the **loops**: set `animation: none` on every ambient selector.
- Hide whatever **only** exists to move: comets, motes, waves, progress lines.
- **Draw final states**, such as `stroke-dashoffset: 0` on underlines.
- Keep a global backstop: KUBER already shortens every animation and transition under `.site`.
- Let **JS hooks** return early, and don't mount the intro at all.

### 5.8 Performance discipline

- Animate only `transform`, `opacity`, `clip-path` and the individual transforms.
- Give loops pause states: an IntersectionObserver toggles `.is-paused` on sections out of view (with `rootMargin: 120px`), and `.is-paused *` sets `animation-play-state: paused`. Scroll-timeline animations stay exempt, or they would come back out of step.
- Use `will-change: transform` only on infinite loops.
- Write each custom property on the **one element** that reads it.
- Never stack two blurs. The nav blurs, so buttons inside it use plain semi-opaque white.

---

## 6. Why it feels smooth: checklist

1. Opacity and transform get different durations, so text is legible before it stops.
2. Ease-out-expo/quint everywhere. Linear is used only for marquee, orbit and scroll timelines.
3. Reveals trigger **12% inside the fold**, so things have settled by the time the eye arrives.
4. The reveal has a fallback that shows anything above the viewport, so there are no "missing sections" after a fast scroll.
5. Without JS there is no hidden state: the motion class gates every hiding rule.
6. Headlines arrive word by word, with blur to sharp, at a 95ms stagger.
7. One accent word, coloured green, with a hand-drawn SVG underline that draws after it lands.
8. Shadows are wide, negative-spread and green-tinted, never grey halos.
9. White glass with 1px *white* borders gives a light edge on light grounds.
10. Scenery is painted with gradients, not images, and softened by the gradients rather than blur filters.
11. Something always moves slowly (bobs 5–6s, clouds 38s, breathing ellipses 9s), with staggered negative delays so nothing syncs.
12. Loops pause off-screen, and the canvas stops when it is not visible.
13. Accordions animate `grid-template-rows`, so neighbours glide rather than jump.
14. Scrollytelling: pieces enter in turn and leave all at once.
15. Progress is always visible: the read line on the nav, step rails, the spine and step dots.
16. Hover feedback is small and physical: a 1px lift, a one-pass sheen, an arrow nudge, a spring on the icon, and a light that follows the pointer.
17. The tilt is capped at 6°, applies to fine pointers only, and uses the `rotate` property so it composes with reveals.
18. Scroll values have no transitions, and the pointer is eased in JS.
19. Touch targets are at least 44px, and phones get un-pinned stacked layouts and scroll strips instead of wrapping.
20. Skeletons take the final shape, and values arrive blur to sharp in place.
21. Headings use `text-wrap: balance`, and authored `<br>`s are dropped on phones.
22. One green means "go", and decoration never borrows a semantic colour.
23. Fraunces at low optical size (48) with SOFT and WONK gives warmth without a "newspaper" contrast.
24. Smooth anchors with `scroll-padding-top` clear the fixed nav.
25. Reduced motion yields a complete, static page, with final states drawn.

---

## 7. Mapping to KUBER

### 7.1 Homepage hero

- **Frame**: the inset `bg-sky-wash` frame with a breathing ellipse and slow clouds.
- **Eyebrow**: `pill-live` reading "Live · {n} economies updated {time}". Its dot pulses only while data is fresh.
- **h1**: word by word, and the last word rotates through **native country names** (`भारत`, `日本`, `Deutschland`, `Brasil`, `مصر`) with the green hand-drawn underline. This needs Noto Sans JP, Devanagari and Arabic appended to the stack (§1.1).
- **CTAs**: dark "Explore countries" plus a white "Open terminal".
- **Below the CTAs**: a tilted glass **country snapshot card** (`data-tilt`) showing GDP, inflation, policy rate and currency, each value entering blur to sharp. Floating chips around it read "Updated 2m ago", "Source: IMF / World Bank" and "190+ countries".
- **Under the hero**: an index, FX and commodity **marquee** that pauses on hover, with edge fades and tabular mono numbers in green or coral.

### 7.2 Country profile

- **Header**: the flag, a serif name and the native name in its script. A segmented control switches between Overview, Economy, Markets, Trade and News.
- **Bento tray**:
  - a **forest live card**: today's main index or currency with a sparkline and a pulse orb;
  - on the right: a white card (GDP and growth), an ink card (inflation versus target) and a sage card (policy rate);
  - a bottom **step rail** for the business cycle (Recovery, Expansion, Peak, Slowdown, Contraction), with the current phase pulsing.
- **"The economy in four steps"**, a sticky scrollytelling section with Growth, Prices, Rates and Trade on the left. The right-hand stage swaps the chart scene, and each scene builds its pieces in turn (axis, line, annotation chip). Stack it on phones.
- **Indicator grid**: four-column light feature cards (icon tile, metric, 1-line meaning), with the hover light and the foot line.

### 7.3 Markets

- **Layout**: the dashboard pattern on `--site-cloud`, a `2.15fr / 1fr` grid of 22px white cards with a staggered `cf-in`, and a segmented range (1D 1W 1M 1Y).
- **Movers**: table pills in sage for up and coral for down.
- **Region heatmap**: diagram-node styling on a forest board.

### 7.4 News

- **Cards**: news cards are light feature cards with the hover light and the source as a mono eyebrow.
- **Links**: links use the slide-in underline.
- **Loading**: the list loads with skeletons in the final shape.
- **Country filter**: a horizontal chip strip with edge masks.

### 7.5 Rankings

- **List**: the **spine timeline**, with rank numbers in 44px stage dots that fill green as each row reveals and a serif country name.
- **Top-3 rows**: top-three rows become stage cards in white, sage and ink.
- **Controls**: a segmented control switches the metric.

### 7.6 Missing tokens and utilities (paste into `globals.css` after the site block)

```css
:root {
  --site-go: #34c759;
  --site-go-light: #4fd672;
  --site-leaf-deep: #1f9d47;
  --site-mint: #cfe9df;
  --site-cloud: #f4f4f4;
  --site-forest: #2c3f33;
  --site-rose: #ff8b8b;
  --site-rose-soft: #ffe6e6;
  --site-gutter: clamp(20px, 5vw, 64px);
  --site-measure: 1180px;
}
@theme inline {
  --color-site-go: var(--site-go);
  --color-site-go-light: var(--site-go-light);
  --color-site-leaf-deep: var(--site-leaf-deep);
  --color-site-mint: var(--site-mint);
  --color-site-cloud: var(--site-cloud);
  --color-site-forest: var(--site-forest);
  --color-site-rose: var(--site-rose);
  --color-site-rose-soft: var(--site-rose-soft);
  --font-display: var(--font-fraunces), Georgia, serif;
  --font-mono-site: var(--font-jetbrains), ui-monospace, monospace;
  --shadow-btn: 0 6px 18px -10px rgba(14, 40, 26, 0.35);
  --shadow-pill: 0 10px 26px -16px rgba(14, 40, 26, 0.45);
  --shadow-card: 0 24px 50px -32px rgba(14, 40, 26, 0.4);
  --shadow-card-hover: 0 30px 60px -30px rgba(14, 40, 26, 0.45);
  --shadow-panel: 0 40px 70px -40px rgba(14, 40, 26, 0.5), 0 2px 6px rgba(14, 40, 26, 0.04);
  --shadow-stage: 0 50px 90px -60px rgba(14, 40, 26, 0.55), inset 0 0 0 1px rgba(255, 255, 255, 0.7);
  --radius-tile: 22px;
  --radius-tray: 32px;
  --ease-settle: cubic-bezier(0.2, 0.8, 0.2, 1);
  --ease-in-out-soft: cubic-bezier(0.65, 0, 0.35, 1);
}

html:has(.site) { scroll-behavior: smooth; scroll-padding-top: 96px; }
.site h1 { font-variation-settings: 'SOFT' 20, 'WONK' 1, 'opsz' 48; letter-spacing: -0.032em; line-height: 1.04; }
.site h2 { text-wrap: balance; }

@utility bg-forest {
  color: #fff;
  background:
    radial-gradient(42% 46% at 50% 52%, rgba(189, 213, 196, 0.38), transparent 70%),
    radial-gradient(70% 60% at 85% 10%, rgba(255, 255, 255, 0.1), transparent 70%),
    radial-gradient(60% 60% at 10% 100%, rgba(110, 139, 119, 0.65), transparent 70%),
    linear-gradient(160deg, #3d5546 0%, #2c3f33 55%, #22322a 100%);
}
@utility bg-go-line { background: linear-gradient(90deg, #4fd672, #1f9d47); }
@utility mask-fade-x { mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent); }
@utility bg-schematic {
  background-image: linear-gradient(rgba(255,255,255,.05) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,.05) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(70% 70% at 50% 50%, #000, transparent);
}
@utility link-slide {
  background: linear-gradient(currentColor, currentColor) 0 100% / 0 1px no-repeat;
  transition: background-size 320ms var(--ease-out-quint);
  &:hover, &[aria-current] { background-size: 100% 1px; }
}
@utility pill-live {
  display: inline-flex; align-items: center; gap: 9px; padding: 6px 15px 6px 11px;
  border: 1px solid rgba(255, 255, 255, 0.95); border-radius: 999px;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(236, 248, 240, 0.88));
  box-shadow: var(--shadow-pill), 0 0 0 1px rgba(31, 157, 71, 0.12);
  font-size: 13.5px; font-weight: 500; color: var(--site-leaf-deep);
}
@utility dot-live {
  width: 7px; height: 7px; border-radius: 50%; background: var(--site-go);
  animation: live-ping 2.4s ease-out infinite;
}
@utility btn-sheen {
  position: relative; overflow: hidden;
  &::after { content: ''; position: absolute; inset: 0; pointer-events: none; transform: translateX(-120%);
    background: linear-gradient(115deg, transparent 38%, rgba(255, 255, 255, 0.3) 50%, transparent 62%); }
  &:hover::after { animation: sheen 720ms ease-out; }
}
@utility skeleton {
  background: var(--site-tint);
  background-image: linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.62) 46%, transparent 92%);
  background-size: 220% 100%; background-repeat: no-repeat;
  animation: shimmer 1.35s ease-in-out infinite;
}
@utility animate-bob { animation: bob 6s ease-in-out infinite alternate; }
@utility animate-pop { animation: pop-in 640ms var(--ease-spring) both; }
@utility animate-value { animation: value-in 650ms var(--ease-out-expo) both; }

@keyframes live-ping { 0% { box-shadow: 0 0 0 0 rgba(52,199,89,.5) } 70%, 100% { box-shadow: 0 0 0 7px rgba(52,199,89,0) } }
@keyframes sheen { to { transform: translateX(120%); } }
@keyframes shimmer { from { background-position: 120% 0 } to { background-position: -120% 0 } }
@keyframes bob { from { transform: translateY(0) } to { transform: translateY(-10px) } }
@keyframes pop-in { from { opacity: 0; scale: .5 } to { opacity: 1; scale: 1 } }
@keyframes value-in { from { opacity: 0; transform: translateY(6px); filter: blur(4px); } }
@keyframes draw { to { stroke-dashoffset: 0; } }

/* Scroll reveal: hidden only once JS adds .site-motion (see §5.2 useReveal) */
.site-motion [data-reveal] { opacity: 0; transform: translateY(26px); }
.site-motion [data-reveal].is-in { opacity: 1; transform: none;
  transition: opacity 700ms var(--ease-out-expo), transform 950ms var(--ease-out-expo);
  transition-delay: calc(var(--i, 0) * 80ms); }
.site-motion [data-reveal] > .wipe { display: block; clip-path: inset(0 -6% 100% -6%); transform: translateY(.45em); }
.site-motion .is-in > .wipe { clip-path: inset(-12% -6% -12% -6%); transform: none;
  transition: clip-path 1s var(--ease-out-expo), transform 1s var(--ease-out-expo); }
.is-paused, .is-paused * , .is-paused *::before, .is-paused *::after { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) {
  html:has(.site) { scroll-behavior: auto; }
  .site [data-reveal], .site .wipe { opacity: 1 !important; transform: none !important; clip-path: none !important; }
}
```

**Also missing as code** (not CSS):
- a `useReveal()` hook (§5.2);
- a `useSiteFx()` hook that writes `--progress` on the nav and pauses off-screen sections;
- a `useTilt()` hook for fine pointers;
- the `is-lifted` threshold should be 12px (the chrome currently uses 40);
- Noto script families appended to the display and UI stacks, so native country names render everywhere.
