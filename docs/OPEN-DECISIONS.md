# Oriel: open decisions and blockers

> Shared by Dylan and Bagas. Agents never silently decide a founder-owned or Bagas-owned row; a recommendation is never an approval.
> Status values: **open**, **proposed** (recommendation written, waiting for the owner), **blocked**, **resolved** (keeps rationale, date and evidence).
> Labels: **[V]** verified, **[I]** inference or recommendation, **[U]** unknown.

## TL;DR

- **Locked by Dylan:** Oriel as the single build, full tiered scope with no cut for team size, frontend stack (Next.js 16.5.3, React 19.3.1, TypeScript 7.1.2 + Biome 2.6.11, Tailwind 4.3.5, Stellar Wallets Kit 2.8.0), foundation on `main`, project skills committed.
- **Confirmed by Bagas (2026-12-18, G0):** account base Option B (D-05), TypeScript + pnpm + Cargo workspace (D-06), `services/*` split (D-07), server-only testnet demo actors (D-09), default protocol parameters (D-10), strict v0 Autopilot arming (D-13). Spikes S1 to S4 are next.
- **Founder blockers (Dylan):** Bagas's age (B-01), payee (B-02), name check (B-03), GitHub remote and Bagas's access (B-06). None blocks the spikes.
- **Build blocker B-04 (RESOLVED for S1–S3 + S4 contract CAP-71 side on 2026-12-18):** All core testnet spikes passed on Stellar Testnet Protocol 30 (`deployments/spike-s1-s4.json`). Tier 0 contract work (`LB-10`..`LB-16`) is unblocked; S4 browser Freighter pairing (`LD-13`) runs once Dylan's `LD-10` scaffold lands.

## Decisions

| Id | Decision | Owner | Status | Needed by | Resolution |
| --- | --- | --- | --- | --- | --- |
| D-01 | Build Oriel as the single project | Dylan | resolved | | Chosen 2026-12-16 (ideation round 6) |
| D-02 | Product name "Oriel" | Dylan | resolved, check pending | | Locked 2026-12-16; collision check is B-03 |
| D-03 | Scope: full tiered scope F1 to F21, never reduced for team size | Dylan | resolved | | 2026-12-18 |
| D-04 | Frontend stack and exact versions | Dylan | resolved | | Locked 2026-12-18 via form |
| D-05 | Smart account base for `oriel-account` | Bagas | resolved | G0 (before contract code) | 2026-12-18: Option B (custom `oriel-account` on `soroban-sdk = "=30.1.0"`). Flip to Option A only if S4 blocks B's wallet path |
| D-06 | Off-chain services language, monorepo tooling, test stack | Bagas | resolved | Before `services/keeper` starts | 2026-12-18: TypeScript on Node (`@stellar/stellar-sdk`) + pnpm workspaces + one Cargo workspace under `contracts/` |
| D-07 | Owners of `services/agent`, `services/keeper`, `services/relayer` | Dylan + Bagas | resolved | Before Tier 1 | 2026-12-18: `services/agent` to Dylan; `services/keeper` and `services/relayer` to Bagas |
| D-08 | Repository workflow: foundation on `main`, project skills committed | Dylan | resolved | | 2026-12-18 |
| D-09 | Demo actors (issuer, liquidator, keeper) through server-only testnet routes | Dylan + Bagas | resolved | Before SC-06 and SC-07 are wired | 2026-12-18: Bagas generates testnet-only keys via `scripts/` into gitignored `.env.local`; Dylan exposes via server-only `apps/web/app/api/demo/*` |
| D-10 | Default protocol parameters | Bagas | resolved | G0 | 2026-12-18: Confirmed v0 defaults (`maxLTV 85%`, `warning 87%`, `liq 90%`, `discount 3%`, `foreclosureFee 1%`, `origination 0.25%`, `reserve 10%`, `stepLimit 5%` with explicit `override_step`) |
| D-11 | Branching after the foundation | Dylan | resolved | | 2026-12-18: `main` (Dylan checkpoints) + `dev` integration; Bagas uses standard prefixes (`feat/`, `fix/`, `chore/`, `docs/`, `test/`) into `dev` |
| D-12 | Agent settings in `AGENTS.md` (`mode: hack`, `max_agents: 3`) | Dylan | resolved | | 2026-12-18 |
| D-13 | May Autopilot Protect be armed or tightened while a loan is open? | Bagas | resolved | Before LB-30 (F11) | 2026-12-18: Keep strict v0 (`AccountLocked` refuses policy changes under lien; arm before `open_loan`); revisit tighten-only only after G4 if time permits |
| D-14 | Design direction: Rome-like, institutional, tactile material (founder brief) | Dylan | resolved | Before LD-20 | 2026-12-19: "Renaissance Ledger" from the founder's reference video; pack in `docs/screens/` |
| D-15 | Wallet signing path and custom Connect (centred modal in revamp v2) | Dylan + Bagas | resolved, revised 2026-12-20 | LD-12 | **Revised:** `owner_call` on `oriel-account` (one ordinary `signTransaction`, every wallet) is the main path; CAP-71 delegated signing in the browser is dropped as the user path. [V] Freighter #2838 (5.41.1) and Varial 5.54.0 (Freighter renamed Varial; store version 5.54.0 on 2026-12-11) refuse an ADDRESS_V2 preimage whose bound address is not the active wallet G-address, and Oriel binds the account C-address, so the popup shows a different-account warning with no Approve (Sol, release source review; changelog "Block CAP-71 auth entries bound to a non-wallet address", mobile 1.24.28, 2026-08-29). [V] `owner_call` does not exist yet in the contracts. Spec: `docs/technical/OWNER-CALL-SPEC.md`; tasks LB-35 (contract, Bagas) and LD-15 (SDK and UI). **Earlier 2026-12-20 entry:** Bagas confirmed from `soroban-env-host` Protocol 30 that a G-key transaction source cannot replace `signAuthEntry` for CAP-71. Custom Connect over Stellar Wallets Kit stands; with `owner_call` all wallets are equal and the "cannot sign Oriel authorizations" note goes away. One redeploy, folded into Tier 1; G2 receipts remain the historical proof |

