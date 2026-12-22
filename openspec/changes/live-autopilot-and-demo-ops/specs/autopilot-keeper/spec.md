## ADDED Requirements

### Requirement: Rescue a loan at its warning LTV
The keeper SHALL repay part of a loan from the owner's buffer when the loan is at or above its warning LTV, using `oriel-market.repay` with mode `Rescue` signed by the helper key.

#### Scenario: Armed loan crosses the warning line
- **WHEN** a loan has Autopilot enabled with this keeper as helper, its LTV is at or above the warning LTV, and the NAV is fresh
- **THEN** the keeper submits one repayment equal to the smallest of `per_call`, `buffer`, the remaining daily cap and the debt
- **AND** the loan's LTV is lower after the transaction, with no owner signature involved

#### Scenario: Loan is healthy
- **WHEN** the LTV is below the warning LTV
- **THEN** the keeper submits nothing and logs the skip reason and the LTV

#### Scenario: NAV is stale
- **WHEN** the market reports the loan as paused because of a stale NAV
- **THEN** the keeper submits nothing and logs `NavStale`

#### Scenario: Buffer or daily cap is used up
- **WHEN** the computed rescue amount is zero
- **THEN** the keeper submits nothing and logs which limit was reached

### Requirement: Act only for accounts that chose this keeper
The keeper MUST act only on accounts whose on-chain policy is enabled and names the keeper's own public key as helper.

#### Scenario: Another helper is configured
- **WHEN** `autopilot_status` returns a different helper address or a disabled policy
- **THEN** the keeper submits no transaction for that account

### Requirement: Route idle USDC to the best allowed strategy
The keeper SHALL move idle USDC to the highest-ranked strategy that the owner allowed through strategy caps, and MUST keep the rescue buffer and queued payments in the account.

#### Scenario: Owner allows both strategies
- **WHEN** both strategies have a cap above zero, and the better rate is at least 100 bps above the current one
- **THEN** the keeper exits the current position completely and deposits into the better strategy within its cap

#### Scenario: Owner allows Safe only
- **WHEN** the cap for `zenex-strategy` is zero and its rate is higher
- **THEN** the keeper does not deposit into `zenex-strategy`

#### Scenario: Rates are close
- **WHEN** the better rate is less than 100 bps above the current one, or the account was moved within the last 10 minutes
- **THEN** the keeper does not move the position

#### Scenario: A dust remainder is left after an exit
- **WHEN** the first withdrawal leaves a position above zero units
- **THEN** the keeper withdraws the remainder, and deposits elsewhere only after `strategy_record.allocated` reads zero

#### Scenario: A move stops halfway
- **WHEN** a transaction in a move fails
- **THEN** the next cycle continues from on-chain state, without repeating a completed step

### Requirement: Protect has priority over Earn
The keeper MUST handle rescue before routing in every cycle, and MUST NOT deposit into a strategy while the loan is at or above its warning LTV.

#### Scenario: Buffer is parked in a strategy when a rescue is due
- **WHEN** a rescue is due and the account's raw USDC balance is below the rescue amount
- **THEN** the keeper withdraws the missing amount from a strategy first, then performs the rescue

### Requirement: Foreclosure is limited to named loans
The keeper MUST foreclose only loan ids passed explicitly for that run. Execution without a list MUST NOT foreclose anything.

#### Scenario: Demo price drop affects a second loan
- **WHEN** Loan #2 and Loan #3 are both foreclosable and only Loan #3 is on the list
- **THEN** the keeper forecloses Loan #3 and logs Loan #2 as skipped because it is not listed

### Requirement: Every decision is logged without secrets
The keeper SHALL write one JSON line per decision with the ledger, loan id, account, action, LTV, amount and transaction hash or skip reason. It MUST NOT log a secret key, and strategy lines MUST carry `simulated: true` when the strategy reports simulated yield.

#### Scenario: Dry run
- **WHEN** the keeper runs without `--execute`
- **THEN** it logs what it would do and submits no transaction
