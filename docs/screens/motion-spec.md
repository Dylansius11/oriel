# Motion spec

> **Revamp v2 (2026-12-20):** `revamp-v2.md` overrides this file wherever they conflict (hero pin, lien story, no canvas, GSAP on the landing only).

> Owner: Dylan. Written by the lead, 2026-12-19. Timing tokens: `design-tokens.md` section 5. Stack: GSAP 3.15.1 with ScrollTrigger and SplitText plus `@gsap/react` 2.1.2 for scroll scenes; Motion 15.0.3 for component springs (menu, sheets, toasts, layout); Lenis 1.3.32 for smooth scroll, driven by GSAP's ticker [V, npm versions checked 2026-12-19]. Exact pins, no carets.

## Rules

1. Motion explains something: flow of capital, a lock, a price change, a refusal. Nothing moves only to move.
2. Animate `transform`, `opacity`, `clip-path` and `filter: blur` (max 8px) only. Never animate layout properties.
3. Every scene is created in `useGSAP` with a scope ref and cleans up on unmount; ScrollTrigger is refreshed after fonts and images load.
4. `prefers-reduced-motion: reduce`: Lenis off, scrubbed scenes render their end state, entrances become 200ms opacity fades, marquee and glyph field static. Every id below lists its fallback.
5. Mobile (under 768px or coarse pointer): no cursor effects, no pinning longer than 1.5 viewport heights, parallax depth halved.
6. 60fps target on a mid-tier laptop; any scene that drops frames in a Performance trace is simplified before it ships.

## Moments

| Id | Where | What | Timing | Reduced motion |
| --- | --- | --- | --- | --- |
| M-01 | Preloader | Mark blooms: 28 dots scale 0 to 1 from the centre outward, stagger 18ms, ease-out, slight overshoot (back 1.4); wordmark letters rise 100 percent to 0 in a mask, stagger 40ms; curtain splits (top half up, bottom half down) with `--ease-in-out` 900ms | 1.6s max, once per session | Skip |
| M-02 | Navbar mark | Hover: dots ripple (scale 1 to 1.25 to 1, stagger by index 12ms). On route change: one slow bloom | 600ms | None |
| M-03 | Headlines | SplitText by lines; each line rises from 110 percent inside an overflow-hidden mask, stagger 60ms, `--d-slow` | on enter | Fade 200ms |
| M-04 | Hero glyph field | Canvas 2D grid of mono glyphs from real contract IDs and hashes at 7 percent ink; cells within 140px of the cursor scramble through random hex for 300ms then settle; slow vertical drift 6px/s | continuous, paused off-screen | Static |
| M-05 | Hero coins | Five coins follow a cubic arc from the right phone to the left phone; each coin swaps between face (A03) and edge (A04) art plus `rotateY` and `scaleX` to read as a spin; loop staggered 0.55s; mouse parallax: hands 12px, coins 28px, glyphs 4px | 3.2s per coin loop | Coins placed statically on the arc |
| M-06 | Proof strip | Infinite marquee, 40s per loop, pauses on hover, gradient edge masks | continuous | Static row, wraps |
| M-07 | Hero exit | Scrubbed over 1 viewport: arms translate outward 18 percent and down 6 percent, coins fall into S2 with gravity easing, headline lines rise and fade | scrub | None |
| M-08 | S2 slats | The art panel is cut into 9 horizontal slats that open top to bottom (scaleY 0 to 1, origin top, stagger 70ms); inner image parallax -8 percent to 8 percent | on enter, 1.1s | Fade |
| M-09 | Numbers | Odometer: each digit is a vertical strip 0 to 9 that rolls to its value; separators and decimals fixed; tabular numbers; final value always present in text for screen readers | 900ms to 1.4s | Final value |
| M-10 | S3 lien story | Pinned 400vh; one master timeline scrubbed with `scrub: 0.6`; step labels snap; LTV dial arc animates through 83.54, 87.47, 92.82; status chip morphs colour, icon and word (Motion `layout`); the `StepTooLarge (#401)` stamp drops in with a 4 degree rotation and an ink-bleed mask; foreclosure step splits the share bar into sold and returned parts | scrub | Mobile card version, final values |
| M-11 | S4 cards | `clip-path: inset(100% 0 0 0)` to `inset(0)` with `--ease-out` 1.1s; overlay UI rises 24px after 300ms | on enter | Fade |
| M-12 | Statements | Word-by-word colour reveal from 15 percent to 100 percent ink tied to scroll, with a 2px blur to 0 on each word | scrub | Full ink |
| M-13 | Pillar cards | Pointer tilt max 6 degrees (spring), a specular gradient band follows the pointer across the gilded object; the object lifts 10px on hover | spring | None |
| M-14 | Navbar | Hide on scroll down (translateY -100 percent), show on scroll up; background fades in after 80px | 300ms | Always visible |
| M-15 | Magnetic buttons | Primary CTAs pull toward the cursor within 80px radius, max 10px, spring back; label moves at 0.5x | spring | None |
| M-16 | Mobile menu | Sheet clips open from the menu button (circle clip-path), links rise stagger 50ms, mark rotates slowly behind | 600ms | Fade |
| M-17 | Proof carousel | Drag with inertia (Motion `drag`), snap to cards, arrows; active card scales 1, neighbours 0.94 at 60 percent opacity | spring | Plain horizontal scroll |
| M-18 | Keystone | Scrubbed: hand and keystone descend 30 percent into the arch gap; at seat, arch blocks settle 2px, a gilt light sweep crosses the arch (mask gradient), one soft dust burst (6 particles) | scrub, glint 900ms | Final seated state |
| M-19 | Footer curtain | Main content has margin-bottom equal to the footer height; the footer is fixed underneath at z -1 so the page lifts away; giant wordmark letters rise in on enter | on scroll | Normal footer |
| M-20 | App transitions | Route change: content cross-fades and rises 8px; sheets use Motion springs; transaction stepper advances with a progress line drawn by `scaleX` | 280ms to 420ms | Fades |
| M-21 | Refusal proof (app) | A refused action shows the stamp from M-10 on the receipt card, the error name in mono and the plain-English reason | 600ms | Static |
