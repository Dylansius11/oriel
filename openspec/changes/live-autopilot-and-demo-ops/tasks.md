# Tasks

Status 2026-12-22: Sol wrote and tested the bot for Dylan, so the checked tasks need only your review. Open for you: 1.2, 1.3, 4.1, 4.3 and 5.3.
2.4, 2.5 and 3.3 wait for Dylan's approval, because they move testnet state.
Testnet only. Secrets stay in ignored env files. One commit per behaviour.

## 1. Prove the helper path, and keep NAV alive

- [x] 1.1 Enforce-simulate `repay(loan, account, amount, Rescue)` signed by the helper key on `v0.3`. Below the warning LTV, the expected refusal is `RescueNotAllowed` #317 from the market. `HelperScopeViolation` or an auth error means the signing is wrong. Result: #317 reached; a wrong key, arm or mode is refused.
- [x] 1.2 Refresh the NAV before 2026-12-24 13:00 UTC (20:00 WIB). Repeat before every 72-hour limit until judging ends. *(Refreshed to `1.0000` on 2026-12-22: tx `830ce3a5...7a688`, ledger `6381476`; next refresh due before 2026-12-25 09:17 UTC.)*
- [x] 1.3 Correct `RescuePolicy` and the helper entrypoint in `docs/technical/TIER1-UI-INTEGRATION.md`.

## 2. Protect

- [x] 2.1 Limit foreclosure to loan ids passed on the command line. No list means no foreclosure.
- [x] 2.2 Add the Autopilot worker: discover accounts, check policy and helper, compute the amount, submit, log.
- [x] 2.3 Unit-test the amount calculation (each limit binding, new day, zero result) and the skip rules.
- [ ] 2.4 Create the twin loan. Order matters: authorize the account, fund it with shares and at least 20,000 USDC, set the policy, set strategy caps, then open the loan. Arming without the USDC is refused with `ProtectedBalance` #115, and arming with a loan open is refused with `AccountLocked` #101.
- [ ] 2.5 Live run at NAV 0.9550: one unattended rescue. Restore the NAV to 1.0000. Save the hash, and LTV before and after, in `deployments/`.

## 3. Earn router

- [x] 3.1 Add ranking, the 100 bps margin, the 10-minute cooldown, and the full exit with a dust withdrawal.
- [x] 3.2 Unit-test: Safe only, both allowed, close rates, interrupted move, no deposit at warning LTV.
- [ ] 3.3 Live run: idle USDC goes to Zenex, `set_funding_rate` drops its rate below Safe, and the bot moves it to Safe. Save the hashes. Restore the rate.

## 4. Safeguards and Route state

- [x] 4.1 Add the Touchstone pool ids to `deployments/testnet-tier2-receipts.json` at `proofs.lb40TouchstoneGuard.pools`, next to `guardedPrice`: `[{ "id": "DEEP", "label": "deep" }, { "id": "THIN", "label": "thin" }]`. Both ids come from the `PoolRegistered` events at ledgers 6349898 and 6349899. The app reads the limits from the chain, so do not copy them. Add the matching signer to the ignored env as `ORIEL_TOUCHSTONE_SIGNER_SECRET` through `scripts/export-demo-env.ps1`. If the original key is lost, rotate it with `set_quote_signer`. *(Rotated to `GDMX...3WMS` via tx `a19296c6...3422`, ledger `6381477`; pools added & exported via `scripts/export-demo-env.ps1`; live `/api/touchstone` verified.)*
- [x] 4.2 Dropped: each wallet now creates its own Route from the app, so the demo Route needs no new state.
- [ ] 4.3 When Dylan gives the recording time: announce one action more than 24 hours before it and one a few hours before it. Publish both ids.

## 5. Handoff

- [x] 5.1 Run the keeper package's typecheck and tests.
- [x] 5.2 Update `services/keeper/README.md` with the exact commands for dry run, Protect, router, and named foreclosure.
- [ ] 5.3 Tell Dylan: commit ids, receipt files, what is still simulated, and where the bot runs during judging.
