# Change spec: `owner_call` on `oriel-account` (Plan B becomes the main path)

> Status: **implemented and verified by Bagas on 2026-12-20** (replaces CAP-71 browser flow per D-15 revised). Build tasks: LB-35 (contract) and LB-36 (security review) complete; LD-15 (SDK and UI) unblocked. Labels: [V] verified with a source, [I] inference or recommendation.

## 1. Why this change

Oriel authorizes owner actions through CAP-71 delegated auth: the account's `__check_auth` calls `delegate_auth(owner)` and the owner's G key signs the authorization entry in the browser (D-15 first plan, spike S4a).

[V] A source review on 2026-12-20 shows the browser wallet refuses that signature. Freighter PR #2838 (extension 5.41.1) and the Varial 5.54.0 release source (Freighter was renamed Varial; Chrome Web Store served 5.54.0 on 2026-12-11) both require the ADDRESS_V2 preimage's bound address to equal the active wallet's G-address. Oriel binds the account's C-address, so the popup shows a different-account warning and offers no Approve, even though the delegate is the correct owner. The Varial changelog records the rule as a security fix (mobile 1.24.28, 2026-08-29, "Block CAP-71 auth entries bound to a non-wallet address", HackerOne report) and says it matches the extension. Evidence and commands: `.scratch/handoffs/sol-s4-wave4.md` (local). `@oriel/sdk/delegated` keeps the CAP-71 builder for other signers, but no user-facing wallet can sign it.

[V] `owner_call` does not exist today: `rg owner_call contracts` finds nothing on `dev` or on `origin/feat/tier1-contracts`. The Plan B named in D-15 is a design, not code.

Goal: every owner action works with one ordinary `signTransaction` from any Stellar wallet (Freighter/Varial, xBull, Albedo, Lobstr), and the lien guarantee is not weakened.

## 2. Proposal

Add one entry point to `oriel-account`:

```
owner_call(env, call: OwnerCall) -> Result<Val, AccountError>
```

where `OwnerCall` names an allowed action (see 3.3), not a free target, function and argument list.

