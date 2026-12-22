# Live Autopilot and demo operations

**Owner:** Bagas. **Reviewer:** Dylan's lead. **Lane:** `services/`, `scripts/`, `deployments/`, `docs/technical/`.
**Status:** proposed 2026-12-22. **Feature freeze:** 2026-12-27. **Submission:** 2026-12-29 08:00 UTC.

Labels: [V] read in code or a receipt, [I] inferred or computed, [U] unknown.

## Why

The contracts for Autopilot are live on `v0.3`, but nothing outside them ever acts. No service calls a rescue, no service moves idle USDC, and the automatic repayment has never run on testnet [V]. Until a bot runs, "Autopilot" is only a settings page.

Several demo beats also depend on state that expires or is used up: the NAV goes stale after 72 hours, the only Route loan is closed, and a Clawback Clock countdown needs an action announced within the last 24 hours.

## What Changes

- Add an Autopilot worker to `services/keeper`:
  - **Protect:** repays part of a loan from the owner's buffer when the loan reaches its warning LTV.
  - **Earn router:** moves idle USDC to the best strategy the owner allowed, and back when the loan needs it.
- Restrict foreclosure execution to an explicit list of loan ids. Today `--execute` forecloses every foreclosable loan it finds [V], and a demo price drop makes Alice's Loan #2 foreclosable too.
- Prepare one "twin" loan with Autopilot armed, next to Bob's unprotected Loan #3, for the main demo beat.
- Keep the demo state ready: NAV refresh, Touchstone quote signer, Clawback Clock announcements, a live Route.
- Correct `docs/technical/TIER1-UI-INTEGRATION.md`, which names fields and an entrypoint the contract does not accept for this path.

## Capabilities

### New Capabilities
- `autopilot-keeper`: the unattended rescue and strategy routing done by the helper key.
- `demo-operations`: the on-chain state and keys that the demo and judging period depend on.

### Modified Capabilities
None. No existing OpenSpec capability is recorded yet.

## Impact

- **No contract change and no redeploy.** Everything here uses entrypoints that are already live.
- **Code:** `services/keeper/src/` (new worker module, CLI flags, tests).
- **Deployments:** new public ids and receipts only. Never secrets.
- **Web and SDK:** no change in this lane. The app reads policy, strategy records, loan health and events from chain, so it does not depend on the bot's process.

## Out of Scope

- Passkey UI and relayer hosting, and any Auction work. Both wait for Dylan's explicit confirmation.
- Real DeFi venues (Blend, DeFindex). Roadmap only.
- Changing how a Guardian is removed. It needs a new account WASM and a redeploy.
