# Tasks

Work top to bottom. Groups 1 and 2 matter most. Stop and message Dylan if 1.1 fails.
Testnet only. Secrets stay in ignored env files. One commit per behaviour.

## 1. Prove the helper path, and keep NAV alive

- [ ] 1.1 Enforce-simulate `repay(loan, account, amount, Rescue)` signed by the helper key on `v0.3`. Below the warning LTV, the expected refusal is `RescueNotAllowed` #317 from the market. `HelperScopeViolation` or an auth error means the signing is wrong.
- [ ] 1.2 Refresh the NAV before 2026-12-24 13:00 UTC (20:00 WIB). Repeat before every 72-hour limit until judging ends.
- [ ] 1.3 Correct `RescuePolicy` and the helper entrypoint in `docs/technical/TIER1-UI-INTEGRATION.md`.

## 2. Protect

- [ ] 2.1 Limit foreclosure to loan ids passed on the command line. No list means no foreclosure.
- [ ] 2.2 Add the Autopilot worker: discover accounts, check policy and helper, compute the amount, submit, log.
- [ ] 2.3 Unit-test the amount calculation (each limit binding, new day, zero result) and the skip rules.
- [ ] 2.4 Create the twin loan. Order matters: authorize the account, fund it with shares and at least 20,000 USDC, set the policy, set strategy caps, then open the loan. Arming without the USDC is refused with `ProtectedBalance` #115, and arming with a loan open is refused with `AccountLocked` #101.
- [ ] 2.5 Live run at NAV 0.9550: one unattended rescue. Restore the NAV to 1.0000. Save the hash, and LTV before and after, in `deployments/`.

## 3. Earn router

- [ ] 3.1 Add ranking, the 100 bps margin, the 10-minute cooldown, and the full exit with a dust withdrawal.
- [ ] 3.2 Unit-test: Safe only, both allowed, close rates, interrupted move, no deposit at warning LTV.
- [ ] 3.3 Live run: idle USDC goes to Zenex, `set_funding_rate` drops its rate below Safe, and the bot moves it to Safe. Save the hashes. Restore the rate.

## 4. Safeguards and Route state

- [ ] 4.1 Add the Touchstone pool ids to `deployments/testnet-tier2-receipts.json` at `proofs.lb40TouchstoneGuard.pools`, next to `guardedPrice`: `[{ "id": "DEEP", "label": "deep" }, { "id": "THIN", "label": "thin" }]`. Both ids come from the `PoolRegistered` events at ledgers 6349898 and 6349899. The app reads the limits from the chain, so do not copy them. Add the matching signer to the ignored env as `ORIEL_TOUCHSTONE_SIGNER_SECRET` through `scripts/export-demo-env.ps1`. If the original key is lost, rotate it with `set_quote_signer`.
- [ ] 4.2 Point the demo Route at an open loan, renew one payee rule, and run one `pay` and one `sweep_repay`.
- [ ] 4.3 When Dylan gives the recording time: announce one action more than 24 hours before it and one a few hours before it. Publish both ids.

## 5. Handoff

- [ ] 5.1 Run the keeper package's typecheck and tests.
- [ ] 5.2 Update `services/keeper/README.md` with the exact commands for dry run, Protect, router, and named foreclosure.
- [ ] 5.3 Tell Dylan: commit ids, receipt files, what is still simulated, and where the bot runs during judging.
