# Oriel: lessons

Read the headlines before you start work. Record real surprises only, newest first. Each entry: what happened, root cause with evidence, and the rule going forward. Update this file in the same commit as the behavior change it caused.

### 2026-12-18: Autopilot must be armed before the loan opens
- What happened: the brief's demo arms Autopilot after borrowing, but the lien policy refuses every policy change while a lien exists (`AccountLocked`), so arming mid-loan would be refused by our own account.
- Root cause: the demo script and the account's control-plane lock were designed in separate sections of the brief.
- Rule: arm Protect before `open_loan` (demo and UF-10 updated). Any future "tighten-only" exception during a live loan is Bagas's design call and needs its own deny-rule test.

### 2026-12-18: The brief's demo stress beat breaks our own NAV step limit
- What happened: while specifying the NAV feed, the second demo mark-down (0.9550 to 0.9000) turned out to be a 5.76% move, above the 5% step limit the same brief sets. Without care, the scripted demo would be refused by our own contract.
- Root cause: demo numbers and protocol parameters were chosen in different sections of `IDEA.md` and never cross-checked.
- Rule: every scripted demo step is checked against the contract parameters in the spec. The second mark-down is sent with the explicit override flag, and the issuer console shows that it did.

### 2026-12-18: Brief demo arithmetic leaves out fees and interest
- What happened: the Autopilot rescue numbers in the brief (debt 980,000, LTV 85.5%) ignore the 0.25% origination fee that is added to debt and any interest accrued between borrow and rescue.
- Root cause: the brief rounded for storytelling.
- Rule: the demo script computes and prints exact values from the contract; narration uses "about" and the receipt shows the real numbers. `docs/technical/SMART-CONTRACT.md` keeps the worked examples with fees included.

### 2026-12-18: OpenZeppelin `stellar-accounts` 0.8.0 cannot share a workspace with soroban-sdk 30
- What happened: the latest published OZ crates (0.8.0, 2026-10-20) depend on `soroban-sdk ^28`; the current SDK is 30.1.0, and OZ `main` pins 30.0.0 without a release [V crates.io dependencies API and OZ Cargo.toml, 2026-12-18].
- Root cause: the library release cycle lags the protocol upgrades.
- Rule: check crate dependency ranges, not just the latest version, before choosing a library. Using OZ means a git pin to a reviewed commit or staying on SDK 28; recorded in D-05.

### 2026-12-18: TypeScript 7 does not work with typescript-eslint yet
- What happened: TypeScript 7.1.2 is the npm latest, but typescript-eslint still needs the TypeScript 6 compiler API; Next.js now generates TS 7 with Biome and TS 6 with ESLint (commit db12087, 2026-12-16).
- Root cause: the native TypeScript compiler changed the API surface linters depend on.
- Rule: lint with Biome (D-04). Do not add typescript-eslint plugins to the web app or SDK.