Flow for the user: the wallet signs a normal transaction (source or auth credential is the owner's own G-address, which every wallet signs) that invokes `owner_call`. Inside, the account calls `owner.require_auth()`, applies the lien guard to the exact action, pre-authorizes the nested calls it needs, then invokes the target as itself. The account is then the direct caller of the market, so `account.require_auth()` inside the market is satisfied by invoker authorization (Soroban contract-to-contract auth) [I, Bagas to confirm on Protocol 30 with a test].

## 3. Requirements

### 3.1 Authorization
- R1. `owner_call` SHALL call `owner.require_auth()` on the registered owner before doing anything else, and SHALL fail with a typed error for any other caller.
- R2. The existing CAP-71 `__check_auth` path SHALL stay and keep its lien guard unchanged for any signer that can produce a delegated entry (Tier 1 helper, tests, other wallets). Direct auth of the account address must never become weaker than today.

### 3.2 Lien guard inside the function (the critical part)
Today the guard lives in `__check_auth` and sees the full `Vec<Context>`, including nested sub-invocations. `owner_call` does not run `__check_auth` for the account's own sub-calls, so the guard must move into the function and cannot rely on the auth layer.
- R3. The guard SHALL be **deny by default**: only actions in 3.3 are possible. No arbitrary target, function name or `Vec<Val>` passes through.
- R4. For every action, the guard SHALL reject, with the same codes as today (`LienActive` 100, `AccountLocked` 101, `ApprovalDisabled` 102, `UnsupportedContext` 116 and, under Tier 1, `ProtectedBalance` 115 and friends), anything that would move, approve or otherwise release a pledged asset while a lien exists, and any self control-plane change (signers, policy, guardian, passkey, upgrade) while any lien exists.
- R5. Any nested call the account must authorize (for example the stablecoin transfer inside `market.repay`) SHALL be pre-authorized with `authorize_as_current_contract` for exactly that call with exactly those arguments, no wildcard.
- R6. The invariants INV-1, INV-3 and INV-9 in `docs/technical/SMART-CONTRACT.md` section 7 SHALL hold for `owner_call`, and the refusal tests in section 10 SHALL be repeated for the new entry.

### 3.3 Allowed actions (start from the Tier 0 demo; add Tier 1 only if needed)
Market (`oriel-market`): `open_loan`, `borrow_more`, `add_collateral`, `release_collateral`, `repay`, `repay_and_close`. Stablecoin: `transfer` out of the account only when no protected floor or lien applies (Tier 1 `withdraw_free`, `send_stable` semantics), `approve` only as today. Policy changes (arm Autopilot, set guardian, register passkey) only while no lien exists (D-13). Nothing else.

### 3.4 Events and errors
- R7. Emit an event per `owner_call` with the action name, so the SDK and the Proof page can show it.
- R8. Reuse `AccountError` codes where they fit. Add a new code only if no existing one is honest; document it in the error table.

## 4. Impact

- [V] `oriel-account` has no upgrade export and instances are immutable per `docs/technical/SMART-CONTRACT.md`. Alice's G2 account keeps the old code. New accounts need the new wasm.
- [U] Question for Bagas: can the factory's stored account wasm hash be updated, or must the factory be redeployed? That decides whether the factory and market addresses change. If the hash is updatable and the derivation does not depend on it, then only new accounts carry `owner_call` and the G2 factory and market addresses stay.
- Fold this change into the Tier 1 work so there is one redeploy, not two. Tier 1 (PR #2, merged on 2026-12-20, not deployed) already rewrites `oriel-account` auth.
- G2 receipts stay valid as the historical proof. The live demo moves to the new deployment: re-seed, re-run the never-cut flow, re-record receipts in `deployments/testnet-demo-receipts.json`, update `deployments/testnet.json` and the web `Proof` page.
- [I] The web side gets simpler: `signTransaction` only, all wallets equal, the "cannot authorize Oriel actions" note in the Connect modal goes away, and `@oriel/sdk/delegated` becomes a reference path.

## 5. Tasks for Bagas (LB-35)

1. Decide the design in section 3 (amend this file in the PR if you choose differently, and say why).
2. Implement `owner_call` in `contracts/oriel-account/src/` with the allowlist, the in-function guard and the pre-authorization of nested calls.
3. Tests (native `Env` and WASM): positive path for each allowed action with auth via `owner`, then the refusal matrix with a lien active (shares transfer, shares approve, any other target, control-plane changes, wrong caller, nested call arguments that differ from the authorized ones). Every `LienActive` assertion must use the real error code, not `mock_all_auths` shortcuts.
4. Run the S4 equivalent against testnet from a classic G-account: `owner_call` signed with `signTransaction`-style envelope signing (CLI is fine), landed, and the refusal case via `simulateTransaction` (read-only).
5. Answer the factory wasm hash question and redeploy per the answer. Do not change `deployments/testnet.json` until the new set is complete.
6. Open the PR to `dev`. Security review (LB-36) runs on the final diff, including `owner_call`, before anything is deployed.
7. For the founder's browser test, deploy an Oriel account for the founder's testnet G-address `GASDAWYOEX7GEHNCJQWUB5WSM4ASTHCDTWZAM72PIN6U7YN5QHKCRSOL` (funded by friendbot on 2026-12-20), mint test ORSH to it, and open a loan. A loan that stays open also supplies the live `LienActive` refusal for the Proof page.

## 6. Acceptance

- `cargo test --locked` for `oriel-account` and `oriel-market` green with the new matrix; contracts CI green.
- A landed testnet `owner_call` for `open_loan` signed by an ordinary wallet-style envelope, its hash and ledger recorded.
- A read-only simulation of `owner_call` moving pledged shares returns `LienActive` 100 with the raw RPC response saved as a fixture (the same shape as `packages/sdk/test/fixtures/lien-active-2026-12-19.json`).
- No change to the lien guarantee: while any lien exists, pledged shares leave only through market repay, close or foreclose.

## 7. Web follow-up (Dylan's lane, after the ABI exists)

LD-15: replace the CAP-71 flow in `@oriel/sdk` with an `owner_call` transaction builder plus `signTransaction`; drop the wallet note and the Freighter-only ordering from `apps/web` Connect modal; move the `/s4-harness` page to a `signTransaction` plus simulate check; update the Proof page and fixtures from the new receipts.

## 8. Final implementation notes & LB-36 security review (Bagas, 2026-12-20)

- **Factory WASM hash answer (Section 4):** [V] `OrielFactory` stores `account_wasm_hash` immutably in `__constructor` with no setter/upgrade export, and `OrielMarket` pins `factory` permanently (`AlreadyBound #202`). Therefore a single clean redeploy of `oriel-factory`, `oriel-market`, `oriel-account` WASM (Tier 1 + `owner_call`), and `safe-strategy` is required. G2 receipts remain valid as historical proof.
- **Permissionless counterfactual deploy:** `OrielFactory::get_or_deploy` no longer requires `owner.require_auth()` because the derived address is deterministic, idempotent, immutable to `owner`, and moves zero funds. This lets testnet setup deploy Dylan's `OrielAccount` (`GASDAWYOEX7GEHNCJQWUB5WSM4ASTHCDTWZAM72PIN6U7YN5QHKCRSOL`) and pre-fund it with `ORSH` ready for immediate browser `owner_call(OpenLoan)`.
- **Soroban Protocol 30 non-reentrancy architecture (`*_by_account`):** [V] Soroban host forbids `A -> B -> A` re-entry (`Error(Context, InvalidAction): "Contract re-entry is not allowed"`). Calling `market.open_loan` from `OrielAccount::owner_call` would re-enter `OrielAccount::register_lien`. To solve this with zero re-entry and 100% atomicity:
  - `oriel-market` exposes `open_loan_by_account`, `add_collateral_by_account`, `release_collateral_by_account`, `repay_by_account`, `repay_and_close_by_account`, and read-only `loan_debt(loan_id)` (independent of NAV staleness so `repay_and_close` pre-authorizes exact payoff even under stale NAV).
  - `safe-strategy` exposes `deposit_by_account` and `withdraw_by_account`.
  - `OrielAccount::owner_call` calls `*_by_account` as direct invoker and updates its own lien / strategy storage atomically inside the same frame (any error reverts the entire transaction).
  - **Security invariant (LB-36):** `OrielAccount::__check_auth` (`enforce_owner_contexts` and `enforce_helper_contexts`) explicitly rejects all 7 `*_by_account` function names with `AccountError::UnsupportedContext (#116)`, and every `*_by_account` checks `Factory::is_oriel_account` + `account.require_auth()`. Therefore NO external caller, CAP-71 signer, passkey, or helper can ever invoke `*_by_account` outside `OrielAccount::owner_call`.
- **Final `OwnerCall` enum (19 typed variants, deny-by-default):** `OpenLoan`, `BorrowMore`, `AddCollateral`, `ReleaseCollateral`, `Repay`, `RepayAndClose`, `TransferAsset`, `ApproveAsset`, `WithdrawFree`, `SendStable`, `SetAutopilotPolicy`, `SetStrategyCap`, `SetPasskey`, `ClearPasskey`, `SetGuardian`, `ClearGuardian`, `QueuePayment`, `StrategyDeposit`, `StrategyWithdraw`. (`SetPasskey`/`ClearPasskey` and `SetGuardian`/`ClearGuardian` split to avoid `Option<T>` inside Soroban `#[contracttype]` enum tuple XDR.)
- **LB-36 security review verdict:** Reviewed full diff across `oriel-account`, `oriel-market`, `oriel-factory`, and `safe-strategy`:
  - `LienActive (#100)` blocks `TransferAsset` and `ApproveAsset` on any liened token; `AccountLocked (#101)` blocks all 6 control-plane mutations under any lien; `ApprovalDisabled (#102)` blocks non-stablecoin and protected positive approvals; `ProtectedBalance (#115)` guards rescue buffer and guardian queue on `TransferAsset`, `SendStable`, `Repay`, `RepayAndClose`, `StrategyDeposit`; `TransferAsset` also explicitly blocks `asset == self` and `asset == init.market`.
  - Exact nested `authorize_as_current_contract` proven with `owner_call_rejects_mismatched_nested_transfer_args` (overcharging `+1` stroop rejected by host).
  - Residual note (accepted): any SEP-41 `USDC` allowance granted *before* arming Autopilot/Guardian persists until revoked to `0`; UI should prompt revocation before enabling protected modes.
