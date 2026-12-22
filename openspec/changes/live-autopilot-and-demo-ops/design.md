# Design

## Context

`v0.3` manifest: `deployments/testnet-owner-call.json`. Tier 2 ids: `deployments/testnet-tier2-receipts.json`. The keeper today scans loans from id 1, reads `health`, and forecloses [V `services/keeper/src/index.ts`].

The helper is a normal Stellar key that the owner names in `RescuePolicy.helper`. The bot holds that key itself, so the wallet limitation behind D-15 does not apply here: the bot can sign CAP-71 delegated entries.

## Goals / Non-Goals

**Goals:** one real unattended rescue on testnet, one real unattended strategy move, and a demo state that can be repeated.

**Non-Goals:** contract changes, a hosted multi-tenant service, real yield.

## Decisions

### D1. Protect calls `repay` with mode `Rescue`, not `rescue_repay`

`enforce_helper_contexts` accepts these roots only: `market.repay` (four args, payer is the account, mode `Rescue`), `market.add_collateral` (mode `Helper`), and `deposit` or `withdraw` on a strategy [V `contracts/oriel-account/src/auth.rs`]. A helper-signed `rescue_repay` ends in `HelperScopeViolation`. That entrypoint is the owner's path.

```
oriel-market.repay(loan_id, payer = <OrielAccount>, amount, RepayMode::Rescue)
```

### D2. Signing

One account credential with signature `AccountAuth::Helper`, encoded as `ScVal::Vec([Symbol("Helper")])`, and exactly one delegate: the address in `policy.helper`. Any other count or address is refused [V `contracts/oriel-account/src/lib.rs`]. `packages/sdk/src/delegated.ts` shows the record, sign, enforce sequence with `buildWithDelegatesEntry` for the `Delegated` arm; only the arm and the key source differ. [I] Prove this first (task 1.1), because everything else depends on it.

### D3. Policy fields

The contract struct is the source of truth [V `contracts/oriel-account/src/types.rs`]:

| Field | Meaning | Rule when set |
|---|---|---|
| `helper` | bot's G-address | must be a G-address and not the owner |
| `enabled` | on or off | |
| `warning_bps` | trigger LTV | the market uses the higher of this and its own warning (8700) |
| `buffer` | USDC reserved for rescue | the account must already hold it when arming, before any loan; shrinks after each rescue |
| `per_call` | maximum per rescue | |
| `daily_cap` | maximum per day | at least `per_call` |
| `day_spent`, `day_index` | counters | must be `0` when set |

`TIER1-UI-INTEGRATION.md` lists `max_per_rescue` and `max_per_day`, which do not exist, and omits the two counters. The SDK encoder already matches the contract.

### D4. Rescue amount

`amount = min(per_call, buffer, daily_cap - day_spent, debt)`, with `day_spent` read as zero when `day_index` is an earlier day. Skip when the result is zero. The helper check compares the requested amount with `per_call` and `buffer`, so never send a larger number and rely on the market to reduce it.

### D5. Consent for routing lives on chain

The owner's choice is stored as strategy caps, not in the bot:

- "Safe only": cap above zero for `safe-strategy`, cap zero for `zenex-strategy`.
- "Allow higher risk": cap above zero for both.

The bot reads `strategy_record(strategy)` and may use only strategies with a cap above zero. The contract refuses the rest with `StrategyNotAllowed`. The owner must set caps before opening a loan.

### D6. A full exit needs a dust withdrawal

The account clears `allocated` only when the position reaches zero units [V `contracts/strategies/safe-strategy/src/lib.rs`]. Yield accrues between simulation and ledger close, so withdrawing `value(account)` leaves a small remainder. The old allocation then still counts against the caps, and the next deposit can fail with `CapExceeded`.

A move is therefore up to three transactions:

1. Withdraw `value(account)` from the current strategy.
2. Read `value(account)` again and withdraw the remainder. At that size, a few seconds of yield is less than one stroop, so this reaches zero units [I].
3. Deposit into the better strategy, only after `allocated` reads zero.

If any step fails, the USDC is still in the account or in a strategy the owner approved. The next cycle continues from chain state; the bot keeps no private record of a half-finished move.

Pad resources on withdrawals as the existing guide says (`writeBytes + 1024`, `resourceFee + 100_000`).

### D7. When the router moves

- Idle amount = account USDC balance minus `policy.buffer` minus queued payments. Deposit only idle USDC, within the caps.
- Rank with `rank_best_earn`. Move only when the better rate is at least 100 bps higher, and at most once per account every 10 minutes. This stops back-and-forth moves.
- Protect goes first. In a cycle where a loan is at or above its warning LTV, do not deposit. If the raw balance is below the rescue amount, withdraw from a strategy first.

The rate change for the demo comes from `zenex-strategy.set_funding_rate`, an admin call that already exists. All rates are simulated and every log line says so.

### D8. Which accounts the bot serves

Scan loans as today, take `loan.account`, read `autopilot_status`, and act only when `enabled` is true and `helper` equals the bot's own public key. No account list to maintain.

Use `roles.keeper` from the manifest as the default helper, because the app already knows that address.

### D9. The demo beat: two similar loans, one price drop

Bob's Loan #3 has 600,000 ORSH and about 501,312 USDC of debt. A twin loan has the same size plus Autopilot armed with a 20,000 USDC buffer, `per_call` and `daily_cap`. Interest is ignored in this table [I, computed]:

| NAV | Bob, no Autopilot | Twin, Autopilot armed |
|---|---|---|
| 1.0000 | 83.55% | 83.55% |
| 0.9550 | 87.49%, warning | 87.49%, then the bot repays 20,000 and it becomes 84.00% |
| 0.9000 | 92.84%, foreclosed | 89.13%, below the 90% line, shares kept |

This is the strongest scene available without new contracts. The margin at 0.9000 is under one point, so re-check it against live debt on the day.

### D10. NAV is shared

One NAV feed prices every loan. At 0.9000, Alice's Loan #2 is foreclosable as well. Hence the loan-id list for foreclosure, and the reset to 1.0000 straight after the run. Do not lower the NAV during judging.

## Risks / Trade-offs

- **Helper signing fails on live RPC.** Mitigation: it is task 1.1. If it cannot work, report at once; the owner-signed `rescue_repay` becomes the fallback and we stop calling Protect automatic.
- **Bot offline while judges test.** Mitigation: the app shows on-chain state only and never claims a rescue that has no transaction.
- **Bob's foreclosure is one-shot.** Rehearse up to 0.9550 only, or prepare another unprotected loan.
- **Touchstone signer key is exposed.** Low impact: that contract is not connected to loan pricing. Rotate with `set_quote_signer`.

## Open Questions

- Where does the bot run during judging: Bagas's machine or a small host? [U]
- On which date does Dylan record? The clawback announcements depend on it. [U]
