# SH-03 Security Self-Review (Author Review)

**Date:** 2026-12-21  
**Reviewer:** Contract author (Bagas) — **reviewed by the contract author, NOT an independent third-party audit.**  
**Scope:** Smart contracts (`v0.3` core + `owner_call` + Tier 1 + Tier 2 `v0.4`), `services/keeper/`, `services/relayer/`, `scripts/export-demo-env.ps1`, and D-09 server-side demo routes (`apps/web/src/server/demo/`).  
**Baselines:** `docs/technical/ARCHITECTURE.md` (security model & secret boundaries), `docs/technical/SMART-CONTRACT.md` §8 (security & bypass analysis), and `docs/technical/OWNER-CALL-SPEC.md` §8.

---

## 1. Bypass Matrix Verification (`SMART-CONTRACT.md` §8)

| Threat Boundary | Control Verified in Code | Evidence / Status |
| --- | --- | --- |
| **1. Signed owner transfer / burn / redeem of pledged shares** | Blocked on BOTH paths: `__check_auth` (`contracts/oriel-account/src/auth.rs`) refuses any pledged SAC across all auth contexts (`LienActive #100`); `owner_call` (`contracts/oriel-account/src/owner_call.rs`) denies `TransferAsset` on any pledged asset (`#100`) and rejects `to == market` (`#108`). | **PASS** — unit tests (`owner_call_real_auth_refusal_matrix_and_control_plane`) + live testnet simulation (`deployments/owner-call-lien-active-simulation.json`, ledger `6349327`). |
| **2. Non-stablecoin `approve` / reusable spender allowance** | `ApproveAsset` in `owner_call` and `approve` in `__check_auth` refuse any non-pinned-stablecoin token from genesis (`ApprovalDisabled #102`). | **PASS** — verified before & during active lien; no reusable collateral allowance can exist. |
| **3. Control-plane mutation during active lien** | `SetAutopilotPolicy`, `SetStrategyCap`, `SetPasskey`, `ClearPasskey`, `SetGuardian`, `ClearGuardian` check `load_lien_count(env) > 0` and refuse with `AccountLocked #101`. No public `upgrade` / `update_current_contract_wasm` exists in any contract. | **PASS** — immutable hack WASM; control-plane locked across both `__check_auth` and `owner_call`. |
| **4. Re-entrancy & `*_by_account` privilege escalation** | Soroban Protocol 30 forbids `A -> B -> A` re-entry. Market/strategy `*_by_account` functions require `account.require_auth()` (authorized only via `owner_call` inside `OrielAccount`). `__check_auth` explicitly blocklists all 7 `*_by_account` selectors (`open_loan_by_account`, `add_collateral_by_account`, `release_collateral_by_account`, `repay_by_account`, `repay_and_close_by_account`, `deposit_by_account`, `withdraw_by_account`) with `UnsupportedContext #116`, preventing an EOA/passkey from invoking `*_by_account` directly to desync lien state. | **PASS** — verified in `contracts/oriel-account/src/auth.rs` & `contracts/oriel-account/src/owner_call.rs`. |
| **5. Nested `authorize_as_current_contract` arg binding** | `Repay`, `RepayAndClose`, `StrategyDeposit`, and `OrielRoute::sweep_repay` scope sub-invocation auth to the EXACT `(self_addr, target, exact_amount)` tuple. | **PASS** — `owner_call_rejects_mismatched_nested_transfer_args` unit test proves mismatched args fail host auth. |
| **6. Market-only foreclosure & atomic rollback on freeze** | `release_to_liquidator` requires `market.require_auth()`, checks both `account` and `liquidator` SAC `authorized()`, and transfers exact `shares_sold`. Failed final leg reverts the entire Soroban transaction atomically. | **PASS** — `frozen_liquidator_fails_with_collateral_frozen_and_rolls_back` + live foreclosure receipt `3508...f736`. |
| **7. Issuer pinning / lookalike ticker spoof** | `oriel-market` pins the exact collateral SAC contract ID (`UnknownIssuer #300`), never ticker strings. | **PASS** — live lookalike refusal `B03` (`CDGD...2GVQ` vs `CAN3...DXWR`). |
| **8. NAV staleness & step guard** | `nav-feed` rejects `> 5%` steps without explicit `override_step = true` (`StepTooLarge #401`); `oriel-market` blocks new draws, partial release, rescue, and foreclosure when `age > max_age_secs` (`NavStale #302`), while still allowing full repay/close. | **PASS** — unit tests + live beats `B06`–`B08`. |
| **9. Cryptographic domain separation (P-256 & ML-DSA-44 & Ed25519)** | Passkey binds `rp_id_hash`, `UP` flag, and base64url challenge; Guardian `cancel_payment` binds `("ORIEL_CANCEL_V0", network_id, account, id, recipient, amount, execute_after)`; `IssuerGate::emergency_execute` binds `("ORIEL_ISSUER_EMERG_V0", network_id, gate, id, kind, target, amount, reason)` + 2-of-3 committee `require_auth()`; `TouchstoneGuard` binds `("ORIEL_TOUCHSTONE_V0", network_id, guard, pool_id, asset, spot, depth, quote_ts)`. | **PASS** — all 3 signature families verified live on Stellar Testnet Protocol 30 (`deployments/testnet-tier1-receipts.json`, `deployments/testnet-tier2-receipts.json`). |
| **10. Arithmetic overflow & pool conservation** | Release profile enforces `overflow-checks = true`; checked `I256` wide-integer math for rate/index/LTV/foreclosure rounding (favoring protocol solvency). | **PASS** — `accounting_fuzz_stateful_pool_and_multi_loan_conservation` & `foreclosure_math_fuzz_minimality_and_waterfall` pass cleanly. |

