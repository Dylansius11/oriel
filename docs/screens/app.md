# App screens SC-01 to SC-08: screen spec

> **Revamp v2 (2026-12-20):** `revamp-v2.md` overrides this file wherever they conflict. The app now has four destinations (Vault, Borrow, Earn, Proof) plus a Demo Console.

> Owner: Dylan. Written by the lead, 2026-12-19. Product source: `docs/prd.md` sections 4, 6 and 7 (UX principles, flows, screens). Tokens: `design-tokens.md`. Motion: `motion-spec.md` (M-20, M-21). Data comes from `@oriel/sdk` (fixture mode first, labelled; testnet reads later). Until the SDK export lands, screens read one local module `apps/web/src/content/fixtures.ts` whose numbers equal the testnet demo receipts; swapping it for the SDK must touch only that module and its hooks.

## 1. App frame

- Same language as the landing, calmer: paper background, vellum cards, hairlines, one small painted plate per screen header (cropped art, 120px tall desktop, hidden under 768px when space is short).
- **Desktop (1024px and up):** left rail 248px (mark, wordmark, nav: Account, Borrow, Loan, Earn, Autopilot, Keeper, Issuer, Proof; footer: network chip, connected wallet pill). Content is fluid to the right edge, no centred box; reading columns cap at 72ch.
- **Tablet 768:** rail collapses to 72px icons with tooltips.
- **Mobile 375:** top bar (mark, page title, wallet pill) and a bottom tab bar with 5 items (Account, Borrow, Loan, Earn, More), 64px tall, safe-area aware; secondary routes live under More as a sheet.
- Every value that is simulated or fixture carries the `Simulated` badge. Fixture mode shows a thin top ribbon: "Fixture data. Not live." (UX rule 4 and 5).
- Transaction stepper used on every action: Idle, Building, Awaiting signature, Submitted, Confirmed, or Refused / Failed with a recovery action. Refused shows M-21.

## 2. Connect sheet (part of SC-01, D-15)

Our own sheet, not the kit's modal. Desktop: right-side sheet 440px. Mobile: bottom sheet with drag handle, 88 percent height.
- Header: mark, "Connect a Stellar wallet", one line "Oriel never holds your keys."
- Wallet list: Freighter first with "Recommended" and "Signs Oriel actions" tags; xBull, Albedo, Lobstr listed with an honest note "Can connect and view. Cannot yet authorize Oriel account actions." (only Freighter implements `signAuthEntry`, D-15). Not installed: "Install" link instead of "Connect".
- States: idle, connecting (spinner in the row), rejected by user (inline message, retry), wrong network (guard card: "Switch Freighter to Testnet", re-check button), connected (sheet closes, wallet pill shows shortened address and a live dot).
- Silent reconnect on load for the last wallet; never auto-open the sheet.

## 3. Screens

| Id | Lead number (the first thing seen) | Content | States |
| --- | --- | --- | --- |
| SC-01 Account | "1,200,000 shares in your Oriel account" | Wallet card (address, network), Oriel account card (derived address, deployed or not, issuer-authorized), balances in wallet vs account (shares with code plus shortened issuer, USDC), Move in and Move out with amount input and max, testnet setup card for judges | not connected (hero plate plus Connect), connected no account, deploying, empty, funded, moving, refused |
| SC-02 Borrow | "Borrow up to 1,017,456.36 USDC" | Collateral row (code plus issuer, NAV, age, Fresh/Stale), amount input with slider and max, live preview: new debt, LTV with dial, liquidation NAV, rate, origination fee; sentence "Your 1,200,000 shares stay in your account."; primary "Borrow" | no position, typing, over limit (inline refusal before signing), stale NAV block, stepper, success receipt |
| SC-03 Loan | "Debt 1,002,500.00 USDC, LTV 83.54%" | Health dial, status chip, debt breakdown, actions (repay, add collateral, borrow more, close), history timeline with tx hashes, refusal proofs section with labelled demo buttons ("Try to move pledged shares" yields `LienActive`) | active, at risk, foreclosable, closed, foreclosed (shares returned), refused proof shown |
| SC-04 Autopilot | "Rescue armed at 87% LTV" | Policy, buffer, rescue log, strategies and net carry (labelled measurements) | Tier 1: build the frame and empty state only |
| SC-05 Earn | "Pool utilization" with rate | Pool totals, utilization bar with kink marker at 80 percent, supply and borrow APR (from the rate model, labelled), your pool shares, deposit and withdraw | empty, deposited, withdraw limited by cash |
| SC-06 Keeper | "1 loan foreclosable" | Table of loans (LTV, debt, expected proceeds, discount), foreclose button (server demo action, labelled) | none foreclosable, one foreclosable, foreclosing, done with receipt |
| SC-07 Issuer console | "NAV 0.9550, 12s old" | Simulated badge large; set NAV with step-limit warning and override checkbox, authorize holder, issue test shares | normal, step too large (shows #401), override confirm |
| SC-08 Proof | "Every claim, with its receipt" | Contract IDs (copy buttons, explorer links) from `deployments/testnet.json`, tx hashes by beat from the receipts file, real vs simulated table | static |

## 4. Components (one source each)

`ui/`: Button (primary, ghost, quiet, danger; sizes; loading), IconButton, Chip, StatusBadge, SimulatedBadge, Card, Stat (label, odometer value, unit, delta), AmountInput (token code plus issuer, max, error), Slider, Dial (LTV gauge with 85/87/90 ticks), Stepper (transaction states), ReceiptCard (hash, ledger, explorer link, refusal stamp), AddressPill (shorten, copy), Table, Tabs, Sheet (Motion spring, focus trap, Escape, drag-to-close on mobile), Tooltip, Toast, Skeleton.
Money formatting lives in `lib/format.ts` (bigint in, exact string out, no floats).
