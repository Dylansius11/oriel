# Revamp v2: "Renaissance Ledger, engraved"

Status: approved by Dylan on 2026-12-20. This file overrides `design-tokens.md`, `landing.md`, `app.md` and `motion-spec.md` wherever they conflict. Copy, numbers and honesty rules in those files still apply unless this file changes them.

## 0. Why v2

The founder rejected wave 1 as generic. The causes we found:

- Type: Newsreader 300 is thin and cheap at display size; Cinzel reads as costume. The reference video uses a regular-weight serif with medium contrast plus small uppercase mono for labels and buttons.
- App: a stock admin layout (248px rail, 8 items, header plates, stacked white cards, ribbons and chips everywhere).
- Lien story: a dial in a card plus a list. Informative, no moment.
- Mark: 28 dots clump at 24px, and the hover ripple made it worse.
- Weight: a full-screen canvas glyph field, many ScrollTriggers, large backdrop blurs, about 0.5 MB of landing JS across 25 chunks.

## 1. Thesis

The landing is an exhibition; the app is an instrument. One motif ties them together: **security engraving**. Banknotes, share certificates and bank drafts are the oldest institutional finance objects; their language (guilloche rosettes, micro-text borders, registration ticks, numbered serials, wax seals) is what this product is about, and nobody in crypto uses it. Paintings give warmth; engraving gives trust.

- Guilloche: generated SVG rosettes and wave bands (math in code, a few KB, no images), drawn in hairline ink at 4 to 10 percent opacity. Used behind key numbers, in the Connect modal, in receipts, in the footer.
- Micro-text: borders made of real protocol strings in 6 to 7px mono (contract ids, ledger numbers, `LienActive #100`). Real data only.
- Registration ticks: 6px corner marks on important frames instead of boxed cards.
- Serials: every receipt and position carries its real id styled like a note serial (`No. 0001 . LEDGER 6316900`).
- Seals: refusals and finality show as a pressed seal (the `obj-seal` art or an SVG seal), never a coloured pill.

## 2. Type

| Role | Family | Weights | Notes |
| --- | --- | --- | --- |
| Display and numbers | Gambetta (Fontshare, ITF Free Font License, free for commercial use) | 400, 500, 400 italic | Self-host woff2 via `next/font/local` in `apps/web/src/fonts/`, keep the licence file next to it. Display tracking -0.02em to -0.035em, line-height 0.92 to 1.0 |
| UI and body | Geist | 400, 500 | `next/font/google` if present in Next 16.5.3 font data, else the `geist` package |
| Labels, buttons, data | Geist Mono | 400, 500 | Uppercase, 11 to 12px, tracking 0.08em. This is the signature of the reference video |

- Cinzel, Newsreader, Inter and IBM Plex Mono are removed.
- Fallback if Gambetta cannot be fetched or its licence text forbids self-hosting: Newsreader 400 (never 300). Report it.
- Display scale (fluid): hero `clamp(56px, 8.6vw, 176px)`, section `clamp(40px, 5.2vw, 104px)`, big number `clamp(64px, 14vw, 260px)`. Body 16 to 18px. Never more than 3 sizes on one app screen.
- Numbers use tabular lining figures. If Gambetta lacks `tnum`, tables use Geist Mono.

## 3. Colour and surface

Keep the paper, ink and gilt palette and the measured contrast values in `design-tokens.md` section 2. Changes:

- One gilt accent per viewport, max. Gilt is for the single most important thing (the active LTV arc, the primary CTA hover rule), not decoration.
- Add a risk ramp for the lien story and health instrument: paper, ochre (warning, 87 percent), oxblood (liquidation, 90 percent). Contrast at least 4.5:1 for any text on them.
- Depth comes from paper layering (paper, paper-2, a 1px hairline, a soft 2-layer shadow), not from glass. Backdrop blur only on the nav capsule, max 12px.
- Grain overlay stays, as a static tiled PNG or SVG filter rendered once (no animated noise).

## 4. Brand mark

- Two optical sizes from the founder's spiral `apps/web/public/brand/oriel-mark.svg`: **full** (28 dots, used at 40px and above) and **compact** (about 12 larger dots from the same spiral with more space between them, used at 32px and below: nav, favicon, app capsule). Derive compact from the same geometry; do not redraw the spiral.
- No hover effect anywhere. The bloom animation plays only in the preloader.
- Black on light, white on dark, never gold.