### D-01. Oriel is the single build
Chosen by Dylan on 2026-12-16 after seven ideation rounds. Why: it answers the organizer's own prompt in a nearly empty part of the field, it shows a refusal and a guarantee on-chain, and it mirrors a product institutions already pay for off-chain. Dead alternatives and their reasons: `docs/research/FINDINGS.md` section 8. Do not re-select the idea.

### D-02. Name
"Oriel" was locked by Dylan on 2026-12-16. Raven showed no exact Stellar match. The web, domain, X and trademark check is still open (B-03).

### D-03. Full scope, no cut for team size
Dylan, 2026-12-18: the team is two people, but scope is not reduced for that reason. The tiers and the cut order in `docs/prd.md` section 5.4 handle time risk. Any cut is a new row here, with date and reason.

### D-04. Frontend stack (locked)
Dylan locked these on 2026-12-18. Versions observed live on the npm registry that day [V].

| Layer | Choice | Version |
| --- | --- | --- |
| Framework | Next.js (App Router) | 16.5.3 |
| UI runtime | React, React DOM | 19.3.1 |
| Language | TypeScript (native compiler) | 7.1.2 |
| Lint and format | Biome | 2.6.11 |
| Styling | Tailwind CSS + @tailwindcss/postcss | 4.3.5 |
| Chain SDK | @stellar/stellar-sdk | 17.5.0 |
| Wallet | Stellar Wallets Kit (`@creit.tech/stellar-wallets-kit`), Freighter as the main tested wallet | 2.8.0 |
| Chain reads | TanStack Query | 5.108.8 |
| Validation | Zod | 4.6.7 |
| Tests | Vitest, Playwright | 5.1.2, 1.66.1 |
| Package manager | pnpm workspaces | 12.30.1 |
| Runtime | Node.js LTS (engines >=22.12 so judges on Node 22 or 24 still run it) | 26.15.1 |
| Optional, only when a screen needs it | Motion; GSAP + @gsap/react; three + @react-three/fiber; shadcn/ui copy-in components | 15.0.3; 3.15.1 + 2.1.2; 0.187.0 + 9.8.2; copy-in |

