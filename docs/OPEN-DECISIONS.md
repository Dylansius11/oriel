# Oriel: open decisions and blockers

> Shared by Dylan and Bagas. Agents never silently decide a founder-owned or Bagas-owned row; a recommendation is never an approval.
> Status values: **open**, **proposed** (recommendation written, waiting for the owner), **blocked**, **resolved** (keeps rationale, date and evidence).
> Labels: **[V]** verified, **[I]** inference or recommendation, **[U]** unknown.

## TL;DR

- **Locked by Dylan:** Oriel as the single build, full tiered scope with no cut for team size, frontend stack (Next.js 16.5.3, React 19.3.1, TypeScript 7.1.2 + Biome 2.6.11, Tailwind 4.3.5, Stellar Wallets Kit 2.8.0), foundation on `main`, project skills committed.
- **To finalize with Bagas (all technical backend and contract choices are recommendations until he confirms):** account base (D-05), services language and monorepo tooling (D-06), lane owners for `services/*` (D-07), demo actor design (D-09), default parameters (D-10). Everything is written so he can start spikes S1 to S4 immediately, whatever he picks.
- **Founder blockers (Dylan):** Bagas's age (B-01), payee (B-02), name check (B-03), GitHub remote and Bagas's access (B-06). None blocks the spikes.
- **Build blocker:** spikes S1 to S3 must pass (B-04) before contract code beyond the spikes is worth writing.

## Decisions

| Id | Decision | Owner | Status | Needed by | Resolution |
| --- | --- | --- | --- | --- | --- |
| D-01 | Build Oriel as the single project | Dylan | resolved | | Chosen 2026-12-16 (ideation round 6) |
| D-02 | Product name "Oriel" | Dylan | resolved, check pending | | Locked 2026-12-16; collision check is B-03 |
| D-03 | Scope: full tiered scope F1 to F21, never reduced for team size | Dylan | resolved | | 2026-12-18 |
| D-04 | Frontend stack and exact versions | Dylan | resolved | | Locked 2026-12-18 via form |
| D-05 | Smart account base for `oriel-account` | Bagas | proposed | G0 (before contract code), ideally right after S2 | Recommendation in `docs/technical/SMART-CONTRACT.md` |
| D-06 | Off-chain services language, monorepo tooling, test stack | Bagas | proposed | Before `services/keeper` starts | Recommend TypeScript on Node + pnpm workspaces |
| D-07 | Owners of `services/agent`, `services/keeper`, `services/relayer` | Dylan + Bagas | proposed | Before Tier 1 | Recommend agent: Dylan; keeper and relayer: Bagas |
| D-08 | Repository workflow: foundation on `main`, project skills committed | Dylan | resolved | | 2026-12-18 |
| D-09 | Demo actors (issuer, liquidator, keeper) through server-only testnet routes | Dylan + Bagas | proposed | Before SC-06 and SC-07 are wired | Recommendation below |
| D-10 | Default protocol parameters | Bagas | proposed | G0 | IDEA section 8 values, all [I] |
| D-11 | Branching after the foundation | Dylan | resolved | | 2026-12-18: `main` + `dev` + `d/...` and `b/...` branches, light rules |
| D-12 | Agent settings in `AGENTS.md` (`mode: hack`, `max_agents: 3`) | Dylan | resolved | | 2026-12-18 |
| D-13 | May Autopilot Protect be armed or tightened while a loan is open? | Bagas | open | Before LB-30 (F11) | Today: arm before `open_loan` (LESSONS 2026-12-18) |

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

**Owner response:** waiting for Bagas. Until he confirms, ARCHITECTURE and SMART-CONTRACT stay marked DRAFT for the backend part.

### D-06. Services language and tooling (to finalize with Bagas)
**Recommendation [I]:** TypeScript on Node with `@stellar/stellar-sdk` for `services/keeper`, `services/relayer` and `services/agent`, sharing `packages/sdk` with the web app (one language, one SDK copy, one test runner); pnpm workspaces for TypeScript plus one Cargo workspace under `contracts/`; tests: `cargo test` with Soroban test utilities and property tests for pool math, Vitest for SDK and services, Playwright for the never-cut flow. **Alternative:** Rust services sharing contract types, at the cost of a second SDK surface and slower UI integration. **Owner response:** waiting for Bagas.

### D-07. Lane owners for services
**Recommendation [I]:** `services/agent` (MCP tools on top of the SDK) to Dylan, because it is the SDK's second consumer; `services/keeper` and `services/relayer` to Bagas, because they sign with operator keys and mirror contract rules. **Owner response:** confirm in the next Dylan and Bagas sync.

### D-08. Repository workflow
Dylan, 2026-12-18: foundation commits go directly on `main`; project skills in `.claude/skills/` are committed (not gitignored) so Bagas gets them on clone; the GitHub remote is added later by Dylan, who also invites Bagas (B-06).