## 5. Global chrome

### 5.1 Landing navbar

- A floating capsule, centred, 56px tall, `top: 16px`, paper at 88 percent with a 10px blur, 1px hairline, soft shadow. Left: compact mark plus "Oriel" in Gambetta 500. Centre: Protocol, Proof, Issuers, Docs (Docs goes to the GitHub README until a docs site exists). Right: "Read the proof" (mono, outline) and "Launch app" (mono, ink pill).
- Hover: a sliding ink highlight that moves between links (one shared element, spring), not underlines.
- "Protocol" opens a mega panel: four rows (Pledge in place, Price by NAV, Atomic foreclosure, Autopilot), each with a small painting crop, a one-line description and an arrow. Keyboard and Escape work.
- On scroll down past the hero, the capsule compacts (links collapse, mark plus "Launch app" remain); it expands again on scroll up or hover. Over dark sections it inverts.
- Mobile: capsule with compact mark, "Menu" in mono and "Launch". The menu is a full-screen paper sheet with large Gambetta links that stagger in, a painting crop and the receipt ticker at the bottom.
- No Testnet badge in the navbar or anywhere as a standalone chip (see section 8).

### 5.2 Custom scrollbar

Landing and app: 8px track, transparent; thumb ink at 22 percent, radius 8px, darker on hover; inverted on dark sections. Use `scrollbar-width: thin` plus `scrollbar-color` and the `::-webkit-scrollbar` set. Inner scroll areas (palette list, tables) use the same style. A 2px gilt reading-progress line at the very top of the landing, scaled by scroll.

### 5.3 Footer (landing)

Replace the basalt block. A curtain: the page lifts off a fixed footer.

1. A closing line in Gambetta at section scale: "Borrow without letting go." with "Launch app" and "Read the proof".
2. The giant wordmark ORIEL across the full width, filled with the `plate-vault` painting through `background-clip: text`, with a slow background-position drift on scroll.
3. A guilloche band, then four short link columns and a serial line: `LAST PROVEN LEDGER 6316900 . STELLAR TESTNET . SCHEMA 1.0.0` with the ledger linking to stellar.expert.
4. Legal line and the full mark (no hover).

## 6. Landing sections

Section ids follow `landing.md`. Every section must earn its place; cut or merge any that stays weak after the polish pass, and say why.

### S0 Preloader
First visit per session only, under 900ms, never blocks LCP (the hero paints underneath). The full mark blooms dot by dot, then the counter. Skip on reduced motion.

### S1 Hero (rebuilt, the first signature moment)
- A pinned stage of about 220vh on desktop (160vh on mobile).
- Composition at rest: eyebrow in mono "SELF-CUSTODY CREDIT ON STELLAR"; headline in Gambetta 400 at hero size on two lines, "Your shares stay. / Your capital moves.", left aligned, set large like the video; one-line lede; the two CTAs.
- The two painted arms (`hero-arm-left`, `hero-arm-right`) reach in from the edges holding phones.
- Phone screens: if the art has a usable screen plane, clip a tiny live Oriel screen into it with a CSS perspective transform (pledged 1,200,000 shares, LTV 83.54%) so the paintings show the product.
- Coin arc: 5 to 7 coins travel along an SVG path from one phone to the other, staggered, with real 3D feel. Fix the pale mid-spin: swap to the `coin-edge` sprite when the face is near edge-on and tie brightness to the angle so a coin never looks washed out.
- Scroll choreography (scrubbed): the camera pushes in (art scale 1 to about 1.3), the arms drift outward, the headline lines split apart, the glyph field fades, then S2 rises over the pinned hero like a curtain.
- Glyph field: no canvas. A static SVG or CSS text layer of real protocol strings at 5 percent ink, revealed to about 18 percent inside a radial mask that follows the pointer (one CSS variable update per frame, rAF throttled). On touch devices the mask drifts slowly on its own.
- Bottom of the hero: a receipt ticker in mono that replaces the video's logo marquee honestly: real events (`LIENACTIVE #100 REFUSED . LEDGER 6316891`, `FORECLOSED . LEDGER 6316900`, `NAV 0.9550`, `BAD DEBT 0`), each linking to stellar.expert. No partner logos.
- Mobile: designed composition, arms cropped diagonally, vertical coin arc that never overlaps the lede (wave 1 bug), headline at least 52px.