Options that were offered: TypeScript 7 + Biome (chosen; the Next.js team now pairs TS 7 with Biome because typescript-eslint still needs the TS 6 compiler API, commit db12087 on 2026-12-16) versus TypeScript 6.0.3 + ESLint 10.17 + eslint-config-next 16.5.3. Wallet: Stellar Wallets Kit (chosen, multi-wallet) versus Freighter API 6.0.2 only. Dylan's added requirement: seamless UX (signature budget in `docs/prd.md` section 4). Before the app is scaffolded, re-run `npm view <pkg> version` and record any bump here.

### D-05. Smart account base (to finalize with Bagas)
**Context.** The account is the heart of Oriel: it must accept the owner's existing wallet as signer (Protocol 27 delegated auth, CAP-71), refuse every call that would move pledged shares no matter how the transaction is built, let only the market record and release liens, and later accept a passkey, a helper key and a post-quantum guardian.

**Options** (full analysis in `docs/technical/SMART-CONTRACT.md`, section "Account base options"):
- **A. OpenZeppelin `stellar-accounts`** (context rules, policies, verifiers, Smart Account Kit client). Strong library and client, passkeys built in. But crates.io 0.8.0 depends on `soroban-sdk ^28`, which cannot share a workspace with soroban-sdk 30.x; OZ `main` pins 30.0.0 but is unreleased (git pin only) [V 2026-12-18]. And in OZ the client selects which context rule applies to each call, so the lien must still be enforced unconditionally in our own `__check_auth`, not only as an attachable policy [I].
- **B. Custom account** following the official complex-account and delegate-auth examples on soroban-sdk 30.1.0. Full control of the default-deny loop and the market-facing functions; we write signer management ourselves; passkey in Tier 1 through a verifier contract or host P-256 verification.
- **C.** Any third option Bagas finds credible (the spec says whether one exists).

**Recommendation [I]:** B for `oriel-account`, because the lien check must be unconditional and the interface is ours either way; reuse OZ verifier contracts or Smart Account Kit pieces for passkeys in Tier 1 where versions allow. What would flip it: if spike S4 shows wallets sign CAP-71 delegated auth only through the Smart Account Kit path, prefer A with a git pin.

**Owner response:** Resolved by Bagas, 2026-12-18: **Option B** (custom `oriel-account` on `soroban-sdk = "=30.1.0"`, following official `delegate-auth` and `complex-account` patterns). Rationale: OZ `stellar-accounts 0.8.0` pins `soroban-sdk ^28` (incompatible with Protocol 30 / SDK 30.1.0) and the lien guard in `__check_auth` must be unconditional either way. Only flip to Option A (pinned OZ v30 git revision) if Spike S4 proves wallets can only sign CAP-71 delegated auth via Smart Account Kit.

### D-06. Services language and tooling (resolved)
**Resolved by Bagas, 2026-12-18:** TypeScript on Node with `@stellar/stellar-sdk` for `services/keeper`, `services/relayer` and `services/agent`, sharing `packages/sdk` and `packages/contracts-client` with the web app; pnpm workspaces for TypeScript plus one Cargo workspace under `contracts/`; tests: `cargo test` with Soroban test utilities and property tests for pool math, Vitest for SDK and services, Playwright for the never-cut flow.

