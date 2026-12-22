# Oriel: build plan

> Two lanes, one owner per path, explicit sync gates. Lane D = Dylan (product, frontend, wiring). Lane B = Bagas (contracts, backend).
> Feature ids F1 to F21 come from `docs/prd.md`; spike ids S1 to S9 and interfaces from `docs/technical/SMART-CONTRACT.md`; components and the SDK seam from `docs/technical/ARCHITECTURE.md`; setup from `docs/technical/INTEGRATIONS.md`; decisions D-xx and blockers B-xx from `docs/OPEN-DECISIONS.md`.
> Commands in this file are **planned, not run** until a box is ticked with evidence.

## TL;DR

- **Window:** build open since 2026-12-14 16:00 UTC; repo started 2026-12-18; official deadline **2026-12-29 20:00 UTC** (2026-12-30 03:00 WIB); we submit by **2026-12-29 08:00 UTC** [V `docs/HACKATHON.md`].
- **Riskiest first:** Bagas starts with spikes S1 to S4 (can a contract account hold and lock an allowlisted asset, release it to a liquidator, and be signed by a normal wallet). Everything else in Lane B waits on S1 to S3 (B-04).
- **Lanes run in parallel from day one:** Dylan builds the SDK in fixture mode against the interface v0 in SMART-CONTRACT.md, then the screens, and switches to live bindings at gate G2.
- **Tier 0 recorded by 2026-12-24 (G4), feature freeze 2026-12-27 (G5).** Tier 1 only after G4. Tier 2 only if Tier 1 is green.

## How to use this plan

- Work top to bottom inside your lane; respect the "after" column.
- Tick a box only with evidence (test output, tx hash, screenshot path) in the same commit, and note the evidence next to the box.
- A task's "done when" is the minimum bar, not a ceiling. Keep it practical; Dylan prefers light acceptance over ceremony.
- Never edit a path owned by the other lane. Need a change there? Ask the owner, or log it in `docs/OPEN-DECISIONS.md`.
- If a spike fails, take its fallback from SMART-CONTRACT.md and record the decision. Never silently shrink scope (D-03).

## Calendar

```mermaid
gantt
  title Oriel build calendar (UTC)
  dateFormat YYYY-MM-DD
  axisFormat %m-%d
  section Gates
  G0 interface v0 confirmed      :milestone, g0, 2026-12-19, 0d
  G1 spikes S1 to S4 reported    :milestone, g1, 2026-12-19, 0d
  G2 Tier 0 contracts on testnet :milestone, g2, 2026-12-22, 0d
  G3 never-cut flow end to end   :milestone, g3, 2026-12-23, 0d
  G4 Tier 0 recorded             :milestone, g4, 2026-12-24, 0d
  G5 feature freeze              :milestone, g5, 2026-12-27, 0d
  Submit                         :milestone, sub, 2026-12-29, 0d
  section Lane B (Bagas)
  Setup and spikes S1 to S4      :b1, 2026-12-18, 2d
  Contracts F1 to F8 with tests  :b2, 2026-12-19, 4d
  Scripts F10, deploy, keeper    :b3, 2026-12-21, 3d
  Tier 1 contracts F11 to F16    :b4, 2026-12-24, 3d
  section Lane D (Dylan)
  Remote, blockers, references   :d1, 2026-12-18, 1d
  Scaffold, SDK fixture mode     :d2, 2026-12-19, 2d
  Screens SC-00 to SC-08         :d3, 2026-12-20, 4d
  Live wiring and e2e            :d4, 2026-12-22, 3d
  Tier 1 UI, README, video       :d5, 2026-12-24, 4d
  section Both
  Buffer, final deploy, submit   :x1, 2026-12-28, 2d
```

## Gates

| Gate | Target date | Exit criteria | Who signs off |
| --- | --- | --- | --- |
| **G0** interface v0 | 2026-12-19 | Bagas confirms (or edits) function names, args, events and error numbers in SMART-CONTRACT.md and D-05; Dylan's SDK types compile against it | Bagas, then Dylan |
| **G1** spikes reported | 2026-12-19 | S1 to S4 results with evidence in OPEN-DECISIONS B-04; go or fallback chosen | Bagas, Dylan agrees |
| **G2** Tier 0 on testnet | 2026-12-22 | All Tier 0 contracts deployed; `deployments/testnet.json` and `packages/contracts-client/` committed | Bagas |
| **G3** never-cut flow | 2026-12-23 | Connect, Move in, borrow, `LienActive`, `UnknownIssuer`, mark-down, foreclose, receipt, repay and close all work from the browser on testnet | Both |
| **G4** Tier 0 recorded | 2026-12-24 | Demo script run end to end with receipts; screen recording saved | Both |
| **G5** feature freeze | 2026-12-27 | Only fixes, README, proof page, video and fresh-clone test after this | Dylan |

## Phase 0: foundation (2026-12-18)

- [x] Repo, ignore rules, hub settings (`AGENTS.md`), README stub.
- [x] `docs/HACKATHON.md`, `docs/research/FINDINGS.md`, `docs/prd.md` (draft for scope lock).
- [x] `docs/OPEN-DECISIONS.md` with D-01 to D-13 and B-01 to B-06.
- [x] Frontend stack locked by Dylan (D-04).
- [x] Technical specs: `docs/technical/ARCHITECTURE.md`, `SMART-CONTRACT.md`, `INTEGRATIONS.md` (draft for Bagas).
- [x] Project skills installed and committed, `skills-lock.json`.
- [x] `CLAUDE.md` shared working guide.
- [x] First prior-art refresh and name check (FINDINGS section 11; name decision is B-03).
- [x] Dylan locks PRD scope (2026-12-19).

