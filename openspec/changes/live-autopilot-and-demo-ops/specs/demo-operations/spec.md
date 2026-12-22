## ADDED Requirements

### Requirement: NAV stays fresh until judging ends
The ORSH NAV SHALL be republished before it is 72 hours old, from now until the end of judging. The first refresh is due before 2026-12-24 13:00 UTC (20:00 WIB).

#### Scenario: Routine refresh
- **WHEN** the current NAV is more than 48 hours old and no price-drop run is in progress
- **THEN** the operator republishes 1.0000 and records the transaction hash and ledger

#### Scenario: After a price-drop run
- **WHEN** a run has lowered the NAV
- **THEN** the NAV is restored to 1.0000 before any other work starts

### Requirement: A protected twin of Loan #3 exists
There SHALL be one open loan similar in size to Loan #3, on its own Oriel account, with Autopilot armed before the loan was opened and the full buffer held as USDC.

#### Scenario: The twin is ready
- **WHEN** the twin loan is read at NAV 1.0000
- **THEN** its LTV is within 0.1 percentage points of Loan #3
- **AND** `autopilot_status` shows `enabled: true`, the keeper as helper, and a 20,000 USDC buffer

#### Scenario: Price-drop run
- **WHEN** the NAV moves to 0.9550 with the keeper running, and then to 0.9000
- **THEN** the twin is rescued once and stays below 90% LTV, while Loan #3 becomes foreclosable

### Requirement: Touchstone quotes can be signed for the web demo
The web server SHALL have the Ed25519 key that matches the guard's `quote_signer`, supplied as `ORIEL_TOUCHSTONE_SIGNER_SECRET` through the ignored environment file. The key MUST NOT appear in git, chat or logs.

#### Scenario: Honest and manipulated quotes
- **WHEN** the web server signs a quote near NAV and a quote far from NAV for the deep pool
- **THEN** a simulated `check_signed_quote` accepts the first and refuses the second with `OutsideNavBand` (#601)

#### Scenario: Pool ids are published
- **WHEN** the web lane builds the Touchstone panel
- **THEN** the pool ids and their depth, band and NAV-age limits are available in `deployments/testnet-tier2-receipts.json`

### Requirement: Clawback Clock shows a real countdown
There SHALL be two announced actions on the demo issuer token at recording time: one that has passed its 24-hour delay, and one that is still waiting. Reasons MUST say that the action is a demo.

#### Scenario: Recording day
- **WHEN** the recording starts
- **THEN** one action can be executed, and executing the other is refused with error #701

### Requirement: The demo Route has a live loan
The deployed `oriel-route` SHALL have an auto-repay rule that points to an open loan, and at least one payee rule that expires after judging ends. Its previous loan (#5) is closed.

#### Scenario: Incoming payment is swept
- **WHEN** USDC arrives in the Route and anyone calls `sweep_repay`
- **THEN** the configured share reduces the linked loan's debt

### Requirement: Tier 1 guide matches the contract
`docs/technical/TIER1-UI-INTEGRATION.md` SHALL list the exact `RescuePolicy` fields from the contract, and SHALL name `repay` with mode `Rescue` as the helper's entrypoint.

#### Scenario: A developer copies the struct
- **WHEN** a policy is built from the guide
- **THEN** `SetAutopilotPolicy` simulates without a decoding error