### D-07. Lane owners for services (resolved)
**Resolved by Bagas, 2026-12-18 (confirming Dylan's proposal):** `services/agent` (MCP tools on top of the SDK) to Dylan; `services/keeper` and `services/relayer` to Bagas.

### D-08. Repository workflow
Dylan, 2026-12-18: foundation commits go directly on `main`; project skills in `.claude/skills/` are committed (not gitignored) so Bagas gets them on clone; the GitHub remote is added later by Dylan, who also invites Bagas (B-06).

### D-09. Demo actors (resolved)
**Problem.** The demo needs a simulated issuer (NAV updates, holder authorization, test shares), a liquidator and a keeper, and judges must be able to press those buttons in the browser.
**Resolved by Bagas, 2026-12-18 (confirming Dylan's proposal):** testnet-only keys generated by `scripts/` into a gitignored `.env.local` (plus server-side helper functions in Lane B); the web app reaches them only through server-side Next.js route handlers under `apps/web/app/api/demo/`, which refuse to run unless `ORIEL_NETWORK=testnet`, `ORIEL_DEMO_MODE=1`, and operator token checks pass. No secret reaches the browser bundle; owners always sign in their own wallet.

### D-10. Default parameters (resolved)
**Resolved by Bagas, 2026-12-18:** Confirmed v0 defaults: Max LTV 85%, warning 87%, liquidation 90%, foreclosure discount 3%, foreclosure fee 1%, origination 0.25%, reserve factor 10%, rate base 2% / slope 6% / kink 80% / steep slope 60%, NAV max age 72 hours, NAV step limit 5% (explicit `override_step` flag), guardian delay 10 minutes on testnet, clawback delay 24 hours. Note: the demo's second mark-down (0.9550 to 0.9000) is a 5.76% move and uses the explicit `override_step` flag.

### D-11. Branching after the foundation
Resolved by Dylan, 2026-12-18. `main` holds checkpoint states (G2, G3, G5) managed by Dylan. `dev` is the integration branch. Bagas uses standard prefixes (`feat/`, `fix/`, `chore/`, `docs/`, `test/`) branched off `dev` and merged back into `dev` when ready. No review or commit-size rules.

### D-12. Agent settings
`AGENTS.md` carries two settings read by Dylan's agent tooling: `mode: hack` (focus on the demo path) and `max_agents: 3` (at most three parallel helpers). They change nothing in the code; anyone can ignore them.

### D-13. Arming Autopilot during a live loan (resolved)
**Resolved by Bagas, 2026-12-18:** Keep strict v0 (`AccountLocked` refuses every policy change while a lien exists; Autopilot Protect is armed before `open_loan`) for Tier 0 and initial F11 so the `__check_auth` boundary stays minimal. Only revisit narrow "tighten-only" updates after G4 if spare schedule remains.

### D-14. Design direction (resolved: Renaissance Ledger)
Founder brief, Dylan, 2026-12-19: Oriel should feel like Rome. Luxurious and institutional-grade: classical and neoclassical UI (symmetry, golden ratio, arches, classical serif), a Greco-Roman palette (travertine and limestone, cream, gold, terracotta) and editorial heritage type (Roman inscription capitals in the spirit of Cinzel or Trajan, set in a clean modern layout). A raw, tactile material feel (macro satin or woven fabric texture with real light and shadow) used sparingly as backgrounds and hero imagery. Images are generated by Dylan with his image generator from prompts in `docs/assets/ASSET-PLAN.md` (LD-05). The lead proposes 2 or 3 directions after the reference pass (LD-04); Dylan picks one and the pack lands in `docs/screens/`. Legibility of numbers and status states outranks decoration.

Resolved, Dylan, 2026-12-19: the code-drawn mockups and the four-concept image pack were rejected as generic. The founder picked his own reference (a scroll recording of an "Aureon" concept site: painted Renaissance cut-outs on a quiet paper page, a large light serif, choreographed scroll) to be amplified, not copied, plus his own dot-spiral mark (`apps/web/public/brand/oriel-mark.svg`, black on light, white on dark, never gold). Direction "Renaissance Ledger": tokens, landing, app and motion specs in `docs/screens/`; the founder generated the paintings himself (prompts kept local, not in git). Hero headline "Your shares stay. Your capital moves." Layout runs edge to edge. Stack adds GSAP 3.15.1, `@gsap/react` 2.1.2, Motion 15.0.3 and Lenis 1.3.32 (Lenis is new to D-04).

### D-15. Wallet connection is a custom UI over Stellar Wallets Kit
Dylan, 2026-12-19: build our own Connect sheet (our wallet list, our styling, auto-reconnect, network guard) and keep Stellar Wallets Kit 2.8.0 underneath for multi-wallet support, without its built-in modal. Owner: Dylan (LD-12, LD-14).

**Findings from reading the published 2.8.0 package source [V, 2026-12-19]:**
- A fully custom sheet works: init with an explicit module list, `refreshSupportedWallets()`, `setWallet(id)`, `fetchAddress()`, `signTransaction`, `signAuthEntry`, `getNetwork`, `disconnect`, and events for state changes. The built-in modal is only created when `authModal()` runs.
- **Only Freighter (module id `varial`) implements `signAuthEntry`.** xBull, Albedo and Lobstr explicitly reject it, so they can connect and sign transactions but cannot authorize Oriel owner actions that need a CAP-71 delegate signature. The Connect sheet must say so honestly; Freighter is the lead wallet.
- Whether Freighter's `signAuthEntry` output fits Oriel's CAP-71 delegated entry is not proven [U]. It is the S4 browser proof (LB-05, LD-13) and the highest remaining risk.
- The kit touches `document` and `localStorage` on import, so load it only in a client component with a dynamic import.
- `isAvailable` is unreliable for xBull and Albedo (always true). Silent reconnect needs Freighter's own `isAllowed` check, not `fetchAddress()`, which can open a permission prompt.
- `smart-account-kit` declares its optional peer under the JSR spelling `@creit-tech/...`, not the npm name `@creit.tech/...`. Irrelevant while D-05 stays Option B.
- Fallback if the kit blocks a seamless flow: call `@stellar/freighter-api` directly for the main path.

## BLOCKERS

| Id | Missing prerequisite | Owner | Status | Blocks plan ids | Next action / proof |
| --- | --- | --- | --- | --- | --- |
| B-01 | Bagas is 18 or older | Dylan | resolved | SH-08 (submission) | 2026-12-19: Bagas told Dylan he is 22; Dylan records it here. Documents, if any are asked for, stay out of Git |
| B-02 | Payee chosen (Didit, tax form, Stellar address within 14 days) | Dylan | open | Payout after results | Dylan names the payee (LD-03) |
| B-03 | Name check for "Oriel" (web, domains, X, trademarks) | Dylan | open | SH-06, SH-08 | Findings in `docs/research/FINDINGS.md` section 11. 2026-12-19 lean (Bagas and lead): display name "Oriel Protocol" in README, UI and video; repo, packages and contracts stay `oriel`. Dylan said to decide later; the display name lives in one constant, so a change is cheap |
| B-04 | Spikes S1 to S3 pass (core design stands) | Bagas | resolved | LB-10 to LB-24, gate G1 | [V 2026-12-18] S1, S2 (+ read probe), S3, and S4 contract CAP-71 side all PASSED on live testnet Protocol 30 (`deployments/spike-s1-s4.json`); browser Freighter pairing tracks under LD-13 |
| B-05 | Bagas confirms D-05 and D-06 | Bagas | resolved | LB-10, LB-24, gate G0 | 2026-12-18: Bagas confirmed D-05 Option B, D-06 TS+pnpm+Cargo, D-07, D-09, D-10, D-13 |
| B-06 | GitHub remote created and Bagas invited | Dylan | resolved | Every push from either lane | 2026-12-18: Bagas cloned `origin` (`Dylansius11/oriel`) and pushed Lane B onboarding to `dev` |

### B-01. Bagas's age
Every team member must be 18 or older and of age of majority [V, rules S4]. Dylan is over 18 [V]. Bagas's age is unconfirmed. Does not block building; blocks submitting with him named.

### B-02. Payee
One payee per project must pass Didit (ID plus live selfie), submit a tax form and give a Stellar address within 14 days of notice, or the prize is forfeited [V, rules S4].

### B-03. Name check
Raven showed no exact Stellar match during ideation. A web, domain, X and trademark sweep runs 2026-12-18; Dylan decides whether the result changes anything.

### B-04. Spikes S1 to S3
Resolved by Bagas, 2026-12-18 [V]: S1, S2 (including cross-contract read probe inside `__check_auth`), S3, and S4 contract-side CAP-71 delegated auth all PASSED on live Stellar Testnet Protocol 30 (`rustc 1.100.1`, `soroban-sdk 30.1.0`, `stellar-cli 30.1.0`). Full machine-readable evidence in `deployments/spike-s1-s4.json`. **Go decision:** keep canonical regulated classic SAC (`AUTH_REQUIRED | AUTH_REVOCABLE | AUTH_CLAWBACK_ENABLED`), Option B custom `oriel-account`, and direct market-invoker `release_to_liquidator`.

| Spike | Result | Evidence (tx hashes, output) | Date |
| --- | --- | --- | --- |
| S1 | **PASS (Go)** | Regulated SAC `ORSH` (`CAN35HV6...DXWR`, flags all true); factory `CDRKJ52X...EBNF`; predicted == off-chain == deployed `CCUBCXR6...QLUS`; preauth BEFORE deploy ledger `6315902` (`586830b5...513f`) < deploy ledger `6315911` (`596b5b8f...d682`); move-in `15000000000000` ledger `6315912` (`eb8f517c...0ef`); unapproved LP refused | 2026-12-18 |
| S2 | **PASS (Go)** | Unpledged CAP-71 transfer landed ledger `6315916` (`5174b30d...38b`); non-stable `approve` refused `Contract(#102)`; lien `14000000000000` ledger `6315918` (`04bf3356...af7`); direct pledged transfer refused `Contract(#100)` & landed on-chain `FAILED` ledger `6315920` (`f2257902...ff3`); nested forwarder (`CCHTLPOU...PEOX`) refused `Contract(#100)`; balance unchanged; S2f cross-contract read in `__check_auth` landed `SUCCESS` ledger `6315925` (`1d242381...867`) | 2026-12-18 |
| S3 | **PASS (Go)** | Wrong market refused `Contract(#103)`; spoofed real market from wallet refused enforcing `Error(Auth, InvalidAction)`; frozen liquidator refused `Contract(#117)` with rollback; authorized market foreclosure (`5000000000000`) without owner auth landed `SUCCESS` ledger `6315930` (`e8a587a7...5e92`), residual `9999000000000`, lien cleared; post-foreclose move-out landed ledger `6315932` (`e29a4032...2ae7`) | 2026-12-18 |
| S4 | **PASS (Contract CAP-71); Browser pending LD-13** | Owner CAP-71 delegated `spike_owner_gated` landed `SUCCESS` ledger `6315914` (`c98f46b0...c50`, `minResourceFee=12549`); wrong delegate refused `Contract(#105)`; no delegates refused `Contract(#106)`; expired entry refused `Error(Auth, InvalidInput)`. Browser Freighter `signAuthEntry` pairing pending Dylan `LD-10`/`LD-13` | 2026-12-18 |

### B-05. Bagas's stack confirmation
Resolved by Bagas, 2026-12-18: confirmed D-05 Option B (custom `oriel-account` on `soroban-sdk = "=30.1.0"`), D-06 (TypeScript on Node + pnpm workspaces + one Cargo workspace under `contracts/`), D-07, D-09, D-10, and D-13.

### B-06. Remote and access
Resolved 2026-12-18: GitHub remote `Dylansius11/oriel` created by Dylan; Bagas verified clone access and synced `dev`.

## Interface change log

Bagas records every change to the contract interface here, in the same commit as the SMART-CONTRACT.md and bindings update.

| Date | Version | Change | Affected SDK functions |
| --- | --- | --- | --- |
| 2026-12-18 | v0 draft | Initial interface published as a recommendation | all |
| 2026-12-18 | v0 | Confirmed by Bagas (G0): D-05 Option B, D-10 defaults, no ABI changes from v0 draft | all (unchanged) |
| 2026-12-18 | v0.1 | `Loan.close_reason` uses `CloseReason` (`None \| Repaid \| Foreclosed \| ForeclosedBadDebt`) and `Health.nav` uses `MaybeNavReading` (`None \| Some(NavReading)`) due to `soroban-sdk 30.1.0` `testutils` `Option<CustomType>` macro constraint | `get_loan`, `health` |