## Lane B: Bagas (contracts, scripts, keeper)

Owned paths: `contracts/`, `scripts/`, `deployments/`, `packages/contracts-client/`, `services/keeper/`, `services/relayer/` (D-07), `docs/technical/SMART-CONTRACT.md`, Cargo workspace root files.

### B1. Setup and spikes (first, 2026-12-18 to 2026-12-19)

| | Id | Task | After | Done when |
| --- | --- | --- | --- | --- |
| [x] | LB-01 | Toolchain and testnet identities per INTEGRATIONS.md (Rust, `wasm32v1-none` target, Stellar CLI 30.1.0, funded testnet keys kept outside the repo) | | [V 2026-12-18] Windows x86_64 GNU (`rustc 1.100.1`, `cargo 1.100.1`, `wasm32v1-none`, `stellar 30.1.0 (91ab0ef30c)` SHA256 verified); RPC/Horizon testnet protocol 30 healthy; 7 CLI keys in `~/.config/stellar` funded 10,000 XLM each via Friendbot |
| [x] | LB-02 | **S1** contract address holds an allowlisted asset; issuer authorizes an address before deployment | LB-01 | [V 2026-12-18] PASS: `ORSH` SAC `CAN35HV6...DXWR`, preauth ledger `6315902` (`586830b5...513f`) < deploy ledger `6315911` (`596b5b8f...d682`), move-in `15000000000000` (`eb8f517c...0ef`), unapproved LP refused (`deployments/spike-s1-s4.json`) |
| [x] | LB-03 | **S2** account `__check_auth` refuses a transfer of that asset with our error; cross-contract read works | LB-02 | [V 2026-12-18] PASS: unpledged transfer `5174b30d...38b`; non-stable `approve` `#102`; direct & nested pledged transfer refused `#100` (direct submit landed `FAILED` ledger `6315920` `f2257902...ff3`); cross-contract read probe landed `SUCCESS` `1d242381...867` |
| [x] | LB-04 | **S3** account releases its own shares to a liquidator while S2 blocks everyone else | LB-03 | [V 2026-12-18] PASS: wrong market `#103`, spoofed market enforcing `Error(Auth, InvalidAction)`, frozen liquidator `#117` rollback, market foreclose `e8a587a7...5e92` (sold `5000000000000`, residual `9999000000000`, lien cleared), post-foreclose move-out `e29a4032...2ae7` |
| [ ] | LB-05 | **S4** a standard wallet (Freighter) signs for the account through CAP-71 delegated auth; passkey path noted for Tier 1 | LB-01 | [V 2026-12-18] Contract CAP-71 side PASSED (`c98f46b0...c50`, wrong delegate `#105`, no delegates `#106`, expired refused). **Browser result 2026-12-20 [V]: wallet refuses.** Freighter/Varial 5.41.1 to 5.54.0 will not sign an entry bound to the account C-address (popup shows a different-account warning, no Approve). S4 is closed as a no-go for the browser wallet path; replaced by LB-35 `owner_call` (D-15) |
| [x] | LB-06 | Decide D-05 and D-06, confirm interface v0 (G0), log spike results (G1) | LB-02 to LB-05 | [V 2026-12-18] OPEN-DECISIONS updated (`D-05` Option B, `D-06` TS+Cargo, `B-04`/`B-05` resolved); SMART-CONTRACT promoted to v0 with S1–S3 + S4 contract evidence |

**If S1 fails:** use our own Soroban fund-share token with the same authorization semantics (loses real-flag realism, keeps the mechanism). **If S2 and its fallback fail:** stop and revisit the design with Dylan before writing more contract code. Details in SMART-CONTRACT.md spike section.

### B2. Tier 0 contracts (2026-12-19 to 2026-12-22)

| | Id | Task | Feature | After | Done when |
| --- | --- | --- | --- | --- | --- |
| [x] | LB-10 | Cargo workspace, shared error ranges and types, CI job for `cargo test` | all | LB-06 | [V 2026-12-18] `contracts/Cargo.toml` (6 crates, `soroban-sdk = "=30.1.0"`), `.github/workflows/contracts-ci.yml`, `cargo test --workspace --lib --locked` green (14/14) |
| [x] | LB-11 | `nav-feed`: publisher, step limit with override, staleness | F5 | LB-10 | [V 2026-12-18] `nav_feed.wasm` (4,714 B), `nav-feed::tests::publisher_and_steps` green (`NotPublisher`, `StepTooLarge`, override, age, clock regression) |
| [x] | LB-12 | `oriel-account`: delegated signer, lien storage, default-deny policy, market-only functions | F1 | LB-10 | [V 2026-12-18] `oriel_account.wasm` (12,577 B), 6/6 unit tests green (`LienActive`, `AccountLocked`, `ApprovalDisabled`, `NotMarket`, `LienExceedsBalance`, `CollateralFrozen`, zero-collateral clawback) |
| [x] | LB-13 | `oriel-factory`: deterministic address, idempotent deploy, `is_oriel_account` | F2 | LB-12 | [V 2026-12-18] `oriel_factory.wasm` (4,141 B), off-chain salt formula == `address_of` verified in unit test & live testnet S1 |
| [x] | LB-14 | `oriel-market` registry and pool: asset config, issuer pinning, deposits, withdrawals, interest index, reserves | F4, F6 | LB-11 | [V 2026-12-18] `registry_issuer_pinning_and_pool_book` + `accounting_fuzz` (12 seeds x 35 steps) green (`UnknownIssuer`, `AssetDisabled`, `PoolCashLow`, kink 680 bps / 100% 1880 bps, INV-4 conservation) |
| [x] | LB-15 | `oriel-market` loans: open, borrow more, add and release collateral, repay, close | F7 | LB-12, LB-14 | [V 2026-12-18] `worked_example_full_lifecycle_and_foreclosure` & `adjustments_repay_and_close_and_stale_or_frozen_exit` green (exact 60s/120s debt & LTV match to `10^-7`, `OverMaxLtv`, `NavStale`, `PayoffChanged`) |
| [x] | LB-16 | `oriel-market` foreclosure and bad debt | F8 | LB-15 | [V 2026-12-18] `oriel_market.wasm` (42,964 B), `worked_example` (`1,136,684.1096626` sold / `63,315.8903374` residual), `bad_debt_waterfall_and_zero_collateral_foreclosure`, and 400-case `foreclosure_math_fuzz` green |