### D-09. Demo actors (to finalize with Bagas)
**Problem.** The demo needs a simulated issuer (NAV updates, holder authorization, test shares), a liquidator and a keeper, and judges must be able to press those buttons in the browser.
**Recommendation [I]:** testnet-only keys generated by `scripts/` into a gitignored `.env.local`; the web app reaches them only through server-side Next.js route handlers under `apps/web/app/api/demo/`, which refuse to run unless `ORIEL_NETWORK=testnet` and `ORIEL_DEMO_MODE=1`. No secret reaches the browser bundle; owners always sign in their own wallet. **Alternative:** a small demo-actor service owned by Bagas, called by the app. **Owner response:** waiting for Dylan and Bagas.

### D-10. Default parameters (to finalize with Bagas)
Max LTV 85%, warning 87%, liquidation 90%, foreclosure discount 3%, foreclosure fee 1%, origination 0.25%, reserve factor 10%, rate base 2% / slope 6% / kink 80% / steep slope 60%, NAV max age 72 hours, NAV step limit 5% (override flag), guardian delay 10 minutes on testnet, clawback delay 24 hours. All [I] until measured. Note: the demo's second mark-down (0.9550 to 0.9000) is a 5.76% move and needs the override flag.

### D-11. Branching after the foundation
Resolved by Dylan, 2026-12-18. `main` holds checkpoint states (G2, G3, G5). `dev` is the integration branch. Each person may use short branches (`d/...`, `b/...`) and merge into `dev` when ready. No review or commit-size rules.

### D-12. Agent settings
`AGENTS.md` carries two settings read by Dylan's agent tooling: `mode: hack` (focus on the demo path) and `max_agents: 3` (at most three parallel helpers). They change nothing in the code; anyone can ignore them.

### D-13. Arming Autopilot during a live loan
The lien policy refuses every policy change while a lien exists (`AccountLocked`), so in v0 Protect must be armed before `open_loan`, and the demo now does that. Option for Bagas: allow a narrow "tighten-only" change (add buffer, lower caps, never widen helper powers) during a live loan, with its own deny-rule tests. Recommendation [I]: keep v0 as is for Tier 0 and decide when F11 starts.

## BLOCKERS

| Id | Missing prerequisite | Owner | Status | Blocks plan ids | Next action / proof |
| --- | --- | --- | --- | --- | --- |
| B-01 | Bagas is 18 or older | Dylan | open | SH-08 (submission) | Dylan confirms; record date here (LD-03) |
| B-02 | Payee chosen (Didit, tax form, Stellar address within 14 days) | Dylan | open | Payout after results | Dylan names the payee (LD-03) |
| B-03 | Name check for "Oriel" (web, domains, X, trademarks) | Dylan | open | SH-06, SH-08 | Result of the 2026-12-18 refresh recorded in `docs/research/FINDINGS.md` section 11; Dylan decides (LD-03) |
| B-04 | Spikes S1 to S3 pass (core design stands) | Bagas | open | LB-10 to LB-24, gate G1 | Spike evidence rows below and in SMART-CONTRACT.md (LB-02 to LB-04) |
| B-05 | Bagas confirms D-05 and D-06 | Bagas | open | LB-10, LB-24, gate G0 | Bagas edits D-05 and D-06 here (LB-06) |
| B-06 | GitHub remote created and Bagas invited | Dylan | open | Every push from either lane | Dylan adds the remote and invites Bagas (LD-02) |

### B-01. Bagas's age
Every team member must be 18 or older and of age of majority [V, rules S4]. Dylan is over 18 [V]. Bagas's age is unconfirmed. Does not block building; blocks submitting with him named.

### B-02. Payee
One payee per project must pass Didit (ID plus live selfie), submit a tax form and give a Stellar address within 14 days of notice, or the prize is forfeited [V, rules S4].

### B-03. Name check
Raven showed no exact Stellar match during ideation. A web, domain, X and trademark sweep runs 2026-12-18; Dylan decides whether the result changes anything.

### B-04. Spikes S1 to S3
The ideation plan set the go or no-go gate for 2026-12-18, but no spike has run yet [V]. The gate moves to the moment S1 to S3 report. If S2 and its fallback both fail, stop and revisit the design before more building [V, IDEA section 13].

| Spike | Result | Evidence (tx hashes, output) | Date |
| --- | --- | --- | --- |
| S1 | not run | | |
| S2 | not run | | |
| S3 | not run | | |
| S4 | not run | | |

### B-05. Bagas's stack confirmation
Bagas reads D-05 and D-06 and the SMART-CONTRACT options section, then writes his choice and date here. The recommendation is not an approval.

### B-06. Remote and access
No remote exists yet. Dylan creates the GitHub repository, adds it as `origin`, and invites Bagas. Agents never push.

## Interface change log

Bagas records every change to the contract interface here, in the same commit as the SMART-CONTRACT.md and bindings update.

| Date | Version | Change | Affected SDK functions |
| --- | --- | --- | --- |
| 2026-12-18 | v0 draft | Initial interface published as a recommendation | all |
