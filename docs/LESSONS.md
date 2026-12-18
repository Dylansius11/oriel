# Oriel: lessons

Read the headlines before you start work. Record real surprises only, newest first. Each entry: what happened, root cause with evidence, and the rule going forward. Update this file in the same commit as the behavior change it caused.

### 2026-12-18: Soroban `transfer` auth sub-invocations break across 5-second ledgers when per-second interest accrues
- What happened: during live testnet Gate G2 smoke testing, `@oriel/keeper` simulated `oriel_market.foreclose(1, liquidator)` cleanly, signed the recorded `liquidator` auth entry, and submitted tx `2f07a304...6b99`, which landed `FAILED` on ledger `6316800` with `Unauthorized function call for address <liquidator>` on `usdc.transfer(liquidator, market, 10125251608560)`.
- Root cause: `foreclose` computed `receipt.proceeds` from per-second accrued debt and called `stable.transfer(&liquidator, &market, &receipt.proceeds)`. Between simulation and ledger inclusion (1-2 ledgers, ~5-10s), interest ticked up by a few stroops, so the execution-ledger `transfer` amount no longer matched the exact `i128` argument embedded in the signed `SorobanAuthorizationEntry` sub-invocation.
- Rule: in `oriel-market` (`foreclose` and `execute_full_repay` / `repay_and_close`), check `stable.allowance(&payer, &self_addr) >= amount` first and use `stable.transfer_from(&self_addr, &payer, &self_addr, &amount)` when pre-approved (falling back to `transfer` only when no allowance is set). Because `oriel-account` explicitly permits `approve` on `stablecoin`, both liquidators and borrowers can approve a bounded USDC ceiling so the signed auth tree has constant arguments `(loan_id, actor)` and never drifts across ledgers.

### 2026-12-18: `soroban-sdk 30.1.0` `#[contracttype]` structs cannot embed `Option<CustomContractType>` under `testutils`
- What happened: `Loan { close_reason: Option<CloseReason> }` and `Health { nav: Option<NavReading> }` failed to compile under `cargo test` (`testutils`) with `ScVal: TryFrom<&Option<T>> is not satisfied`.
- Root cause: `stellar-xdr` implements `From<&Option<T>> for ScVal` only when `ScVal: From<T>` (infallible), while `#[contracttype]` generates `TryFrom<T> for ScVal` (fallible).
- Rule: inside `#[contracttype]` structs, represent optional custom enums by adding a `None` variant (`CloseReason::None`) and optional custom structs via an explicit wrapper enum (`MaybeNavReading::{None, Some(NavReading)}`); recorded as ABI `v0.1` in `OPEN-DECISIONS.md`.

### 2026-12-18: `__check_auth` contract error numbers live in RPC diagnostic events, not the top-level error string
- What happened: during live testnet Spike S2/S4, when `oriel-account::__check_auth` returned `Err(AccountError::LienActive)` (`#100`), `#102`, `#105`, or `#106`, Soroban RPC `simulateTransaction` returned top-level `error: "HostError: Error(Auth, InvalidAction)"`, while the exact numeric contract error (`Contract(#100)`, `#102`, `#105`, `#106`) appeared inside `simulateTransaction.events` (diagnostic events). Additionally, submitting a signed CAP-71 transfer using the recorded footprint WAS accepted onto testnet ledger `6315920` as a real `FAILED` transaction (`f2257902575ddd33012ace91fd8e95abffc4411770180c79c13348bb87c36ff3`).
- Root cause: the Soroban host wraps custom-account `__check_auth` contract errors as `Error(Auth, InvalidAction)` at the outer transaction level while emitting the inner contract error in the diagnostic event stream.
- Rule: `packages/sdk` refusal decoder MUST inspect `simulateTransaction.events` (decoded `DiagnosticEvent`s) in addition to the top-level error string to classify `#100`–`#118` refusals accurately; and `/proof` (`SC-08`) can link a real on-chain `FAILED` explorer receipt for the `LienActive` demo beat.

### 2026-12-18: Cross-contract `#[contractclient]` return types must match callee ABI exactly (even if ignored)
- What happened: in Spike S2, `spike-market`'s `AccountInterface::register_lien` declared return type `()` while `oriel-account::register_lien` returned `Lien`, causing a live VM trap (`Error(WasmVm, InvalidAction): UnreachableCodeReached`).
- Root cause: Soroban's generated client macro decodes the callee's return `Val` into the declared Rust return type and traps when a non-void `ScVal::Map` is decoded as `()`.
- Rule: every cross-contract `#[contractclient]` signature in `oriel-market` / `oriel-factory` MUST match the callee's exact return type (or `soroban_sdk::Val` for spike stand-ins), and always run WASM-level or live-testnet integration checks alongside unit tests.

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