### B3. Scripts, deployment and keeper (2026-12-21 to 2026-12-23)

| | Id | Task | Feature | After | Done when |
| --- | --- | --- | --- | --- | --- |
| [x] | LB-20 | Test assets: simulated fund share (auth required, revocable, clawback) with its SAC, lookalike token, test USDC per S6 | F10 | LB-02 | [V 2026-12-18] `ORSH` canonical SAC `CAN35HV6...DXWR` (`AUTH_REQUIRED|REVOCABLE|CLAWBACK`), lookalike `ORSH` `CDGD5H24...2GVQ`, simulated `USDC` SAC `CCZYXQNI...6FEL` (S6 fallback per `INTEGRATIONS.md 3.7`); all listed in `deployments/testnet.json` |
| [x] | LB-21 | Deploy script: all contracts, init, allowlist liquidator, write `deployments/testnet.json`, regenerate `packages/contracts-client/` | F10 | LB-16, LB-20 | [V 2026-12-18] **G2 PASS**: `scripts/deploy.ps1` (+ `deploy.sh`) deployed `nav-feed` `CCG5FE7D...6ND4`, `oriel-factory` `CBICM4PI...PS75`, `oriel-market` `CCSF5EYL...ZFCO`, uploaded `oriel-account` WASM `5d67ef01...4be6`, wrote `deployments/testnet.json`, generated 4 TS binding pkgs in `packages/contracts-client/` |
| [x] | LB-22 | Seed and demo script: seed pool, demo accounts, full never-cut sequence including refusals, writes receipts for the proof page | F10 | LB-21 | [V 2026-12-18] `scripts/seed-and-demo.ps1` (+ `seed.sh`) executed all 10 beats live on testnet (`deployments/testnet-demo-receipts.json`): LP deposit `4ffb7de6...`, preauth `246b2056...` < deploy `1ef675b7...`, move-in `2a4d5900...`, lookalike `#300`, CAP-71 `open_loan` `d2734c88...`, `LienActive` `#100` landed FAILED `2fc56e78...`, NAV `0.9550` `d91b607f...`, `StepTooLarge` `#401`, NAV `0.9000` `3f3ca7db...`, keeper foreclose `62104b05...`, residual move-out `0b17e085...` |
| [x] | LB-23 | Demo actor keys and server-side helpers for D-09 (issuer, liquidator, keeper) | F10 | LB-21 | [V 2026-12-18] `scripts/export-demo-env.ps1` writes gitignored `.env.local` with `ORIEL_DEMO_OPERATOR_TOKEN` + isolated actor keys; `services/keeper/src/demo-actors.ts` exports gated `authorizeHolder`, `markNav`, `forecloseLoan` (3/3 unit tests green) |
| [x] | LB-24 | `services/keeper`: watch loans, foreclose when allowed (and Tier 1 rescue) | F8 | LB-21 | [V 2026-12-18] `@oriel/keeper` read-only inspect (no secrets) detected Loan #1 `eligible_dry_run` (`ltvBps=9282`) and live `--once --execute` foreclosed Loan #1 on ledger `6316900` (`62104b05...732d`, sold `1,159,822.5526585`, residual `40,177.4473415`, `bad_debt=0`, lien cleared) |

### B4. Tier 1 contracts (can start now; G2 is done, so Dylan's G3 and G4 do not block contract work)

Order follows the cut order in reverse priority: F11 first. Bagas may run these in parallel with Dylan's screens. Anything that changes the interface goes in the Interface Change Log in `docs/technical/SMART-CONTRACT.md` and in a message to Dylan first.

