# Oriel: working guide

**Self-custody finance protocol for tokenized fund shares: every asset stays yours.**
Borrow USDC against tokenized fund shares while the shares never leave the holder's own Oriel account. Built on Stellar (Soroban, testnet) for Stellar Hacks: Full Orbit, deadline **2026-12-29 20:00 UTC**.

This file is for everyone working in the repo, people and coding agents alike: Dylan, Bagas, and any assistant either of them uses. It tells you where things are and what must never break. The details live in `docs/`.

## Start here

1. `docs/prd.md`: what we build, for whom, every feature (F1 to F21), user flows, screens, the demo.
2. `docs/BUILD-PLAN.md`: who does what, in which order, with gates G0 to G5. Pick the first open task in your lane.
3. `docs/OPEN-DECISIONS.md`: what is decided, what is still open, current blockers.
4. The technical spec for your task (table below).
5. `docs/LESSONS.md`: read the headlines; they are mistakes we already paid for.

## Where to find what

| Looking for | Go to |
| --- | --- |
| Product scope, features, flows, screens, demo script | `docs/prd.md` |
| Event rules, deadline, judging, submission checklist | `docs/HACKATHON.md` |
| Market, exploit and prior-art evidence | `docs/research/FINDINGS.md` |
| Exact tool and library versions with sources | `docs/research/STACK-EVIDENCE.md` |
| System diagram, demo sequence diagrams, SDK types, security model, stack table | `docs/technical/ARCHITECTURE.md` |
| Contract interfaces, storage, errors and numbers, math, invariants, spikes S1 to S9, test matrix | `docs/technical/SMART-CONTRACT.md` |
| Setup: toolchain, testnet, wallets, env vars, deploy, skills restore, MCP servers | `docs/technical/INTEGRATIONS.md` |
| Tasks, owners, gates, traceability | `docs/BUILD-PLAN.md` |
| Decisions, blockers, interface change log | `docs/OPEN-DECISIONS.md` |
| Lessons learned | `docs/LESSONS.md` |
| Deployed contract IDs (after G2) | `deployments/testnet.json` |

When docs disagree: the technical specs own interfaces and numbers, the PRD owns scope and behavior, the build plan owns progress. Do not pick silently; write the conflict into `docs/OPEN-DECISIONS.md` and tell the other person.

## Two lanes, one owner per path

| Lane | Person | Owns |
| --- | --- | --- |
| D: product, frontend, wiring | Dylan | `docs/prd.md`, `docs/HACKATHON.md`, `docs/research/`, `docs/screens/`, `apps/web/`, `packages/sdk/`, `services/agent/` |
| B: contracts, backend | Bagas | `contracts/`, `scripts/`, `deployments/`, `packages/contracts-client/`, `services/keeper/`, `services/relayer/`, `docs/technical/SMART-CONTRACT.md` |
| Shared | both | `docs/technical/ARCHITECTURE.md` and `INTEGRATIONS.md` (each edits own sections), `docs/BUILD-PLAN.md`, `OPEN-DECISIONS.md`, `LESSONS.md` (each ticks own tasks) |

Need a change in the other lane's path? Ask its owner. Service owners and the account base are still being confirmed (D-05, D-07).

**The handshake between lanes:**
1. Bagas publishes the contract interface in `docs/technical/SMART-CONTRACT.md` (function names, arguments, events, error numbers). Dylan codes the SDK against it before contracts exist.
2. Bagas's deploy script writes `deployments/testnet.json` and regenerates `packages/contracts-client/`. Nobody hand-edits either.
3. `apps/web` talks to chain only through `packages/sdk`. The SDK's fixture mode is for building screens early and is always labelled; it is never shown as live data.
4. Changing the interface? Update SMART-CONTRACT.md and the bindings together and add a line to the interface change log in `docs/OPEN-DECISIONS.md`.

## Current state

- Documentation foundation done (2026-12-18). No application code yet.
- Frontend stack locked by Dylan (D-04). Backend and contract stack is a written recommendation waiting for Bagas (D-05, D-06).
- First build work: Bagas runs spikes S1 to S4 (can a contract account hold, lock and release an allowlisted asset, and can a normal wallet sign for it). Dylan scaffolds the app and SDK in fixture mode.