### S2 Perspective
Keep the slat reveal of the landscape over the dashboard, but the dashboard inside it is the new app Vault screen (section 7), not a generic panel. Rolling counters on real numbers only.

### S3 The lien, live (rebuilt, the second signature moment)
A full-bleed pinned scene, four beats, driven by scroll:

1. **Pledged.** 1,200,000 shares, 1,000,000 USDC drawn, LTV **83.54%**. Paper.
2. **NAV falls.** NAV 0.9550, LTV **87.47%**. The background warms to ochre.
3. **Refused.** A NAV step to 0.9000 is refused: `StepTooLarge #401`. The seal (`obj-seal`) presses down with a short, heavy ease and a 2px settle. Then the override is applied: LTV **92.82%**. Background oxblood.
4. **Foreclosed.** One atomic transaction: about 1,159,822.55 shares sold, 1,012,525.09 USDC repaid, fee 10,025.00, bad debt 0, **40,177.45 shares returned** to the holder. A bar of 1,200,000 shares splits into the sold and returned parts with labels.

- The LTV number sits in the centre at big-number size and rolls between values (tabular figures).
- The `obj-scales` painting tilts with LTV (angle mapped from 83 to 93 percent).
- A chapter rail at the bottom: four beats, each with its ledger number linking to stellar.expert.
- Mobile: same story in a shorter pin or a scroll-snapped vertical stack; every number readable at 375px.
- Reduced motion: four static panels in sequence with the same numbers.

### S4 Painted cards
Two landscape cards with real product widgets on them (an NAV card with staleness timer, a refusal card). Widgets use the app's component language.

### S5 Statement "The account is the lock."
Large Gambetta statement with a word-by-word ink fill on scroll. One painting crop. Nothing else.

### S6 Pillars
Rebuild the bento on a strict grid with golden proportions. Each card: a big gilded object (`obj-key`, `obj-scales`, `obj-seal`, `obj-signet`) cropped generously, a mono label, one sentence. No tall empty card (wave 1 bug). On mobile a snap carousel with a progress tick row.

### S7 Numbers
A coin on the Ionic column, rolling digits. Only sourced numbers: RWA on Stellar 5B+ USD (SDF Q3), 40%+ redemptions off-hours (Spiko, Meridian 2026), 10,994 lookalike accounts, 10.2M USD thin-market exploit (2026-02-22). Each with its source line. If the video loop `V02` exists, it replaces the CSS coin spin.

### S8 Proof "Don't trust us. Verify."
Receipt slips styled like bank drafts (guilloche, serial, seal) in a draggable rail, each linking to stellar.expert. Background: video loop `V01` (sky) if present, else the `hand-clouds` painting with a slow CSS drift.

### S9 Keystone CTA
Keep the hand placing the keystone; tighten the composition; one CTA.

### S10 Footer
See section 5.3.

## 7. App: "The Vault"

### 7.1 Information architecture

Four destinations, down from eight:

| Route | Name | Holds |
| --- | --- | --- |
| `/app` | Vault | Account (was SC-01), the open loan (was SC-03), Autopilot (was SC-04) as a tab, ledger timeline, refusal proofs, repay and move-out actions |
| `/app/borrow` | Borrow | SC-02 as a focused single-screen flow |
| `/app/earn` | Earn | SC-05 |
| `/app/proof` | Proof | SC-08 |

- Issuer (SC-07) and Keeper (SC-06) move into the **Demo Console**: they are simulated actors, so they live in a clearly labelled operator panel, not in the user's navigation. Delete the old `/app/loan`, `/app/autopilot`, `/app/issuer` and `/app/keeper` routes and update every link (clean cutover, no redirects needed: nothing external links to them yet).
- **Command palette** (Cmd K and Ctrl K, plus a visible button): navigate, Connect or disconnect, copy address, Borrow, Repay, open Demo Console, jump to a demo beat, open a receipt. Built in-house (no new dependency unless justified), full keyboard, fuzzy match, recent items.