| | Id | Task | Feature | After | Done when |
| --- | --- | --- | --- | --- | --- |
| [x] | LB-30 | Autopilot Protect: rescue policy, buffer, helper scope, market rescue checks | F11 | G2 | [V 2026-12-20] Unit tests green (`#110`, `#115`, rescue at 8747 bps) + live testnet proof on `v0.3` (`deployments/testnet-tier1-receipts.json`): `SetAutopilotPolicy` (`bdc9...e5ff` ledger `6349565`), `ProtectedBalance #115` refusal simulation, `owner_call(RepayAndClose)` (`f3a0...d1cb` ledger `6349568`) |
| [x] | LB-31 | Strategy adapter and safe strategy (S8 first) | F12 | LB-30 | [V 2026-12-20] Unit tests green (5% S8 yield, `#501`, delisted exit) + live testnet proof (`deployments/testnet-tier1-receipts.json`): `safe-strategy` `CC5L...76T3`, `SetStrategyCap` (`468c...a5e1`), `StrategyDeposit` (`92b0...6827`), partial & full exit (`ab79...2834`, `ace2...2aaa` ledgers `6349555`–`6349558`) |
| [x] | LB-32 | Passkey signer and relayer (S7 first) | F13 | G2 | [V 2026-12-20] Unit tests + `@oriel/relayer` (2/2) + **live testnet Protocol 30 proof** (`deployments/testnet-tier1-receipts.json`): `SetPasskey` 65B P-256 (`eabb...0367` ledger `6349559`) + WebAuthn `secp256r1_verify` `send_stable` sponsored via `@oriel/relayer` Fee-Bump (`outer=2d0d...838a`, `inner=b3a0...859f`, ledger `6349560`, `SUCCESS`) |
| [x] | LB-33 | Free surplus accounting | F14 | G2 | [V 2026-12-20] Unit tests green (`#104`, `#117`) + **live testnet proof** (`deployments/testnet-tier1-receipts.json`): `owner_call(WithdrawFree)` moved exact 300k ORSH free surplus to Carol (`77ec...d093` ledger `6349567`) while 1.2M lien remained active |
| [x] | LB-34 | Guardian veto (S5 first) | F16 | G2 | [V 2026-12-20] Unit tests green (`#113`, `#114`) + **live testnet Protocol 30 Post-Quantum FIPS 204 ML-DSA-44 proof** (`deployments/testnet-tier1-receipts.json`): `SetGuardian` 1,312B pubkey (`5a26...b048` ledger `6349561`), `QueuePayment` (`3dfc...cb47` ledger `6349562`), early execute refused `#114`, live `cancel_payment` verified by `ml_dsa_44_verify` with 2,420B signature (`b89c...d67a` ledger `6349563`, status `Cancelled`) |
| [x] | LB-35 | **`owner_call` on `oriel-account`** (D-15 revised): owner signs one ordinary transaction, the account guards the lien inside the function and invokes the market as itself | F1, F7, F13 | LB-30 to LB-34 | [V 2026-12-20] Implemented non-reentrant `owner_call(OwnerCall)` (19 typed variants, deny-by-default) + `*_by_account` & `loan_debt` on `oriel-market`/`safe-strategy` + `__check_auth` blocklist for `*_by_account` + permissionless `get_or_deploy`; `22/22` Rust tests green (real `SourceAccount` auth + nested mismatch rejection); 1x clean testnet redeploy (`deployments/testnet-owner-call.json`, `oriel-market` `CBM7...WK4H`, `oriel-factory` `CBYJ...ATIE`, `safe-strategy` `CC5L...76T3`, account WASM `254d...99f7`); live `owner_call(OpenLoan)` landed (`b10b...6877` ledger `6349326`), raw `LienActive #100` simulation saved (`deployments/owner-call-lien-active-simulation.json`, ledger `6349327`), Loan #2 (`f9b0...26f0`) & Loan #3 (`c3e9...17f1`) open, Dylan OrielAccount `CDMZ...2IRP` deployed & funded 1.5M ORSH; `packages/contracts-client/` regenerated (`deployments/testnet.json` kept at G2 until LD-15 flips `fixtures.ts`) |
| [x] | LB-36 | Security review of the Tier 1 and `owner_call` diff before any deploy | F1, F7, F13 | LB-35 | Closed by the founder on 2026-12-21: Bagas's own review is accepted and no further review is commissioned. Scope and findings are in `docs/technical/OWNER-CALL-SPEC.md` section 8 (non-reentrancy, `__check_auth` `*_by_account` blocklist `#116`, `TransferAsset` market-target guard, exact `authorize_as_current_contract` args, `#100`/`#101`/`#102`/`#115` parity, WebAuthn and ML-DSA-44 domain separation, residual pre-existing USDC allowance note). Wording rule for the README, pitch and demo: say "reviewed by the contract author", never "independently audited" |

### B5. Tier 2 (only if Tier 1 is green; reverse cut order)

