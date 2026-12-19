# SC-00 Landing: screen spec

> **Revamp v2 (2026-12-20):** `revamp-v2.md` overrides this file wherever they conflict.

> Owner: Dylan. Written by the lead, 2026-12-19. Tokens: `design-tokens.md`. Motion ids (M-xx): `motion-spec.md`. Art ids A01 to A18 are the founder's generated paintings in `apps/web/public/art/`, listed with their filenames in `apps/web/src/lib/art-catalog.ts` (the generation prompts stay local, not in git). Every number below is real: testnet demo receipts (`deployments/testnet-demo-receipts.json`, `docs/prd.md` section 8) or `docs/research/FINDINGS.md`. All copy lives in `apps/web/src/content/landing.ts`.

## 0. The job of this page

In 10 seconds a visitor must feel "this is a serious financial institution" and understand one sentence: **you borrow dollars against your fund shares, and the shares never leave your own account.** In 60 seconds of scrolling they watch the product prove it: the lock, the price, the stress, the refusal, the receipts. Institutional readers find the risk controls and proof without hunting.

Reference: an Aureon-style concept (painted Renaissance hands, gold coins, light serif, choreographed scroll). We keep its language and raise it: every image means something in Oriel, the scroll tells the real demo story, and fake testimonials become verifiable receipts.

## 1. Global chrome

**Navbar (fixed, full width, height 72px desktop, 60px mobile).** Left: animated mark (M-02) plus "ORIEL" wordmark. Centre: Protocol, How it works, Security, Proof, Docs. Right: chip "Testnet" (live dot) and a pill button "Launch app" (ink fill, bone text, magnetic M-15). Transparent over the hero; after 80px scroll it becomes `--paper` at 72 percent with `backdrop-filter: blur(14px) saturate(1.2)` and a hairline. Hides on scroll down, returns on scroll up (M-14).
**Mobile:** mark, wordmark, "Launch app" compact, and a two-line menu button that morphs to a cross. Menu is a full-screen basalt sheet: large Newsreader links staggered in (M-16), the mark slowly rotating at 8 percent opacity behind, testnet chip and socials at the bottom.

## 2. Sections

### S0 Preloader (first visit per session only)
Paper screen. The 28 dots of the mark bloom from the centre outward (M-01), the wordmark letters rise, then the screen splits into a horizontal curtain that reveals the hero art already in motion. Total at most 1.6s; skipped when `sessionStorage` says seen or reduced motion is on.

### S1 Hero "Your shares stay. Your capital moves."
- **Art:** full-bleed paper with the ledger glyph field (M-04): faint IBM Plex Mono characters drawn from real Oriel contract IDs and tx hashes, 7 percent ink, scrambling near the cursor. Left: painted arm in oxblood drapery (A01) holding a phone, entering from the left edge. Right: painted arm in cobalt drapery (A02) holding a phone, entering from the right edge. Between them five gold Oriel coins (A03, A04) travel an arc from right phone to left phone (M-05): USDC flows to the holder while the shares stay put.
- **Copy:** eyebrow (Cinzel) "Self-custody credit on Stellar". Headline (Newsreader 300, `--t-hero`, two lines, centred): "Your shares stay." / "Your capital moves." Lead (Inter, `--ink-2`, max 46ch): "Borrow USDC against tokenized fund shares in one signature. The shares never leave your own account, so they keep earning the fund's yield." Buttons: "Launch app" (primary), "Watch it work" (ghost, scrolls to S2).
- **Proof strip (bottom of hero, marquee M-06):** text items, not logos: "Built on Stellar", "Soroban smart accounts", "CAP-71 delegated auth", "Priced at issuer NAV", "Testnet protocol 30", "Open source".
- **Scroll exit (M-07):** hands drift outward and slightly down, coins fall in sequence into S2, headline lines rise and fade.
- **Mobile:** arms crop diagonally (A01 top-left, A02 bottom-right), coins arc vertically, headline left-aligned at `--t-hero` min.

### S2 "A new perspective on borrowing" (the reveal)
- Title left (`--t-d2`): "A new perspective on borrowing." Right, 2 lines muted: "Other platforms ask you to send your collateral somewhere. Oriel lets your own account hold it, and lock it."
- **Art panel:** full-bleed band (no side margins) with the valley landscape (A06) revealed by venetian slats (M-08), then the Oriel position dashboard rises out of the panel (code-built UI, not an image): Pledged 1,200,000 shares, Borrowed 1,000,000 USDC, Debt 1,002,500.00 USDC, LTV 83.54 percent, NAV 1.0000, status Active. The numbers count up with odometer digits (M-09).

### S3 "The lien, live." (pinned scroll story, the signature moment)
Pinned for about 4 viewport heights (M-10). Left: a large LTV dial (gilt arc on paper, threshold ticks at 85 (max borrow), 87 (warning) and 90 percent (foreclosure), the IDEA defaults in SMART-CONTRACT [I]) and the position card. Right: a ledger of four steps that light up as the user scrolls:
1. **Borrowed.** "1,000,000 USDC drawn in one signature. 1,200,000 shares stay in Alice's account." LTV 83.54, status Active.
2. **NAV marks down to 0.9550.** "The issuer's NAV moves; Oriel re-prices instantly." LTV 87.47, status At risk.
3. **A jump to 0.9000 is refused.** Stamp animation: `StepTooLarge (#401)`. "Sudden price jumps need an explicit override; a thin-market trade cannot do this." Then the override lands: LTV 92.82, status Foreclosable.
4. **One-transaction foreclosure.** "A keeper settles it atomically: about 1,159,822.55 shares sold, 1,012,525.09 USDC repaid, 0 bad debt, 40,177.45 shares returned to Alice."
Every number animates with M-09; the status chip morphs between states; each step shows its tx hash (shortened, links to the testnet explorer) from the receipts file. A "Simulated issuer and NAV" badge sits on the panel (honesty rule).
**Mobile:** not pinned; four swipeable cards with a progress rail, the dial above them.