### 7.2 Frame

- No sidebar. A top capsule (same family as the landing nav): compact mark, the four destinations with the sliding highlight, the palette button showing the shortcut, and the account capsule on the right (identicon from the address, short address, chevron; the menu holds network status, copy, explorer link, disconnect).
- Mobile: a slim top bar (mark, account capsule) and a floating bottom capsule with the four destinations and a sliding active indicator, 56px tall, safe-area aware.
- Data honesty: in fixture mode a small "Demo data" chip sits inside the top capsule with a tooltip that explains the source. No ribbons, no plate headers.

### 7.3 Vault screen

- **Position panel**: the dominant element. `PLEDGED . ORSH` label, 1,200,000 shares in Gambetta at big size, borrowed and debt beneath, a guilloche rosette behind the numbers, the `plate-vault` painting as a dimmed plate on the right half on desktop, the loan serial.
- **Health instrument**: an astrolabe-style dial (SVG), thresholds 85, 87 and 90 percent as engraved ticks, a needle, the gilt arc to the current LTV, status seal under it. Values exposed as text.
- **Tabs**: Ledger, Autopilot, Refusals. Ledger is a vertical timeline of real receipts with ledger numbers and explorer links; Refusals shows `LienActive #100` and `UnknownIssuer #300` as seal cards with the decoded meaning; Autopilot is the Tier 1 frame.
- **Actions**: Repay, Move out, Borrow more, as a compact action row, disabled states explained inline.
- Not connected: a painted vignette, one sentence, Connect.

### 7.4 Borrow

One screen, two columns on desktop (form and live preview), stacked on mobile. The amount input is a ledger line (large Gambetta digits, mono unit, Max chip). The slider rides a gilt rail with engraved ticks at 85, 87 and 90 percent; crossing 85 percent locks with a short haptic-like snap and an inline explanation. The preview shows you receive, origination fee, debt, LTV after, and the liquidation NAV, all updating live with rolling digits. The confirm step shows the exact authorization the wallet will sign.

### 7.5 Earn

Pool panel with the kink utilization bar (80 percent kink), deposit and withdraw. Pool numbers must be consistent with the loan (the SDK fixture is being reconciled; read pool state through the SDK client, never a hardcoded figure).

### 7.6 Proof

The receipts as bank-draft slips (shared component with landing S8), the Real versus Simulated table, 17 explorer links kept.

### 7.7 Demo Console

- A floating "Demo console" button (bottom right on desktop, inside the palette and the account menu on mobile) opens a panel: a docked sheet at the right edge on desktop at 420px, a bottom sheet on mobile.
- Sections: **Story** (the 12 demo beats as a stepper, moving the fixture snapshot), **Issuer** (set NAV with the 5 percent step guard; a step over the limit shows the `StepTooLarge #401` refusal and an explicit override control), **Keeper** (watchlist and Foreclose with the outcome receipt).
- Live mode uses the server routes in section 9 when `GET /api/demo/status` says enabled; otherwise it runs on fixtures and says so. Every simulated actor carries the Simulated mark.

### 7.8 Connect modal (replaces the right sheet)

- Desktop and tablet: a centred modal, 760px wide, two panes. Left: the `obj-key` painting with a guilloche frame and one line, "Your keys. Your account." Right: the wallet list (Freighter first and marked as able to authorize Oriel actions; xBull, Albedo and Lobstr with the honest note that they cannot sign Oriel authorizations yet, per D-15), then the states: not installed (install link), connecting (spinner inside the row), rejected, locked, wrong network (switch instructions), connected (address, Oriel account address, continue).
- Mobile (640px and below): the same content as a bottom sheet for thumb reach.
- Scrim fades, the modal rises 8px with a spring; focus is trapped; Escape and scrim click close; the trigger regains focus.

### 7.9 Component language

- Frames: hairline plus registration ticks, not boxed cards. Elevated surfaces only for overlays.
- Buttons: mono uppercase labels. Primary is an ink pill; secondary is a hairline pill; tertiary is text with an arrow. Every button has rest, hover, pressed (scale 0.97, 100ms), focus, loading (label swaps to a progress dot row), disabled with reason, and success states.
- Status: seals and small engraved glyphs, not coloured pills.
- Toasts: a receipt slip that prints down from the capsule (clip-path reveal), with the explorer link.
- Loading: paper skeletons with a soft sheen; numbers roll in when data lands.
- Empty: painted vignettes with one sentence.
- Tables: mono figures, sticky header, horizontal scroll with a fade edge on mobile (the Keeper table must not truncate).