| | Id | Task | Feature | Done when |
| --- | --- | --- | --- | --- |
| [x] | LB-40 | Touchstone price guard and exploit replay | F19 | [V 2026-12-20] `contracts/touchstone-guard` (`3/3` unit tests green, WASM `11,205 B`) + **live testnet proof** (`deployments/testnet-tier2-receipts.json`): `CB7K...DG5J`, two-pool replay refuses thin pool (`DepthTooThin #600`) & manipulated deep pool (`OutsideNavBand #601`), real Ed25519-signed quote passes (`9b04...fbf6` ledger `6349902`, `deviation_bps=50`) |
| [x] | LB-41 | Zenex strategy (S9 first) and best-earn agent support | F18 | [V 2026-12-20] `contracts/strategies/zenex-strategy` (`StrategyAdapter` ABI, `risk_label=Hedge`, `rank_best_earn` allowlist-only ranking, WASM `12,040 B`) + **live testnet proof** (`deployments/testnet-tier2-receipts.json`): `CCES...WU4O`, `rank_best_earn` ranks Zenex `850 bps Hedge` over Safe `500 bps Safe`, live Carol deposit (`8ea9...9702`) & full withdraw (`f453...835c`) |
| [x] | LB-42 | Clawback Clock `issuer-gate` | F20 | [V 2026-12-20] `contracts/issuer-gate` (`3/3` unit tests green, mandatory 24h `86,400 s` timelock, WASM `12,566 B`) + **live testnet Protocol 30 proof** (`deployments/testnet-tier2-receipts.json`): `CCBT...W5HB` (admin of `CLWK3` SAC `CDNQ...W3EP`), early execute refused `DelayNotElapsed #701`, **live 2-of-3 committee + FIPS 204 ML-DSA-44 (1,312B pk / 2,420B sig) `emergency_execute` froze target** (`06d0...c514`, `authorized=false`) |
| [x] | LB-43 | Route: payee limits and auto-repay | F17 | [V 2026-12-20] `contracts/oriel-route` (allowlist/cap/expiry + permissionless `sweep_repay`, WASM `10,407 B`) + **live testnet proof** (`deployments/testnet-tier2-receipts.json`): `CAVH...3YAG`, allowlisted `pay` (`5dd0...a70c`), over-cap refused `CapExceeded #803`, **permissionless `sweep_repay` by third-party `sponsor` swept 750 USDC into live `oriel-market::repay`** (`8292...8917` ledger `6349943`), temp loan #5 closed cleanly (`a5c0...438e`) |
| [x] | LB-44 | Sealed-bid liquidator auction | F21 | [V 2026-12-20] `contracts/oriel-auction` (`2/2` unit tests green, SHA-256 commit/reveal + atomic outbid refund + 100% surplus to owner, WASM `13,604 B`) + **live testnet proof** (`deployments/testnet-tier2-receipts.json`): `CCE3...G6Q3`, 2 sealed commits (`23aa...87fc`, `b63d...c5b0`), 2 reveals (`a0be...4680`, `cc46...989a`), **permissionless `settle_auction` (`5c44...6122` ledger `6349963`) paid 100 USDC debt + 20 USDC surplus directly to owner** |

## Lane D: Dylan (product, frontend, wiring)

Owned paths: `docs/prd.md`, `docs/HACKATHON.md`, `docs/research/`, `docs/screens/` (later), `apps/web/`, `packages/sdk/`, `services/agent/` (D-07), pnpm workspace root files.

### D1. Founder actions (2026-12-18)