---

## 2. Application & Infrastructure Security Model (`ARCHITECTURE.md`)

| Boundary | Check Result | Notes |
| --- | --- | --- |
| **D-09 Demo Route Gating (`apps/web/src/server/demo/`)** | **PASS** | `import "server-only"`, hard gate `ORIEL_NETWORK === "testnet" && ORIEL_DEMO_MODE === "1"`, timing-safe `timingSafeEqual` check on `x-oriel-operator` header, strict regex input parsing on `nav`/`loanId`/`owner`, role keypair pubkey verification against `manifest.roles`, sanitized 502 error messages (no SDK/RPC/secret leakage), `cache-control: no-store`. |
| **Client Bundle Secret Isolation** | **PASS** | Only `NEXT_PUBLIC_ORIEL_DATA_MODE`, `NEXT_PUBLIC_ORIEL_RPC_URL`, `NEXT_PUBLIC_ORIEL_HORIZON_URL` are exposed to client; all secrets (`ORIEL_*_SECRET`, `ORIEL_DEMO_OPERATOR_TOKEN`) are server-only and written exclusively into gitignored `apps/web/.env.local` by `scripts/export-demo-env.ps1` (which aborts via `git check-ignore` if not ignored). |
| **Relayer Abuse Controls (`services/relayer/`)** | **PASS** | Refuses non-testnet, refuses nested fee-bumps, enforces single `invokeHostFunction` op, enforces target contract allowlist (`v0.3` market/factory/safe-strategy/SACs + verified account), enforces `maxFeeStroops` cap (`2,000,000`), and enforces per-source sliding-window rate limit (`10 req/min`). |
| **Tier 2 Isolation (`v0.4`)** | **PASS** | All 5 Tier 2 contracts (`touchstone-guard`, `zenex-strategy`, `issuer-gate`, `oriel-route`, `oriel-auction`) are standalone crates with zero mutation of deployed `v0.3` core custody contracts. |

---

## 3. Residual / Disclosed Risks (Logged Honestly)

1. **Pre-existing USDC allowances:** If a user grants a third-party `ApproveAsset` on `USDC` before arming Autopilot Protect or Guardian, that pre-existing allowance is not automatically revoked when a policy is armed. Mitigation: UI should warn / recommend zeroing allowances before arming Protect/Guardian.
2. **Guardian split-payment limitation:** Per-transfer queue threshold does not aggregate multiple smaller transfers (already disclosed in `SMART-CONTRACT.md` §8; note that in `v0.3`, setting a guardian disables direct `SendStable` entirely and forces outflows through `QueuePayment`, closing split-transfer bypass on `SendStable`).
3. **Centralized testnet demo actors:** Issuer, NAV publisher, liquidator, keeper, and sponsor keys are testnet-only demo operators (labelled clearly as simulated on SC-07/SC-08).
4. **No independent third-party audit:** All security checks to date (`LB-36` and `SH-03`) are author self-reviews; README and pitch copy must state *"reviewed by the contract author"* and never claim an independent audit.