### S4 Two painted cards
Two cards side by side (stack on mobile), each a landscape painting (A07 coast, A06 crop) revealed with a clip-path wipe (M-11) and inner parallax:
- "Connect the wallet you already use." Overlay: a miniature of our Connect sheet (Freighter first, "Recommended" tag, network row "Testnet").
- "Priced at NAV, not at a thin market." Overlay: a NAV card ("NAV 0.9550", age "12s", step limit "5.00%", status "Fresh"). Caption cites the Feb 2026 thin-market oracle exploit on Stellar: about 10.2M USD [FINDINGS section 4].

### S5 Statement "The account is the lock."
Full-bleed paper. Left: painted youth in laurel seen over the shoulder, reading a tablet (A08). Right: `--t-d1` statement revealed word by word from 15 percent to 100 percent ink (M-12): "A normal wallet can always sign a transfer. An Oriel account can refuse one." Below, body: "Pledged shares cannot leave, not by you, not by us, not by anyone, until the loan is closed. The rule runs in the account's own authorization code on Stellar." Link "Read the security model".

### S6 Four pillars (bento of gilded objects)
Section title "Four things a bank would ask. Answered on-chain." Grid 2 by 2 desktop (one tall, three regular, golden-ratio proportions), horizontal snap carousel on mobile. Each card: vellum, hairline, gilded object art (transparent PNG), Cinzel index "I." to "IV.", title, two lines, one hard fact in mono. Hover: tilt and specular sweep (M-13).
1. **Signet ring (A09). "One signature."** "Move in, then borrow. Two wallet prompts from a funded wallet to dollars." Fact: `2 prompts`.
2. **Key (A10). "Your custody, always."** "The shares sit in an account only your wallet controls. Lenders get a lien, never the keys." Fact: `0 shares moved`.
3. **Scales (A11). "Priced at NAV."** "Issuer NAV with staleness and step limits, never a thin order book." Fact: `step limit 5%` (only if SMART-CONTRACT confirms the value; otherwise show `#401 StepTooLarge`).
4. **Wax seal (A12). "Only the real asset."** "Collateral is pinned to its issuer. Lookalike tokens are refused." Fact: "10,994 accounts paid for lookalike tokens on Stellar" [FINDINGS section 3].

### S7 Numbers
Left: coin stack on an Ionic capital (A13), slow float. Right: statement (`--t-d2`, scroll-coloured M-12): "Billions in tokenized funds already live on Stellar. Until now, their holders could not use them as money." Below, a 2 by 2 stat grid with odometer digits (M-09), each with its source line in `--t-small`:
- "5B+ USD" tokenized real-world assets on Stellar (SDF Q3 2026 report).
- "40%+" of one issuer's instant redemptions requested on evenings, nights or weekends (SDF Meridian 2026).
- "~5 s" from signature to 1,000,000 USDC on testnet (Oriel demo receipts).
- "0" shares that ever leave the holder's account.

### S8 Proof "Don't trust us. Verify."
Replaces the reference's testimonial. Left: surreal painting of a hand emerging from clouds, holding a wax-sealed scroll (A14), rounded art panel. Right: a carousel of receipt cards (arrows plus drag, M-17), each with the beat name, a one-line explanation, status ("Success" or "Refused as designed"), ledger number, shortened hash, and "View on explorer". Beats from the receipts file: borrow, `LienActive` refused transfer (failed tx, ledger 6316891), NAV mark-down, `StepTooLarge` refusal, keeper foreclosure (ledger 6316900). One card is "`UnknownIssuer` refused in simulation (no hash, by design)". Footer link "Open the full proof page" to SC-08.

### S9 Keystone CTA "Build on what you already own."
Full-bleed. Right half: a travertine arch of stacked blocks (A16) missing its top stone; a painted hand in oxblood drapery (A15) lowers a gold keystone stamped with the mark. Scroll scrubs the descent; when it seats, a gilt glint runs across the arch (M-18). Left: headline `--t-d1` "Build on what you already own.", lead "Open an Oriel account on testnet in under a minute.", primary "Launch app", ghost "Read the docs".

### S10 Footer (curtain reveal)
Basalt. The page lifts away to reveal the footer underneath (M-19). Top: mark plus "A quieter way to borrow." in Newsreader bone. Columns: Protocol (Borrow, Earn, Keeper, Issuer console), Proof (Contracts, Receipts, Real vs simulated), Build (Docs, SDK, GitHub), Legal (Testnet notice). Bottom: a giant "ORIEL" in Cinzel spanning the full width (edge to edge, clipped by the viewport bottom), and the line "Testnet only. Simulated issuer, NAV and USDC are labelled. Not an offer of credit."

## 3. States and rules

- Reduced motion: preloader skipped, scenes shown in their final state, S3 becomes the mobile card version, marquee static.
- No JS: all copy and the S3 final state render server-side.
- Images: `next/image`, AVIF/WebP, `priority` only on A01, A02 and the first coin; everything else lazy. Placeholder until Dylan's art lands: a `--paper-2` panel with the asset id and filename in mono, at the exact aspect ratio, so nothing shifts when art arrives.
- Accessibility: one `h1`; decorative art `alt=""`; meaningful art described; the dial and odometers expose the final value as text; focus rings `2px --gilt-600` offset 3px on paper, `--gilt-400` on basalt.
- Performance: LCP under 2.5s desktop; no layout shift on the demo path; landing JS under 180KB gzip excluding Next runtime.