| | Id | Task | Done when |
| --- | --- | --- | --- |
| [x] | LD-01 | Lock PRD scope | Status line in `docs/prd.md` says locked, with date (2026-12-19) |
| [x] | LD-02 | Create the GitHub repo, add `origin`, invite Bagas (B-06) | [V 2026-12-18] Bagas cloned and pushed |
| [ ] | LD-03 | Close B-01 (Bagas's age), B-02 (payee), B-03 (name check) | B-01 confirmed by Bagas (22) and recorded 2026-12-19; B-02 and B-03 still open (B-03 lean: display name "Oriel Protocol", repo and packages stay `oriel`) |
| [x] | LD-04 | Design direction: references (galleries, X through the relay, research worker), 2 or 3 directions, Dylan picks one, then the contract pack in `docs/screens/`: design tokens, a screen spec per screen SC-00 to SC-08 (including the custom Connect sheet) and the motion spec | Pack exists and Dylan approved it; founder brief is in D-14. **Done 2026-12-19:** "Renaissance Ledger" from Dylan's reference video; `docs/screens/` holds tokens, landing, app and motion specs |
| [x] | LD-05 | Asset plan and generated assets: copy-ready prompts (hero, textures, OG image, empty states, badges); Dylan generates with his image generator and saves files under `apps/web/public/` | Every asset in the plan exists, optimised. **Done 2026-12-19:** 18 paintings (A01 to A18) in `apps/web/public/art/` as WebP, 4.5 MB; prompts and raw files stay local by Dylan's choice |

### D2. Workspace and SDK (2026-12-19 to 2026-12-20)

| | Id | Task | Feature | After | Done when |
| --- | --- | --- | --- | --- | --- |
| [x] | LD-10 | Scaffold pnpm workspace, `apps/web` (locked stack D-04), `packages/sdk`, Biome, Vitest | F9 | D-04 | `pnpm install`, `pnpm build`, `pnpm test` green on an empty app. **Done 2026-12-19** [V, local re-run by the lead]; web CI not yet run on GitHub |
| [x] | LD-11 | SDK types and fixture mode from interface v0 (labelled, never shown as live) | F9 | G0 draft | SDK functions return fixture data; refusal decoder maps every error number in SMART-CONTRACT. **Done 2026-12-19** [V, 24 SDK tests; decoder checked on real `NavMissing #402` simulation XDR] |
| [ ] | LD-12 | Wallet connection (Stellar Wallets Kit, Freighter first) and deterministic Oriel address | F2, F9 | LD-10 | Connect, disconnect, network check; address matches factory formula. **Headless adapter done 2026-12-19** (address matched the live factory for Alice [V]); browser connect proof pending with LD-14 |
| [x] | LD-13 | Pair with Bagas on S4 (browser signs a CAP-71 delegated auth entry) | F1 | LB-05 | **Closed 2026-12-20 as no-go [V]:** no browser pairing needed. Release source of Freighter #2838 and Varial 5.54.0 shows the signature cannot be obtained; `@oriel/sdk/delegated` and the dev-only `/s4-harness` document the CAP-71 path. Replaced by LD-15 |
| [ ] | LD-14 | Custom Connect sheet: our own UI over Stellar Wallets Kit (no built-in modal), auto-reconnect, network guard, friendly errors (D-15) | F2, F9 | LD-12, LD-04 | Connect and sign in two taps with any Stellar wallet through `signTransaction` (D-15 revised, no wallet carries a "cannot authorize Oriel" note once `owner_call` lands); rejection, locked and missing-wallet states handled. **UI built 2026-12-19** over `@oriel/sdk/wallet` as a centred modal; real wallet connect not yet tried |
| [x] | LD-15 | Owner actions through `owner_call` and `signTransaction` in `@oriel/sdk` and the app (spec `docs/technical/OWNER-CALL-SPEC.md` section 7) | F1, F2, F7 | LB-35 | [V] SDK builders, signing check and bounded submit; v0.3 manifest is the SDK default; Borrow, Repay and Move out go through a review sheet (`be914bc`). **Browser proof 2026-12-21, signed by Bagas with Varial:** OpenLoan `e15327580f408297c1c9e02cd8d26b44b8d9a93339cf476f47c61575ff74ad81` (ledger 6367315) and Repay `2f9f1098707b31dd0b3a660d0098b4e1da9418a0d9ec417ca40a885c89b6e356` (ledger 6367351). Remaining live-mode gaps moved to wave W1; promoting `testnet-owner-call.json` to `testnet.json` moved to W5 |

### D3. Screens on fixtures (2026-12-20 to 2026-12-23)

Build every state (empty, loading, error, success) and check 375, 768 and 1440 px. Signature budget and UX rules: `docs/prd.md` section 4.

| | Id | Task | Screen | Feature | Done when |
| --- | --- | --- | --- | --- | --- |
| [x] | LD-20 | Landing with real vs simulated table | SC-00 | F9 | Story readable in 10 seconds. **Done 2026-12-19** on receipts data; simulated items carry badges and the full real vs simulated table sits on SC-08, linked from the landing |
| [ ] | LD-21 | Connect and Move in (deploy folded in, testnet setup card) | SC-01 | F2, F3 | Move in in one prompt on fixtures. **Screen built 2026-12-19** on fixtures; the one-prompt Move in needs a real wallet (LD-14) |
| [x] | LD-22 | Borrow with live summary | SC-02 | F7 | Max borrow, rate, LTV, liquidation NAV shown; refusals decoded. **Done 2026-12-19** on fixtures |
| [x] | LD-23 | Loan detail, actions, receipts, refusal demo buttons | SC-03 | F1, F4, F7, F8 | `LienActive` and `UnknownIssuer` render with reason and hash slot. **Done 2026-12-19** on fixtures |
| [ ] | LD-24 | Earn for lenders | SC-05 | F6 | Deposit and withdraw flows. **Screen built 2026-12-19**; pool state per beat reconciled with the loan in the SDK 2026-12-20 (B04: 1,000,000 USDC borrowed, 50 percent utilization); revamp v2 screen in progress |
| [ ] | LD-25 | Issuer console and keeper (server demo routes, D-09) | SC-07, SC-06 | F5, F8 | Routes refuse unless testnet and demo mode; no secret in client bundle. **Server routes and `@oriel/sdk/demo` done 2026-12-20** (11 mocked route tests, bundle scan clean, nothing submitted); Demo Console UI in revamp v2; live NAV and foreclose run needs owner approval and a fresh open loan |
| [x] | LD-26 | Proof page from `deployments/testnet.json` and receipts | SC-08 | F9, F10 | Every ID and hash links to the explorer. **Done 2026-12-19** |

### D4. Live wiring and proof (2026-12-22 to 2026-12-24)

| | Id | Task | After | Done when |
| --- | --- | --- | --- | --- |
| [ ] | LD-30 | Switch SDK from fixtures to `packages/contracts-client` + `deployments/testnet.json` | G2 | Same screens on live testnet data; fixture badge gone |
| [ ] | LD-31 | Never-cut flow from the browser (**G3**) | LD-30, LB-22 | Every beat in PRD section 8 works on testnet |
| [ ] | LD-32 | Playwright e2e of the never-cut flow against testnet (or fixtures where a wallet prompt cannot be automated, labelled) | LD-31 | Test run log saved |
| [ ] | LD-33 | Record Tier 0 run (**G4**) | LD-31 | Recording saved; hashes on SC-08 |

### D5. Tier 1 surfaces (after G4)

| | Id | Task | Feature | After |
| --- | --- | --- | --- | --- |
| [ ] | LD-40 | Autopilot: arm Protect, buffer, rescue log; Earn router limits ("Safe only" or "Allow higher risk") and simulated strategy ranking. Screens (Protect, Earn, offer in Borrow) and the bot in `services/keeper` are built and tested; no rescue or strategy move has landed on testnet yet | F11, F12, F18 | LB-30, LB-31, OpenSpec `live-autopilot-and-demo-ops` |
| [ ] | LD-41 | Passkey login and sponsored fees in the UI. **On hold: waits for Dylan's confirmation** | F13 | LB-32 |
| [ ] | LD-42 | Agent tools as one MCP server reached by URL; prepares transactions, never holds a key. **Later, by Dylan 2026-12-22** | F15 | LD-30 |
| [ ] | LD-43 | Guardian on the Protect screen (set, queue, cancel): built. Free surplus display: not built. The screen states that a Guardian can be removed while no loan or queue exists | F16, F14 | LB-33, LB-34 |
| [ ] | LD-44 | Proof screen: Touchstone price check against the live contract, Clawback Clock, other Tier 2 receipts. Built; the price check answers live on the hosted site (2026-12-22); the Clawback actions wait for OpenSpec task 4.3 | F16, F19, F20 | LB-40, LB-42 |
| [ ] | LD-45 | Route on the Pay screen: every wallet creates its own Route, links its loan with a share, allows payees with a total limit and end date, pays, sees refusals, and pays the loan from new USDC. SDK proven live, screen built; open: one run signed in a browser wallet | F17 | LB-43 |

The sealed-bid Auction (F21) UI is on hold until Dylan confirms. Routing into real venues (Blend, DeFindex) is roadmap only: their testnet USDC is a different token from ours.

### D6. Delivery waves (approved by Dylan, 2026-12-22)

| | Wave | Contents | Who | Done when |
| --- | --- | --- | --- | --- |
| [x] | W1 | Live balances and loan discovery, full repay, Move in with test funds, Earn deposit and withdraw, borrow more | Sol, agy | An empty wallet can move in, borrow, refresh, repay in full, move out and lend |
| [ ] | W2 | LD-40. Screens and bot are built; the live rescue needs Dylan's approval because it moves the testnet NAV | Sol (bot), Sonnet, Bagas (review) | One unattended rescue and one unattended strategy move landed on testnet |
| [x] | W3 | LD-44, LD-43. Screen, SDK and server route are built; on the hosted site the contract refused the thin pool (`DepthTooThin #600`) on screen, 2026-12-22 | Sol, agy, Bagas (key, state) | A manipulated price is refused by the contract live on screen |
| [ ] | W4 | LD-45. No demo state from Bagas is needed: each wallet deploys its own Route. SDK proven live, screen built | Sol, Sonnet | A payment, a refusal and a sweep are visible, signed in a browser wallet |
| [ ] | W5 | Hosting is live at https://oriel-protocol.vercel.app. Open: manifest promotion, full wallet test, final README, video, public repo, submission | Dylan, lead | Submitted on DoraHacks |

Feature freeze is 2026-12-27. If time runs short, cut in this order: LD-42, W4, the Earn router part of LD-40. W1 and the submission are never cut.

**W1 proof [V 2026-12-22].** A fresh throwaway wallet ran the whole path on testnet through the app's own onboarding API and the public SDK builders, signed by a local key: loan #7 opened with 120,000 ORSH pledged and 50,000 test USDC drawn, repaid in full (`Repaid`, debt 0, no lien), and every share returned to the wallet. All 12 transactions are confirmed on Horizon.

| Step | Ledger | Transaction |
| --- | --- | --- |
| Wallet funded | 6379696 | `16d625a7613cad779a542fa5de2fae6458a380d77ca4ac40cf07ddb1764440b0` |
| Oriel account deployed | 6379697 | `38235dd14b2e70337b5f3eaf7346e76a47b0eba80ada5d48ab5c404457394f9e` |
| Oriel account authorized | 6379698 | `3b3833e86d5e4aea5c13aa1b17dc56994896762611cf04b3b2b6b9f2917578cf` |
| Trustlines | 6379700 | `075f722f44e0c40f7692122291e764d4a7888690ef4a473cbb021b6d0e707668` |
| Account USDC granted | 6379702 | `278aa5bc32be4a255b379b0c4e450ff737d548f7045c2733745f9ff93c00f9e4` |
| Wallet ORSH and USDC granted | 6379703 | `047d917a7a4b36ef22cdcd4704942f18d0d05ae6b67241d98eb9918146f99d5b` |
| Move in | 6379705 | `c4048000bfa96e1e6e148d00d8b83b98b4ab259562475ff526ec9ca3e70c3581` |
| Borrow | 6379707 | `905490f17f558c8b4d3f6d1a4f8aab620abe5a7c8522810fd45543ec8e93ed96` |
| Repay in full | 6379709 | `ce9abd6fc3f920676a8fd0acbbd7ff98bc6a67a2dd785a69913df66d0ba2b54c` |
| Move out | 6379711 | `f7cb7f10501584c90da6a3c4c8826d9be9a79e767f4f8177664fd9aeb91c867d` |
| Earn deposit | 6379713 | `8b47881a40b53bb1e9e47868c416d6e03930ee74c4acd33b987b3de33ba6fdfa` |
| Earn withdraw | 6379715 | `3f46e57b82a037568de778764c96c9fb423f7c2b8b2e48ea9c887eeae32c5527` |

Not covered by this run: signing from a browser wallet for these new steps, and Borrow more. Both belong to Dylan's full wallet test in W5.

**W4 proof [V 2026-12-22].** A second throwaway wallet used only the SDK builders to create its own Route `CBPFI6WLSFMXZLYILELG3ZWPRHYCDSZOHLVNJX2DR2MBXLSJB4GVLYCU` and link loan #8 with a 50% share. All 17 transactions of the run are confirmed on Horizon. The loan was repaid in full afterwards and the shares returned to the wallet.

| Step | Result | Ledger | Transaction |
| --- | --- | --- | --- |
| Create the Route | address as computed before signing | 6380081 | `fe790c2cdac3bf552c0ef05aa6a9630552324e98ddb258e4276ddf426e0073f2` |
| Link the loan, 50% | stored | 6380083 | `c834dfd1a2479cfd963b6ce01a4a8fa84c06a2e7a8175fa8cddf174c116dad75` |
| Allow a payee, total limit 5 | stored | 6380086 | `add3c53fb194333ddf22096a198331ee3a7573ade3943b0a9b8e93374cbff399` |
| 10 test USDC in | Route holds 10 | 6380088 | `4e755f6488618ec72259f0388f151bfb2b60f04b5b1942de43e4e90085f154a8` |
| Sweep to the loan | 5 repaid, debt 100.25 to 95.25 | 6380091 | `6fac17a21d76a8dffe2b9e16e05d435c62b4aedbf0f3891576e5a24fc9b11845` |
| Pay the payee 2 | landed | 6380094 | `3aef9094ec8ca72bed0f040be3aceb94dea3a64b7e25473270c185ca387538d4` |
| Pay 4 more | refused, `CapExceeded` #803, free simulation | 6380095 | none |
| Pay an unlisted address | refused, `PayeeNotAllowed` #801, free simulation | 6380095 | none |
| Take the rest back | own wallet allowed, then paid 3 | 6380101 | `6fca975c44bb630da02979088b8cdc94968f5da6cad989295abdca9594431add` |

## Shared tasks

| | Id | Task | Owner | When | Done when |
| --- | --- | --- | --- | --- | --- |
| [ ] | SH-01 | Interface handshake review (G0) | Bagas leads, Dylan reviews | 2026-12-19 | SDK compiles against the confirmed interface |
| [ ] | SH-02 | Daily 15-minute sync: gates, blockers, interface changes | Both | Daily | Notes in OPEN-DECISIONS if anything changed |
| [x] | SH-03 | Security self-review against ARCHITECTURE security model and SMART-CONTRACT bypass analysis | Bagas leads | Before G5 | [V 2026-12-21] Author self-review completed across `v0.3` core + `owner_call` + Tier 1/2 contracts, D-09 demo routes, `services/keeper`, and `services/relayer`; documented in `docs/technical/SH-03-SECURITY-SELF-REVIEW.md` (reviewed by the contract author, not an independent audit) |
| [ ] | SH-04 | Final deploy with frozen contract IDs | Bagas | 2026-12-28 | `deployments/testnet.json` final; proof page updated |
| [ ] | SH-05 | Fresh clone on a clean machine, one-command run | Dylan | 2026-12-27 to 2026-12-28 | Log saved, fixes merged |
| [ ] | SH-06 | Full README (what, who for, run, contract IDs, hashes, real vs simulated) and 2 to 3 minute video | Dylan | 2026-12-27 to 2026-12-28 | README matches the proof page |
| [ ] | SH-07 | Prior-art and "we found no Stellar product that" re-check | Dylan | 2026-12-28 | FINDINGS updated |
| [ ] | SH-08 | DoraHacks BUIDL submission | Dylan only | By 2026-12-29 08:00 UTC | Confirmation screenshot |

## Interface handshake (prevents overlap)

1. Bagas owns the contract interface in `docs/technical/SMART-CONTRACT.md`. Dylan codes against it before contracts exist.
2. Bagas's deploy script writes `deployments/testnet.json` and regenerates `packages/contracts-client/`. Dylan never edits either.
3. Dylan's `packages/sdk/` wraps the bindings; `apps/web` imports only the SDK. Fixture mode is labelled and never shown as live.
4. Interface change: Bagas updates SMART-CONTRACT.md and the bindings in one commit and logs it in the OPEN-DECISIONS interface change log; Dylan adapts the SDK.

## Traceability (Tier 0)

| Feature | Lane B tasks | Lane D tasks | Proof in tests | Demo beat | Screens |
| --- | --- | --- | --- | --- | --- |
| F1 account and lien policy | LB-03, LB-05, LB-12 | LD-13, LD-23 | Deny-rule unit tests | `LienActive` refusal | SC-01, SC-03 |
| F2 factory | LB-13 | LD-12, LD-21 | Address equality test | Account appears on connect | SC-01 |
| F3 Move in and out | LB-02, LB-20 | LD-21 | Transfer tests | Move-in tx | SC-01, SC-03 |
| F4 registry and issuer pinning | LB-14, LB-20 | LD-22, LD-23 | `UnknownIssuer` test | Lookalike refusal | SC-02, SC-03 |
| F5 NAV feed | LB-11 | LD-25 | Step limit and staleness tests | Mark-downs | SC-02, SC-07 |
| F6 pool | LB-14 | LD-24 | Pool property test | Liquidity on SC-05 | SC-05 |
| F7 loans | LB-15 | LD-22, LD-23 | Worked example test | Borrow 1,000,000 | SC-02, SC-03 |
| F8 foreclosure | LB-04, LB-16, LB-24 | LD-25 | Foreclosure math tests | Foreclose and receipt | SC-03, SC-06 |
| F9 web app | | LD-10 to LD-33 | Playwright e2e | Whole demo | all |
| F10 scripts | LB-20 to LB-23 | LD-26 | Script run log | Proof page | SC-07, SC-08 |

## Ownership map

| Path | Owner |
| --- | --- |
| `docs/prd.md`, `docs/HACKATHON.md`, `docs/research/`, `docs/screens/` | Dylan |
| `apps/web/`, `packages/sdk/`, `services/agent/` (D-07), pnpm workspace root files (`package.json`, `pnpm-workspace.yaml`, `biome.json`) | Dylan |
| `contracts/`, Cargo workspace root files, `scripts/`, `deployments/`, `packages/contracts-client/` | Bagas |
| `services/keeper/`, `services/relayer/` (D-07), `docs/technical/SMART-CONTRACT.md` | Bagas |
| `docs/technical/ARCHITECTURE.md`, `INTEGRATIONS.md` | Shared: each edits own sections |
| `docs/BUILD-PLAN.md`, `OPEN-DECISIONS.md`, `LESSONS.md` | Shared: each ticks only own tasks |
| `CLAUDE.md`, `AGENTS.md`, `.claude/skills/`, `skills-lock.json` | Dylan (changes announced to Bagas) |