## 8. Honesty and labels

- Remove every standalone "Testnet" chip and badge. The network appears in three places only: the account menu, the Connect modal (wrong network state) and the footer serial line. Copy may still say the product runs on Stellar testnet where that is the point (proof, numbers).
- Fixture data stays labelled with the small "Demo data" chip (PRD honesty rule). Simulated actors keep the Simulated mark.
- No fake logos, testimonials, partners or APY.

## 9. Demo server routes (contract shared with the SDK lane)

Owned by the backend lane (`apps/web/app/api/demo/**`, `apps/web/src/server/**`, typed client in `@oriel/sdk/demo`). All routes refuse unless `ORIEL_NETWORK=testnet` and `ORIEL_DEMO_MODE=1`; mutating routes also require the header `x-oriel-operator` to equal `ORIEL_DEMO_OPERATOR_TOKEN` (the name `scripts/export-demo-env.ps1` writes; run it with `-OutPath apps/web/.env.local`), compared timing-safe. No secret or secret-derived value reaches the client bundle.

| Method and path | Body | Success | Refusal or disabled |
| --- | --- | --- | --- |
| `GET /api/demo/status` | none | `{ enabled: true, network: "testnet", actors: { issuer, keeper } }` (public G-addresses only) | `{ enabled: false, reason }` |
| `POST /api/demo/nav` | `{ nav: string, override?: boolean }` (decimal string, 4 places) | `{ kind: "success", hash, ledger, nav }` | `{ kind: "refused", code: 401, name: "StepTooLarge" }`, `{ kind: "disabled", reason }`, `{ kind: "failed", message }` |
| `POST /api/demo/foreclose` | `{ loanId: string }` | `{ kind: "success", hash, ledger, sharesSold, repaid, fee, badDebt, sharesReturned }` (decimal strings) | same shapes as above |
| `POST /api/demo/fund` | `{ owner: string }` (G-address) | `{ kind: "success", hash, ledger, shares, usdc }`: issuer authorizes the holder and mints test shares | same shapes as above |

The Demo Console uses `createDemoClient()` from `@oriel/sdk/demo`; it never calls `fetch` on these paths directly.

## 10. Video loops (optional, produced by the founder)

The page must look complete without them: every slot has a poster from existing art.

| Id | File | Where | Spec |
| --- | --- | --- | --- |
| V01 | `public/video/sky-loop.mp4` plus `.webm` | S8 Proof background | 6 to 8s seamless loop, 1920x1080, painted Renaissance sky, no text |
| V02 | `public/video/coin-turn.mp4` plus `.webm` | S7 Numbers coin on the column | 4s seamless 360 turn, 1080x1080, background exactly paper `#F2F0EB` |
| V03 | `public/video/vault-light.mp4` plus `.webm` | Footer plate | 8s seamless light sweep over bronze relief, 1920x1080, dark |

Rules: muted, `playsInline`, `loop`, `preload="none"`, poster first, play only while in view (IntersectionObserver), paused under reduced motion and Save-Data. Encoded by the lead to under 1.5 MB each.

## 11. Performance budget

Measured on a production build (`pnpm build` then `pnpm start`), Lighthouse mobile and a desktop Performance trace, before and after.

| Metric | Budget |
| --- | --- |
| LCP mobile | under 2.0s |
| TBT mobile | under 150ms |
| CLS | 0 on the demo path |
| Landing JS (gzip, excluding the Next runtime) | under 150 KB |
| App route JS (gzip, excluding the Next runtime) | under 180 KB |
| Hero art | only hero images preloaded; correct `sizes`; AVIF first |

Means: no canvas; one Lenis instance tied to the GSAP ticker; ScrollTriggers created per section and killed on unmount; GSAP only on the landing; `motion` only where the app needs layout or presence animation (use `LazyMotion` with `domAnimation`); no large blurs; fonts limited to the weights in section 2; `devIndicators: false`.
