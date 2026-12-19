# Design tokens: "Renaissance Ledger"

> **Revamp v2 (2026-12-20):** `revamp-v2.md` overrides this file wherever they conflict (type families, mark sizes, accent use). Contrast values below still hold.

> Owner: Dylan. Written by the lead, 2026-12-19, from the founder's pick (D-14): the Aureon-style reference video (painted Renaissance cut-outs on a quiet paper page, large light serif, choreographed scroll), amplified for Oriel. Source of truth for colours, type, spacing, radii, shadows and motion timing. Code mirrors this file in `apps/web/src/styles/tokens.css` (Tailwind v4 `@theme`); no one-off hex or px values outside that file.

## 1. Principles

1. **The painting carries the luxury; the interface stays quiet.** Paper, ink and hairlines. Gold appears as light, never as a fill flood.
2. **Edge to edge.** No boxed page container and no dead side gutters. Backgrounds, art and section bands run full bleed. Text sits on a fluid 12-column grid with side padding `--pad-x`.
3. **Numbers and status outrank decoration** (D-14). Every status is word plus icon plus colour, never colour alone.
4. **One source of light.** Painted art is lit from the upper left; UI shadows fall to the lower right to match.

## 2. Colour

| Token | Hex | Use | Contrast note [V, computed 2026-12-19] |
| --- | --- | --- | --- |
| `--paper` | `#F2F0EB` | Page background | |
| `--paper-2` | `#E9E5DC` | Raised bands, card wells | |
| `--vellum` | `#FBFAF7` | Cards on paper | |
| `--ink` | `#151412` | Primary text, dark buttons | 16.2:1 on paper |
| `--ink-2` | `#4A4740` | Body text | 8.1:1 on paper |
| `--muted` | `#6B665C` | Captions, labels | 5.0:1 on paper |
| `--hairline` | `#D9D3C7` | Rules, card borders | decorative |
| `--basalt` | `#12100E` | Footer, dark sections, app dark surfaces | |
| `--basalt-2` | `#1C1915` | Cards on basalt | |
| `--bone` | `#F3EEE3` | Text on basalt | 16.4:1 on basalt |
| `--gilt-50` | `#F6EBC8` | Specular highlight | |
| `--gilt-200` | `#E3C77E` | Gold on basalt (text allowed) | 11.5:1 on basalt |
| `--gilt-400` | `#C09A45` | Gold accents, focus ring on basalt | 7.2:1 on basalt; 2.3:1 on paper, never text on paper |
| `--gilt-600` | `#84621F` | Gold text and hairlines on paper | 4.9:1 on paper |
| `--gilt-800` | `#4A3512` | Engraved recesses | |
| `--oxblood` | `#5A1F22` | Accent band, danger surfaces | 11.2:1 on paper |
| `--cobalt` | `#123C7A` | Rare cool accent, links in app | 9.4:1 on paper |

Status colours (always with a word and an icon):

| Status | Token | Text on paper | Fill on paper | Icon |
| --- | --- | --- | --- | --- |
| Active / healthy | `--ok` | `#2E6A57` | `#E3EEE8` | filled dot |
| At risk | `--warn` | `#8A5A12` | `#F4E9D2` | triangle |
| Foreclosable / refused | `--danger` | `#9B3426` | `#F4E0DA` | octagon |
| Simulated | `--sim` | `#5B5B8A` | `#E6E6F0` | dashed ring, word "Simulated" |
| Live testnet | `--live` | `#2E6A57` | none | pulsing dot, word "Testnet" |

Gilt gradient for the rare metallic moment (buttons on basalt, the keystone glint): `linear-gradient(135deg, #F6EBC8 0%, #C09A45 38%, #84621F 62%, #E3C77E 100%)`.

## 3. Type

