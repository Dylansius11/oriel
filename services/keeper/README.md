# `@oriel/keeper`

Testnet Autopilot bot (Protect and Earn router), foreclosure keeper and D-09 demo actor helpers (`LB-23`, `LB-24`). Design: `openspec/changes/live-autopilot-and-demo-ops/design.md`.

Contract ids come from `deployments/testnet-owner-call.json`; the Zenex strategy id comes from `deployments/testnet-tier2-receipts.json`. All NAV values and strategy rates are simulated.

## One pass

1. **Protect.** For each account that ever borrowed and whose policy is enabled with this bot as `helper`: when the open loan is at or above its warning LTV, sign `oriel_market.repay(loan_id, account, amount, Rescue)` with `amount = min(per_call, buffer, daily_cap - day_spent, debt)`. If the account's USDC is short of that, withdraw the difference from a strategy first.
2. **Earn router.** Skipped while a loan needs attention. Only strategies with a cap above zero and on the market allowlist are used. A position moves only for a rate at least 100 bps higher, at most once per 10 minutes. A move is a full withdrawal, a withdrawal of the remainder, then a deposit once no allocation is left. The buffer and queued payments are never deposited.
3. **Foreclosure.** Only loan ids named in `--foreclose`. Without the flag nothing is foreclosed.

Each account gets at most one transaction per pass, so a full move takes three passes and a stopped bot resumes from chain state. A lost response is resolved by looking up the transaction hash; nothing is resent while that transaction can still be included. That memory is per process.

## Commands

From the repo root (Node 22.12 or newer):

```bash
pnpm install
pnpm --dir services/keeper build
```

| Task | Command |
| --- | --- |
| Dry run, one pass (no secrets, submits nothing) | `node services/keeper/dist/index.js --once` |
| Protect and Earn router, loop | `node --env-file=apps/web/.env.local services/keeper/dist/index.js --execute` |
| Protect and Earn router, one pass | `node --env-file=apps/web/.env.local services/keeper/dist/index.js --once --execute` |
| Named foreclosure, preview | `node services/keeper/dist/index.js --once --foreclose=3` |
| Named foreclosure, submit (the pass also runs Protect and the router) | `node --env-file=apps/web/.env.local services/keeper/dist/index.js --once --execute --foreclose=3` |

Flags: `--once`, `--execute`, `--foreclose=3` or `--foreclose=3,5`, `--interval-ms=10000` (default 30000, minimum 5000, counted from the end of the previous pass). Any other argument is refused. Ctrl+C finishes the current action and exits; a second Ctrl+C exits at once.

## Environment

| Name | Needed for |
| --- | --- |
| `ORIEL_KEEPER_SECRET` | `--execute` |
| `ORIEL_LIQUIDATOR_SECRET` | `--execute` with `--foreclose` |
| `ORIEL_DEMO_MODE=1` | `--execute` with `--foreclose` |
| `ORIEL_NETWORK` | optional, only `testnet` is accepted |
| `ORIEL_RPC_URL` | optional RPC override |

On the demo machine they live in the git-ignored `apps/web/.env.local` (written by `scripts/export-demo-env.ps1`). On another host set only the names above. The keeper account pays all fees and needs testnet XLM.

A dry run treats `roles.keeper` from the manifest as the helper. With `--execute` the helper is the public key of `ORIEL_KEEPER_SECRET`, so a different key serves only accounts that named it.

## During the demo

1. Arm the twin loan's account with the keeper as helper (buffer, `per_call`, `daily_cap`) and set its strategy caps before it borrows.
2. Dry run once and read the lines for that account.
3. Start the loop: `node --env-file=apps/web/.env.local services/keeper/dist/index.js --execute --interval-ms=10000`. It serves every account that opted in, not only the demo one.
4. Lower the NAV to 0.9550. The next pass logs `protect_rescue` with a transaction hash.
5. For a strategy move, change the ranking with `zenex-strategy.set_funding_rate` (admin). The account must have been without an allocation change for 10 minutes.
6. For the foreclosure scene, restart with `--foreclose=3` added, then lower the NAV to 0.9000. Loan #2 is foreclosable at that price too and stays untouched because it is not listed.
7. Reset the NAV to 1.0000 straight after.

## Log lines

One JSON line per decision: `mode`, `ledger`, `loanId`, `account`, `action`, `ltvBps`, `amount` (raw 7-decimal units), and either `status` with `txHash`, or `skipReason`. Strategy lines carry `simulated`. Secrets and signed XDR are never logged.

`status`: `DRY_RUN`, `SUCCESS`, `FAILED`, `UNKNOWN` (response lost, hash kept), `AWAITING` (still waiting on that hash), `EXPIRED` (it can no longer land, so the next decision may act).

Common `skipReason` values: `NoPolicy`, `PolicyDisabled`, `OtherHelper`, `BelowWarning`, `NavStale`, `CollateralFrozen`, `BufferExhausted`, `DailyCapReached`, `InsufficientBalance`, `LoanNeedsAttention`, `NoBetterRate`, `TargetCapTooSmall`, `Cooldown`, `NoAllowedStrategy`, `CapReached`, `NoIdleFunds`, `StrategyLiquidityLow`, `AllocationNotCleared`, `NotForeclosable(...)`, `NotListed`. A contract refusal appears under its error name.

The router treats a position under 1 USDC as an exit remainder and withdraws it, deposits at least 10 USDC, and tops up nothing while a position exists.

## Checks

```bash
pnpm --dir services/keeper typecheck
pnpm --dir services/keeper test
pnpm --dir services/keeper lint
```

## D-09 Server Helpers (`src/demo-actors.ts`)

Exports `authorizeHolder`, `markNav`, `forecloseLoan`, and `ALLOWED_NAV_PRESETS` for server-only `apps/web/app/api/demo/` handlers. Enforces `ORIEL_NETWORK=testnet`, `ORIEL_DEMO_MODE=1`, manifest passphrase match, and strict NAV presets before touching any key.