## Rules that never bend

**Security boundaries** (must read the same in code, tests and docs):
1. The Oriel account refuses, over every authorization it is asked for: any call to a pledged asset's contract (`LienActive`); signer, policy, guardian or upgrade changes while a lien exists (`AccountLocked`); `approve` on any token other than the borrowed stablecoin (`ApprovalDisabled`).
2. Only the registered market may record or release a lien or release shares to a liquidator, and it releases shares only inside a foreclosure that passed every check.
3. Foreclosure needs an allowlisted liquidator, a fresh NAV and LTV at or above the liquidation level, and sells no more shares than the debt needs. Everything else stays with the owner.
4. A stale NAV pauses the asset: no new borrows and no foreclosure.
5. Tier 1 helper keys can only repay from the rescue buffer, add collateral, or move funds between the account and allowlisted strategies within caps.
6. Issuer clawback or freeze is outside our control; health must reflect it at once.

**Honesty:** the fund token, NAV values and stress, issuer and liquidator are simulated and labelled as such in the UI and README. The lock, refusals, pool, loans, foreclosure and rescue are real testnet contracts. Never show fixture data as live, never claim a transaction hash or test result nobody observed, never promise yield. Say "we found no Stellar product that", never "first".

**Safety:** testnet only. No secrets, private keys or `.env` files in git, chat, docs or logs. Owner wallets always sign in the browser; demo actor keys live server-side only. Deploying, signing with shared keys, spending and pushing happen only when the person who owns that step says so.

**Scope:** Tier 0 (F1 to F10) works end to end on testnet before any Tier 1 work. Scope is not reduced for team size; cuts follow the cut order in the PRD and are written into OPEN-DECISIONS.

## Engineering notes

- Amounts are integers with 7 decimals (`i128` in contracts, `bigint` in TypeScript). Percentages in basis points. No floating point for money.
- Every refusal has a named error with a fixed number; the SDK decodes refusals by number, never by matching message text.
- Each deny rule, the foreclosure math and the pool accounting have tests. A bug fix comes with a test that failed before it.
- Keep modules small with one job; no speculative abstractions or dependencies. Optional visual libraries (Motion, GSAP, three) go in only when a screen needs them.
- UX bar: few wallet prompts (signature budget in PRD section 4), real pending, success and failure states, readable on mobile, keyboard reachable, reduced motion respected.
- Docs are in English. Label facts: [V] verified with a source and date, [I] inference or design choice, [U] unknown. Planned commands say "planned, not run" until someone runs them. When behavior changes, update the doc that describes it in the same change.
- Commits: clear `type(scope): outcome` messages, nothing temporary or secret. Branches: `main` holds checkpoint states only (G2, G3, G5); daily work goes on `dev`, or on short branches per person (`d/...` Dylan, `b/...` Bagas) that merge into `dev` when ready. No strict rules beyond that (D-11).

## Project skills

Committed in `.claude/skills/` so every clone has them (provenance, versions and restore: `docs/technical/INTEGRATIONS.md`, lock: `skills-lock.json`). Open the `SKILL.md` before relying on one.

| When you are | Skill |
| --- | --- |
| Writing or testing Soroban contracts, auth, storage, TTL, upgrades | `.claude/skills/smart-contracts/` |
| Building the web app, wallet connection, transactions, smart account clients | `.claude/skills/dapp/` |
| Working with classic assets, trustlines, issuer flags, the Stellar Asset Contract | `.claude/skills/assets/` |
| Reading chain data through RPC or Horizon, events | `.claude/skills/data/` |
| Checking SEPs, ecosystem protocols, oracles, references | `.claude/skills/standards/` |
| Reviewing contracts for security: build context first | `.claude/skills/audit-context-building/` |
| Hunting other instances of a bug you found | `.claude/skills/variant-analysis/` |
| Checking whether a suspected bug is real | `.claude/skills/fp-check/` |
| Auditing npm dependencies for supply-chain risk | `.claude/skills/supply-chain-risk-auditor/` |

The Stellar skills were written for protocol 29; trust `docs/research/STACK-EVIDENCE.md` for versions (testnet runs protocol 30).