| Role | Family (next/font/google) | Weights | Notes |
| --- | --- | --- | --- |
| Display and headings | Newsreader (variable, `opsz`) | 300, 400, italic 300 | `opsz` 72 at display sizes, tracking -0.02em, leading 0.98 |
| Roman labels | Cinzel | 500 | Uppercase only, tracking 0.18em, max 12px to 14px, eyebrows and the wordmark |
| Body and UI | Inter (variable) | 400, 500, 600 | `font-feature-settings: "ss01", "cv11"` |
| Numbers and ledger | IBM Plex Mono | 400, 500 | `tabular-nums`; all money, LTV, hashes, addresses |

Fluid scale (clamp from 375 to 1600 px):

| Token | Size | Use |
| --- | --- | --- |
| `--t-hero` | `clamp(52px, 8.4vw, 152px)` | Hero headline |
| `--t-d1` | `clamp(40px, 5.6vw, 96px)` | Section statements |
| `--t-d2` | `clamp(30px, 3.6vw, 60px)` | Section titles |
| `--t-h3` | `clamp(22px, 1.9vw, 30px)` | Card titles |
| `--t-body-l` | `clamp(17px, 1.25vw, 20px)` | Lead paragraphs |
| `--t-body` | `16px` | Body |
| `--t-small` | `13px` | Captions, labels |
| `--t-stat` | `clamp(56px, 9vw, 168px)` | Big stats (Newsreader 300) |
| `--t-num` | `clamp(28px, 3vw, 44px)` | App key numbers (Plex Mono 500) |

## 4. Space, grid, radius, depth

- Base unit 4px. Steps: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192.
- `--pad-x: clamp(20px, 4vw, 72px)`; section rhythm `--section-y: clamp(96px, 14vw, 224px)`.
- Grid: 12 columns desktop (gap 24px), 8 at 768, 4 at 375. No max-width container; at 1920+ text columns cap their own measure (`max-inline-size: 62ch` for body).
- Radius: `--r-xs 6px` chips, `--r-sm 10px` inputs, `--r-md 16px` cards, `--r-lg 28px` art panels, `--r-pill 999px` buttons.
- Shadows (lower right, warm): `--shadow-card: 0 1px 0 #FFFFFF inset, 0 18px 40px -24px rgba(40, 28, 10, 0.28)`; `--shadow-float: 0 40px 80px -40px rgba(40, 28, 10, 0.45)`.
- Paper grain: an inline SVG `feTurbulence` noise at 4 percent opacity over `--paper`, fixed, `pointer-events: none`.

## 5. Motion tokens

| Token | Value | Use |
| --- | --- | --- |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Entrances, reveals |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Scrubbed scenes, curtains |
| `--ease-spring` | Motion spring `{ stiffness: 260, damping: 30 }` | Sheets, menus, toggles |
| `--d-fast` | 160ms | Hover, press |
| `--d-base` | 420ms | Small reveals |
| `--d-slow` | 900ms | Headline line reveals |
| `--d-epic` | 1400ms | Preloader, keystone |
| `--stagger` | 60ms lines, 18ms dots | |

Press feedback: `scale(0.97)` at `--d-fast`. Hover lift on cards: translateY(-4px) plus `--shadow-float`.

## 6. Brand mark

- Canonical file `apps/web/public/brand/oriel-mark.svg`: the founder's dot spiral (Dylan, 2026-12-19), traced to 28 circles in a 100 by 100 viewBox, ordered from the centre outward so a stagger by index blooms the mark. `fill="currentColor"`. The registered-mark glyph from the source sketch is dropped.
- Colour: `--ink` on light surfaces, `--bone` on dark surfaces. Never gold on the mark or the wordmark (Dylan, 2026-12-19).
- Wordmark: "ORIEL" in Cinzel 500, tracking 0.24em, set beside the mark at mark height times 0.42 cap height. Display name stays in `BRAND_NAME` (`apps/web/src/lib/brand.ts`).
- Minimum size 20px. Clear space equals the largest dot diameter.
