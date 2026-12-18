# Oriel: product requirements

> Owner: Dylan. Status: **scope locked 2026-12-19** by Dylan (Tier 0, 1 and 2 as listed in D-03; later changes are logged in `docs/OPEN-DECISIONS.md`). Derived from the founder-approved brief `ideas/oriel/IDEA.md` v2 (ideation workspace). Where this PRD and a technical spec disagree, the technical spec owns interfaces and numbers, this PRD owns scope and behavior, and the contradiction goes to `docs/OPEN-DECISIONS.md`.
> Labels: **[V]** verified (source named), **[I]** our design or inference, **[U]** unknown. Decision ids (D-xx) and blocker ids (B-xx) live in `docs/OPEN-DECISIONS.md`. Feature ids F1 to F21, spike ids S1 to S9 and gate ids G0 to G5 are shared by every doc.

## TL;DR

- **One-liner:** Self-custody finance protocol for tokenized fund shares: every asset stays yours.
- **Tagline:** Your shares stay home. You get dollars.
- **What it is:** Oriel turns a holder's account into a programmable, self-custodied vault on Stellar. The first module, **Borrow**, lends USDC against tokenized money-market and treasury fund shares while the shares never leave the holder's own Oriel account. The account itself refuses every outgoing move of pledged shares. The lender gets exactly one power: past a loan-to-value limit, sell just enough shares to an approved buyer in one transaction and return the rest.
- **Genre:** DeFi protocol with a consumer-grade web app (borrower first, lender and operator surfaces second).
- **Scope:** full tiered scope, never reduced for team size (D-03), locked 2026-12-19. Tiers set the order of work, not what is in: Tier 0 (F1 to F10) must work end to end on testnet first (reached G2 on 2026-12-18), then Tier 1 (F11 to F16), then Tier 2 (F17 to F21) as time allows.
- **Primary success condition:** a judge clones the repo, runs one command, and watches the never-cut flow on testnet: connect, Move in, borrow 1,000,000 test USDC in one signature, a refused share transfer (`LienActive`) and a refused lookalike token (`UnknownIssuer`), a NAV mark-down, a one-transaction foreclosure, and a receipt, every step backed by a contract ID or transaction hash on the proof page.

## 1. Problem, users and buyer

### 1.1 The pain

Tokenized money-market and treasury funds hold billions on Stellar, yet their holders cannot use them as money [V, FINDINGS section 3]:
- **Cash is slow.** Redeeming shares waits for business hours. One issuer reports over 40% of instant redemptions happen in evenings, nights or weekends, which is exactly when people need cash and cannot get it.
- **Selling is costly.** Selling a yield-bearing position to raise short-term cash gives up the yield and may trigger tax or mandate issues [I].
- **Moving breaks compliance.** Fund tokens are allowlisted: only accounts the issuer approved may hold them. Sending shares to a lending pool means a new holder, a new approval, and often custody by someone else.
- **The workaround is custodial.** Binance (with Ceffu), Bybit and OKX already accept tokenized fund shares as collateral, but only by holding them [V, FINDINGS section 3]. Institutions pay for that today, with counterparty risk.

### 1.2 Users

| Persona | Job to be done | Pain today | What Oriel gives |
| --- | --- | --- | --- |
| **Fund-share holder** (company treasury, DAO, family office, trader) | Get dollars now without selling the fund | Redemptions wait, selling loses yield, moving shares breaks the compliance setup | USDC in seconds; shares stay in their own approved account |
| **Lender** (USDC holder) | Earn on idle USDC against high-quality collateral | Must trust a custodian or a thin-market oracle | Interest backed by liens on fund shares, NAV-priced, with one-transaction foreclosure |
| **Liquidator** (market maker, approved buyer) | Buy high-quality assets at a known discount | No clean on-chain feed of distressed collateral | A fixed-terms foreclosure with exact numbers |
| **Issuer** of the fund token | Let holders use shares productively without losing control over who holds them | Collateral programs move shares to custodians | Collateral that never leaves an issuer-approved account |
| **Keeper** (any person or bot) | Earn by keeping the system safe | | A permissionless foreclose call that only succeeds when the rules allow it |
| **AI agent or app** acting for a holder (Tier 1) | Borrow, repay and check health within limits | Raw SDK exploration, no guardrails | Typed tools with named refusal codes and an account that enforces limits |

### 1.3 Buyer

The first buyer is the **fund issuer** (pilot partner: it onboards Oriel addresses as approved holders and publishes NAV), then **holders** who pay interest and fees. Lenders are the supply side. The hackathon demo simulates the issuer and is honest about it.

## 2. Insight and necessity

**Insight.** Every lending product asks you to send your collateral somewhere. That is the step that breaks compliance and creates custody. Oriel removes it: the collateral stays where it is, and the holder's own account enforces the lock.

**Why a smart account is load-bearing, not decoration.**
- A normal wallet cannot refuse a transfer: its owner can always sign one. A platform cannot stop that either, which is why platforms take custody. Only an account that runs code can say "these shares cannot move" with nobody to trust [I].
- On Stellar, a custom account's `__check_auth` sees every call it is asked to authorize (contract, function, arguments) and can refuse any of them [V, official complex-account example]. Oriel's lien policy is default-deny over that list.
- Protocol 27 delegated auth (CAP-71) lets the user's existing wallet act as the signer of the Oriel account, so nobody needs a new wallet [V, delegate-auth example].
- Foreclosure is an atomic on-chain settlement: the liquidator pays, the pool is repaid and just enough shares move, in one transaction or not at all.

**Removal test.** Delete the chain and nothing remains: the lock is the account's authorization logic and the foreclosure is atomic settlement [I].

**When something simpler wins.** If a holder is happy to hand shares to a custodian, a centralized exchange program is simpler. If the asset is not allowlisted or not NAV-priced, a normal pooled lending market (Blend) is simpler. Oriel is for allowlisted, NAV-priced fund shares whose holders want to keep custody [I].

## 3. Product shape

Oriel has three layers [I, IDEA section 3]:

1. **Oriel Account (foundation):** a self-custody smart account with a policy engine. One per wallet, at an address derived from the wallet, so it is known before it is deployed. Owners sign with an existing Stellar wallet (Tier 0) or a passkey (Tier 1). Third parties only ever get narrow, enforced powers.
2. **Modules:** Borrow (Tier 0); Autopilot Protect and Earn (Tier 1); Route, advanced strategies, Touchstone price guard, Clawback Clock and sealed-bid auction (Tier 2).
3. **Surfaces:** a web app for borrowers, lenders, keepers, the simulated issuer and judges (proof page), plus typed agent tools (Tier 1).

```mermaid
flowchart LR
  W["Existing wallet signs"] -->|one signature| A["Oriel account"]
  A -->|"lock + loan request"| M["Oriel market"]
  M -->|USDC| A
  P["Lenders"] -->|USDC| M
  N["NAV feed"] --> M
  K["Keeper"] -->|"foreclose when LTV >= 90%"| M
  M -->|"release just enough shares"| A
  A -->|shares| L["Approved liquidator"]
  L -->|USDC| M
  A -. "refuses every other move of pledged shares" .-> X["Any other transfer"]
```

## 4. UX principles (seamless by default)

Dylan's bar for this product is a premium, low-friction experience. These rules bind every screen [I, D-04]:

1. **Fewest possible wallet prompts.** Signature budget for the happy path below. Anything that needs no owner signature (account deployment, issuer authorization on testnet, NAV reads) happens silently in the background with a visible status, never as an extra prompt.
2. **The number first.** Every action screen leads with the outcome in plain words and numbers: "Borrow 1,000,000 USDC. Your 1,200,000 shares stay in your account." Rate, LTV, liquidation NAV and fees sit one line below, never hidden.
3. **Refusals are features.** A refused transaction is shown as proof, with the contract's reason in plain English, the error name and the transaction hash when one exists.
4. **Every state is real.** Each transaction walks through idle, building, awaiting signature, submitted, confirmed, or refused or failed with a recovery action. No fake progress, no fixture data shown as live. Optimistic UI is allowed only for local intent (for example a disabled button), never for balances.
5. **Simulated means labelled.** Anything we simulate (fund token, NAV, issuer, liquidator, stand-ins) carries a visible "simulated" badge, the same wording as the README.
6. **Code plus issuer, never a ticker alone.** Assets always show code and a shortened issuer, so lookalike tokens are obvious.
7. **Desktop and mobile.** Every P0 screen works at 375, 768 and 1440 px wide, keyboard reachable, readable contrast, reduced-motion respected. Visual design comes later from Dylan's references (no design doc yet).

**Signature budget (happy path, Tier 0) [I, verified by spikes S1 and S4]:**

| Step | Owner wallet prompts | Background (no prompt) |
| --- | --- | --- |
| Connect wallet | 0 (connect approval only) | Derive the Oriel address; check whether it is deployed and issuer-authorized |
| First-time testnet setup (judge path) | 1 (fund-share trustline), or 0 if test shares are issued straight into the Oriel account | Friendbot XLM, simulated issuer authorizes wallet and Oriel address, mints test shares |
| Move in | 1 | Deploy the Oriel account first if needed (no owner signature, fee paid by the demo server on testnet; fallback: one extra prompt) |
| Borrow | 1 | |
| Repay and close | 1 | |

Target: **from a funded wallet to USDC in two prompts** (Move in, Borrow).

## 5. Features

Each feature lists: outcome, behavior, rejections, dependencies, acceptance, what it earns, real or simulated, decisions and spikes, and screens. Exact signatures, error numbers and math live in `docs/technical/SMART-CONTRACT.md`; the SDK surface lives in `docs/technical/ARCHITECTURE.md`. Hours are [I] estimates from the brief.

### 5.1 Tier 0: must work end to end (P0, never cut)

#### F1. Oriel account with wallet login and the lien policy (P0, about 20 h)
- **Outcome:** the user's existing Stellar wallet controls an Oriel account, and that account refuses to let pledged shares move.
- **Behavior:**
  - The owner's wallet (a G-address) is the account's signer through Protocol 27 delegated auth: the wallet signs, the account accepts.
  - The account keeps a record of liens: per asset, the loan and the pledged amount.
  - Every authorization the account gives is checked call by call (default-deny over pledged assets):
    1. any call to a pledged asset's contract is refused (`LienActive`);
    2. changing signers, guardian, policy or code is refused while any lien exists (`AccountLocked`);
    3. `approve` on any token other than the borrowed stablecoin is refused (`ApprovalDisabled`), which closes the allowance bypass;
    4. everything else is allowed if the signer is valid.
  - Only the registered market may record or release a lien, and only inside a checked foreclosure may it send shares to a liquidator.
  - Reading balances never needs authorization and is never blocked.
- **Rejections:** `LienActive`, `AccountLocked`, `ApprovalDisabled`, `NotMarket`, `LienExceedsBalance`, `UnknownDelegate`, `NoDelegates`.
- **Depends on:** spikes S2 (the account can refuse a transfer of the asset), S3 (the account can still release to a liquidator), S4 (a standard wallet signs for the account). Account base choice D-05 (owner Bagas).
- **Acceptance:** with a lien active, an owner-signed transfer of the pledged shares is refused on testnet with `LienActive` and the refusal is visible on SC-03 with its decoded reason; a signer change is refused with `AccountLocked`; an `approve` on the share token is refused with `ApprovalDisabled`; after repay and close, the same transfer succeeds. Unit tests cover each deny rule.
- **Earns:** Innovation (the account is the lock), Working product, Code quality.
- **Real or simulated:** real contract on testnet.
- **Decisions and spikes:** D-03, D-05; S2, S3, S4.
- **Screens:** SC-01, SC-03.

#### F2. Account factory: one deterministic account per wallet (P0, about 4 h)
- **Outcome:** connecting the same wallet always shows the same Oriel account, and its address is known before it exists.
- **Behavior:** the factory deploys the account at an address derived from the owner's address. The app computes the address client-side, shows it at once, and deploys on first use. The market only accepts accounts built by the factory.
- **Rejections:** deploying twice returns the existing account (no error, idempotent) [I]; a non-factory account calling the market is refused (`NotOrielAccount`).
- **Depends on:** F1.
- **Acceptance:** the app shows the same address before and after deployment; a reconnect shows the same account; a hand-deployed lookalike account cannot open a loan.
- **Earns:** Working product, UX.
- **Real or simulated:** real.
- **Decisions and spikes:** D-05; S1 (the issuer can authorize the address before deployment).
- **Screens:** SC-01.

#### F3. Move in and Move out (P0, about 6 h)
- **Outcome:** one tap moves fund shares from the wallet into the Oriel account, and unpledged shares or USDC can always come back.
- **Behavior:** Move in is a standard token transfer from the wallet to the Oriel address, amount prefilled, deployment folded in silently. The app watches the balance and advances when it lands. Move out sends unpledged shares or USDC back to the wallet. Precondition: the issuer authorized the Oriel address (testnet: our simulated issuer does it automatically and labels it). A "receive straight into Oriel" path (issuer mints test shares directly into the account) exists for the judge path and mirrors the roadmap item "buy straight into Oriel".
- **Rejections:** Move out of a pledged asset is refused (`LienActive`, Tier 0 freezes the whole asset; Tier 1 F14 frees the surplus); issuer has not authorized the address: shown as a blocking setup state with the fix, not as a failed transfer.
- **Depends on:** F1, F2, F10.
- **Acceptance:** after Move in the Oriel balance equals the moved amount and the wallet balance drops by the same; Move out of unpledged USDC succeeds; Move out of pledged shares is refused with `LienActive`.
- **Earns:** Working product, UX.
- **Real or simulated:** real transfers of a simulated asset.
- **Decisions and spikes:** S1.
- **Screens:** SC-01, SC-03.

#### F4. Asset registry and issuer pinning (P0, about 5 h)
- **Outcome:** only the exact fund share the market was configured for is accepted; a token with the same ticker from another issuer is refused.
- **Behavior:** the market holds a configuration per collateral asset: token contract, asset code and issuer, max LTV, liquidation LTV, discount, foreclosure fee, NAV feed, max NAV age, enabled flag. A collateral asset is identified by the exact token contract that wraps the exact (code, issuer) pair. The UI and agent tools always show code plus issuer.
- **Rejections:** `UnknownIssuer` (token not registered, including lookalikes), `AssetDisabled`.
- **Depends on:** F10 (the scripts create a lookalike token with the same code and another issuer).
- **Acceptance:** a borrow attempt with the lookalike token is refused with `UnknownIssuer` and the refusal shows on SC-03 ("Try a lookalike token"); the real token passes.
- **Earns:** Innovation (issuer pinning against a live scam pattern: 10,994 accounts paid for lookalike tokens [V, FINDINGS section 3]), Working product.
- **Real or simulated:** real registry; the lookalike token is a labelled test token.
- **Decisions and spikes:** D-10 (parameters).
- **Screens:** SC-02, SC-03.

#### F5. NAV feed with staleness pause and step limit (P0, about 5 h)
- **Outcome:** collateral is priced from the issuer's NAV, never from a thin market, and the market stops when it cannot trust the price.
- **Behavior:** the feed stores price, timestamp and publisher per asset (7 decimals). Only the registered publisher updates. An update that moves the price more than the step limit (default 5%) is rejected unless an explicit override flag is set. Every read returns the price's age; past the asset's max age (default 72 hours, covering weekends) the market pauses that asset: no new borrows and no foreclosure. Collateral is always valued at `min(pledged amount, account balance)`, so an issuer clawback shows in health at once.
- **Rejections:** `NotPublisher`, `StepTooLarge`, market-side `NavStale`.
- **Depends on:** nothing.
- **Acceptance:** the issuer console's mark-down from 1.0000 to 0.9550 lands; the next mark-down to 0.9000 (a 5.76% move) is refused with `StepTooLarge` (#401) unless sent with the override flag, which the console shows explicitly; a stale NAV blocks a borrow with `NavStale`. Observed live on testnet 2026-12-18 (receipts B06 to B08).
- **Earns:** Innovation and Market fit (the 10.2M USD thin-market exploit lesson, FINDINGS section 4), Working product.
- **Real or simulated:** real contract; the NAV values and the publisher are simulated and labelled.
- **Decisions and spikes:** D-10.
- **Screens:** SC-02, SC-03, SC-07.

#### F6. Lending pool with interest index and reserves (P0, about 12 h)
- **Outcome:** lenders deposit USDC and earn interest; borrowers draw from the pool.
- **Behavior:** deposits mint pool shares at the current exchange rate; withdrawals return USDC at that rate, limited by available cash. Variable rate with a kink: base 2%, plus 6% times utilization up to 80%, then a steep 60% slope. Interest accrues per second through a borrow index. 10% of interest goes to reserves, which absorb bad debt first. Origination fee 0.25% of each draw, added to debt.
- **Rejections:** `PoolCashLow` (draw larger than available cash); withdrawal above available cash is refused.
- **Depends on:** test USDC (spike S6: real testnet USDC if possible, else a labelled stand-in).
- **Acceptance:** deposit, borrow and withdraw move balances exactly as the pool state predicts; the rate rises with utilization; property tests show pool accounting stays consistent across random sequences.
- **Earns:** Working product, Code quality.
- **Real or simulated:** real pool; USDC real on testnet if S6 passes, else labelled.
- **Decisions and spikes:** D-10; S6.
- **Screens:** SC-02, SC-05.

#### F7. Borrow, borrow more, add and release collateral, repay, close (P0, about 10 h)
- **Outcome:** the full loan lifecycle in single signatures.
- **Behavior:** `open_loan` in one transaction signed once by the owner: checks (asset registered and enabled, NAV fresh, account built by the factory), records the lien inside the account (which confirms the shares are really there), checks the debt stays within max LTV (85%), pays USDC into the Oriel account, emits an event with every number. Also: borrow more, add collateral, release collateral (only if LTV stays under max), repay any amount (anyone may repay), repay and close (clears debt and releases the lien).
- **Rejections:** `OverMaxLtv`, `NavStale`, `AssetDisabled`, `UnknownIssuer`, `PoolCashLow`, `LienExceedsBalance`, `LoanNotFound`.
- **Depends on:** F1, F2, F4, F5, F6.
- **Acceptance:** with 1,200,000 shares at NAV 1.0000 the borrow screen shows a max of 1,020,000 USDC; borrowing 1,000,000 lands in one signature and the account's USDC balance rises by exactly that; an over-limit borrow is refused with `OverMaxLtv`; repay and close lifts the lock and the earlier refused transfer now succeeds.
- **Earns:** Working product (the "1,000,000 USDC in about 5 seconds" beat).
- **Real or simulated:** real.
- **Decisions and spikes:** D-10.
- **Screens:** SC-02, SC-03.

#### F8. Foreclosure, including the bad-debt path (P0, about 10 h)
- **Outcome:** an unsafe loan is closed in one transaction that sells only what the debt needs and returns the rest to the owner.
- **Behavior:** anyone may call foreclose. It succeeds only if the liquidator is allowlisted (and issuer-authorized to hold the shares), NAV is fresh, and LTV is at or above the liquidation LTV (90%). The liquidator authorizes paying USDC. Payoff = debt plus the 1% foreclosure fee; the liquidator's price = NAV less the 3% discount; shares sold = the smaller of all collateral and `ceil(payoff / price)`. In one transaction: liquidator pays, pool repaid, fee to reserves, the account releases exactly those shares to the liquidator, the lock clears, every unsold share stays in the owner's account. If collateral does not cover the payoff, all of it is sold, reserves then lenders absorb the shortfall, and a `BadDebt` event says how much.
- **Rejections:** `NotForeclosable`, `LiquidatorNotAllowed`, `NavStale`, `CollateralFrozen` (from preflight; a failed foreclosure changes nothing).
- **Depends on:** F1, F5, F6, F7; spike S3.
- **Acceptance:** with the demo numbers the receipt on SC-03 shows shares sold, USDC paid, fee, debt cleared and shares returned, matching the formula in SMART-CONTRACT.md; a foreclose on a healthy loan is refused with `NotForeclosable`; a non-allowlisted liquidator is refused.
- **Earns:** Innovation (foreclose-only lender power), Working product.
- **Real or simulated:** real contract; the liquidator is a labelled demo key.
- **Decisions and spikes:** S3.
- **Screens:** SC-03, SC-06.

#### F9. Web app (P0, about 30 h)
- **Outcome:** every Tier 0 action is doable and provable from the browser, and a judge can follow the story without reading code.
- **Behavior:** screens SC-00 to SC-03 and SC-05 to SC-08 (section 7), built on the locked stack (D-04): Next.js, TypeScript, Tailwind, Stellar Wallets Kit with Freighter as the main tested wallet. The app talks to chain only through `packages/sdk`. A clearly labelled fixture mode lets UI work start before contracts deploy; it is never shown as live data. Demo actors (simulated issuer, liquidator, keeper) run only through server-side testnet routes (D-09).
- **Rejections:** every refusal from F1 to F8 decoded into plain English with its error name.
- **Depends on:** F1 to F8 interfaces (gate G0), F10 deployment (gate G2).
- **Acceptance:** the never-cut demo (section 8) runs on testnet from the browser; each P0 screen renders its empty, loading, error and success states at 375, 768 and 1440 px; no secret in the client bundle.
- **Earns:** Working product, Market fit (clarity), Code quality.
- **Real or simulated:** real app; fixture mode labelled.
- **Decisions and spikes:** D-04, D-09; S4.
- **Screens:** all Tier 0 screens.

#### F10. Testnet fund token, deploy, seed and demo scripts (P0, about 8 h)
- **Outcome:** one command creates the world: tokens, contracts, liquidity and actors, and the demo can be replayed.
- **Behavior:** scripts create the simulated fund share (a classic Stellar asset with authorization required, revocable and clawback enabled, like real fund tokens, wrapped by its Stellar Asset Contract), a lookalike token with the same code and another issuer, test USDC if needed (S6), deploy all contracts, write `deployments/testnet.json`, regenerate TypeScript bindings, seed the pool, allowlist and authorize the liquidator, and run the scripted demo (including the refusals) writing every transaction hash to a receipts file for the proof page.
- **Rejections:** scripts stop with a clear message on missing env or failed step; they never print secrets.
- **Depends on:** contracts F1 to F8.
- **Acceptance:** on a fresh clone with the documented env, the deploy and demo commands finish and the proof page lists real contract IDs and hashes that open on a testnet explorer.
- **Earns:** Working product (reproducibility), Code quality.
- **Real or simulated:** real deployments of simulated assets, labelled.
- **Decisions and spikes:** S1, S6.
- **Screens:** SC-07, SC-08.

### 5.2 Tier 1: should have (P1, after Tier 0 is recorded at G4)

| Id | Feature | Outcome | Key rules and rejections | Depends on | Acceptance | Spike | Screen |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F11 | **Autopilot Protect** (about 10 h) | The owner is not liquidated just because they were asleep | One-signature setup: warning LTV (87%), max per rescue, max per day, a USDC rescue buffer inside the account (outflows below it refused, except a rescue repay), a helper key. Helper may only call `repay` from the buffer and `add_collateral` from free shares. Market refuses a rescue unless LTV is at or above the warning level and NAV is fresh (`RescueNotAllowed`); anything else by the helper is `HelperScopeViolation`. Rescue at 87%, foreclosure only at 90% | F1 to F8 | Demo: after the first mark-down the helper repays from the 20,000 buffer, the loan stays open, the rescue log shows the tx; a helper transfer to any other address is refused | | SC-04 |
| F12 | **Autopilot Earn** (about 10 h) | Borrowed USDC can work in approved strategies | Strategy adapter interface (deposit, withdraw, value, risk label, yield hint) and one safe strategy; owner picks allowed strategies and caps; helper may only deposit or withdraw within caps (`StrategyNotAllowed`, `CapExceeded`); buffer never deployed; net carry shown (strategy yield minus loan interest), measured and labelled, no return promises | F11 | Deposit and withdraw from the account to the strategy and back; over-cap refused | S8 | SC-04 |
| F13 | **Passkey login and sponsored fees** (about 10 h) | Sign with a fingerprint; no XLM needed for fees | Passkey (WebAuthn P-256) as an additional signer; relayer pays fees via fee-bump | F1 | A fresh passkey signs a borrow; a sponsored call lands | S4, S7 | SC-01 |
| F14 | **Free surplus** (about 4 h) | Shares above the pledge (for example new dividend shares) can move | Policy allows a move only if the remaining balance stays at or above the total pledged | F1 | Moving the surplus succeeds; moving one share more is refused | | SC-03 |
| F15 | **Agent tools and MCP server** (about 8 h) | An AI agent can quote, borrow, repay and check health within limits | Tools: `quote_loan`, `open_loan`, `repay`, `release`, `loan_status`, `set_autopilot_policy`, `autopilot_status`, each returning explicit refusal codes; transactions built for the owner to sign or run within the helper policy; a measured token benchmark vs raw SDK exploration, reported honestly | F7, F11 | An MCP client completes quote, borrow, status; a refused quote returns the refusal code | | none (README) |
| F16 | **Guardian veto with ML-DSA** (about 12 h) | Theft of the owner key can be undone | Outgoing transfers of the borrowed stablecoin above a threshold are queued for a delay (10 minutes on testnet); the guardian (post-quantum ML-DSA key) can cancel; after the delay anyone can execute | F1 | Large transfer queues; guardian cancels; small transfer passes | S5 (else Ed25519 guardian and no post-quantum claim) | SC-03 |

### 5.3 Tier 2: stretch (only when Tier 0 and Tier 1 are green)

| Id | Feature | Outcome | Spike or note |
| --- | --- | --- | --- |
| F17 | Route: payee limits and auto-repay | Borrowed USDC can only go to listed payees within caps and expiry; a share of incoming USDC repays the loan through a permissionless sweep | Supporting feature; spend limits are a crowded field cluster |
| F18 | Advanced strategies: Zenex hedge or funding capture, and the "best earn" agent | Measured, labelled strategy yields; the agent ranks allowed strategies within caps, never invents venues | S9 |
| F19 | Touchstone price guard and exploit replay | Issuer NAV bounded by a market sanity band; named refusals (`DepthTooThin`, `OutsideNavBand`, `NavStale`, `SignatureInvalid`); a two-pool testnet replay of the thin-market pattern (never claimed as a recreation of the loss) | Fresh pools deployed for the replay |
| F20 | Clawback Clock | The fund token's admin becomes a contract: clawbacks and freezes must be announced and wait 24 hours; a 2-of-3 plus ML-DSA emergency path with an on-chain reason | Our testnet issuer only |
| F21 | Sealed-bid liquidator auction | Allowlisted liquidators bid in a short sealed window; the owner gets the surplus | Cut first |

### 5.4 Cut order

If time tightens, cut in this order: **F21, F17, F20, F18, F19, F16, F15, F14, F13, F12.** Never cut F1 to F10. F11 (Protect) is the last Tier 1 item to cut [V, IDEA section 9]. Working product carries 30 points and breaks ties. A cut is a recorded decision in `docs/OPEN-DECISIONS.md`, never a silent drop.

## 6. User flows

Each step names its screen. Failure branches are part of the flow, not an afterthought.

### UF-1. First visit and connect (SC-00, SC-01)
1. SC-00: the visitor reads the one-liner, the 30-second story and the real vs simulated table, then taps **Launch app**.
2. SC-01: **Connect wallet** opens the Stellar Wallets Kit picker; Freighter is listed first.
3. The app derives the Oriel address from the wallet and shows it at once with a status: not deployed, deployed, issuer-authorized or not.
4. Testnet setup card (labelled simulated): fund the wallet with test XLM (Friendbot), get test fund shares (one trustline signature, or zero if issued straight into the Oriel account), issuer authorization of wallet and Oriel address.
- **Failures:** wallet not installed (show install links and the supported list); wallet on the wrong network (show how to switch to testnet); wallet rejects connection (stay on SC-01 with a retry); RPC unreachable (banner with retry, no fake data).

### UF-2. Move in (SC-01)
1. SC-01 shows wallet shares and Oriel shares side by side, with **Move in** prefilled to the full wallet balance.
2. If the Oriel account is not deployed, the app deploys it first in the background (status line "Creating your Oriel account").
3. The owner signs one transfer. The card walks through submitted and confirmed, then shows both balances updated and the tx hash.
- **Failures:** issuer has not authorized the Oriel address (blocking setup state with the fix); insufficient XLM for fees (Friendbot link); wallet rejects (nothing moved, retry).

### UF-3. Borrow (SC-02)
1. SC-02 lists collateral with code plus issuer, NAV and its age, and the max borrow (85% LTV).
2. The owner picks an amount (default 1,000,000 USDC). The summary updates live: rate, resulting LTV, liquidation NAV, origination fee, and "your shares stay in your account".
3. One signature. Within seconds the USDC lands in the Oriel account; the screen moves to SC-03 with a success receipt and tx hash.
- **Failures:** `OverMaxLtv` (amount capped, explained), `NavStale` ("prices are paused until the issuer publishes a fresh NAV"), `PoolCashLow` (max available shown), `AssetDisabled`, wallet rejects.

### UF-4. Prove the lock (SC-03, demo mode, labelled)
1. **Try to move my shares:** the owner signs a transfer of pledged shares; the chain refuses with `LienActive`; SC-03 shows the decoded reason and the transaction hash when the refused transaction landed on-chain.
2. **Try a lookalike token:** a borrow against the lookalike token (same code, other issuer) is refused with `UnknownIssuer`.
- **Note:** a refusal has an on-chain hash only if the enforcing submission actually lands; if only simulation rejects, the UI says so and shows no hash [I, spike S2].

### UF-5. Manage the loan (SC-03)
1. Health bar (green under 87%, amber from 87%, red from 90%), debt with live interest, liquidation NAV, history.
2. Actions: borrow more (SC-02), add collateral, release collateral, repay, repay and close.
3. Repay and close lifts the lock; the earlier refused transfer now succeeds; Move out is available.
- **Failures:** release that would breach max LTV (`OverMaxLtv`), repay more than owed (capped to debt).

### UF-6. Lend (SC-05)
1. Pool state: total supplied, borrowed, utilization, current borrow and supply rates, reserves.
2. Deposit USDC (one signature) and receive pool shares; withdraw up to available cash.
- **Failures:** withdrawal above available cash (max shown).

### UF-7. Stress, foreclosure and receipt (SC-07, SC-06, SC-03)
1. SC-07 (simulated issuer, labelled): mark NAV down to 0.9550. Health turns amber (`AtRisk`).
2. (Tier 1) Autopilot rescue repays from the buffer; the loan stays open (UF-10).
3. SC-07: try 0.9000 without the override flag and show the `StepTooLarge` refusal, then send it with the explicit override flag (the move is 5.76%, above the 5% step limit). Health turns red (`Foreclosable`).
4. SC-06: the keeper sees the loan as foreclosable with expected proceeds and presses **Foreclose** (the demo liquidator authorizes the payment).
5. SC-03 receipt: debt cleared, shares sold, price, fee, shares returned to the owner, tx hash.
- **Failures:** NAV stale (foreclosure paused, explained), loan healthy (`NotForeclosable`), liquidator not allowed.

### UF-8. Move out (SC-01, SC-03)
1. With no lien (or only on another asset), the owner moves shares or USDC back to the wallet in one signature.
- **Failures:** pledged asset (`LienActive`).

### UF-9. Verify everything (SC-08)
1. Every contract ID with explorer links, every demo transaction hash grouped by story beat, the real vs simulated table, network and commit.

### UF-10. Autopilot (SC-04, Tier 1)
1. Arm Protect **before opening a loan** (policy changes are locked while a lien exists, `AccountLocked`): warning LTV, buffer amount (20,000 in the demo), caps, helper key. One signature. Whether Protect may also be armed or tightened during a live loan is open for Bagas (SMART-CONTRACT.md section 6).
2. A rescue happens at or above 87%; the log shows each rescue with its tx.
3. Earn: choose allowed strategies and caps; see net carry, labelled.

### UF-11. Agent (Tier 1)
1. An MCP client calls `quote_loan`, then `open_loan` (returns a transaction for the owner to sign), then `loan_status`.

## 7. Screens

Columns match `docs/screens/README.md` (created later by `/fe`).

| Id | Screen | Goal | Priority | Slice | Status |
| --- | --- | --- | --- | --- | --- |
| SC-00 | Landing | Explain Oriel in 10 seconds and show what is real vs simulated | P0 | 1 Story | planned |
| SC-01 | Connect and Move in | Connect a wallet, see the Oriel account, move shares in or out | P0 | 2 Account | planned |
| SC-02 | Borrow | Borrow USDC against shares with every number visible | P0 | 3 Borrow | planned |
| SC-03 | Loan detail | Health, actions, receipts and the refusal proofs | P0 | 3 Borrow | planned |
| SC-04 | Autopilot | Arm rescue, see the log, manage strategies and net carry | P1 | 6 Autopilot | planned |
| SC-05 | Earn (lenders) | Deposit and withdraw USDC, see utilization and rates | P0 | 4 Pool | planned |
| SC-06 | Keeper | See foreclosable loans and foreclose through the demo liquidator | P0 | 5 Stress | planned |
| SC-07 | Issuer console (simulated) | Set NAV, authorize holders, issue test shares; clawback in Tier 2 | P0 | 5 Stress | planned |
| SC-08 | Proof page | Every contract ID, tx hash and the real vs simulated table for judges | P0 | 7 Proof | planned |

Per screen (data shown and its kind; user; entry and exit):
- **SC-00:** static story and the real vs simulated table; visitor and judge; entry from the URL, exit to SC-01.
- **SC-01:** wallet address and network (wallet), Oriel address and deployment status (on-chain read), share and USDC balances in wallet and account (on-chain read), Move in and Move out (wallet action), testnet setup card (server demo action); borrower; entry from SC-00, exit to SC-02.
- **SC-02:** collateral with code plus issuer, NAV and age (on-chain read), max borrow, rate, LTV and liquidation NAV (computed from reads), borrow (wallet action); borrower; entry from SC-01 or SC-03, exit to SC-03.
- **SC-03:** loan state, health, debt, history (on-chain reads and events), repay, release, add collateral, borrow more, close (wallet actions), refusal demo buttons (wallet actions, labelled), receipts (observed tx results); borrower; entry from SC-02, exit to SC-01 or SC-04.
- **SC-04:** rescue policy, buffer, rescue log, strategies and net carry (on-chain reads, labelled measurements), arm and edit (wallet action); borrower; Tier 1.
- **SC-05:** pool totals, utilization, rates, reserves, the user's pool shares (on-chain reads), deposit and withdraw (wallet actions); lender; entry from navigation.
- **SC-06:** loans with LTV and expected foreclosure proceeds (on-chain reads), foreclose (server demo action with the demo liquidator, labelled); keeper; entry from navigation or SC-03.
- **SC-07:** current NAV and age, step limit, holder authorizations (on-chain reads), set NAV with override, authorize holder, issue test shares (server demo actions, labelled simulated); simulated issuer; entry from navigation.
- **SC-08:** contract IDs, wasm hashes, transaction hashes by beat (deployment file and receipts file), real vs simulated table (static); judge; entry from navigation and README.

## 8. Never-cut demo

Core run 90 seconds; video 2 to 3 minutes. Numbers from the brief; exact values with interest and fees are computed by the demo script and printed in the receipt [I, SMART-CONTRACT.md worked examples].

| Time | On screen | Say | Proof shown |
| --- | --- | --- | --- |
| 0:00 | Clock "Sunday 03:12", redemptions "closed", wallet with 1,200,000 shares | "Sunday night. I need dollars and I will not sell." | |
| 0:08 | Connect wallet, Oriel account appears, tap Move in; (Tier 1) Autopilot armed with a 20,000 buffer before borrowing | "My main wallet stays untouched." | Move-in tx hash |
| 0:15 | Tap Borrow; USDC balance rises by 1,000,000 in about 5 seconds | "1,000,000 dollars in 5 seconds. The shares never moved." | Borrow tx hash |
| 0:30 | "Try to move my shares" | "Now I try to take them out." | Refusal `LienActive`, with the hash of the failed transaction (it lands on-chain as FAILED) |
| 0:38 | "Try a lookalike token" | "A scam token with the same ticker." | Refusal `UnknownIssuer` (a simulation result: no transaction hash is claimed) |
| 0:46 | Issuer console marks NAV to 0.9550; health amber | "A stress scenario. This is simulated." | NAV update tx |
| 0:56 | (Tier 1) Autopilot repays from the buffer; loan stays open | "Autopilot caught it while I slept." | Rescue tx hash |
| 1:06 | NAV to 0.9000 (first refused with `StepTooLarge`, then the override shown), health red; keeper presses Foreclose | "Anyone can trigger it, but only one thing can happen." | Foreclosure tx |
| 1:20 | Receipt: debt cleared, remaining shares stay with Alice | "Alice keeps what is left." | Receipt |
| 1:30 | (Tier 1) Net carry panel, then roadmap | "And her borrowed money can work for her." | Strategy position (labelled) |

**Tier 0 version** (if Tier 1 is not ready): skip the Autopilot beats. This is the exact sequence recorded live on testnet on 2026-12-18 (`deployments/testnet-demo-receipts.json`, 12 beats). Alice moves in 1,200,000 simulated fund shares and draws 1,000,000 USDC; debt is 1,002,500 including the 0.25% origination fee and LTV is 83.54%. NAV 1.0000 to 0.9550 lands (LTV 87.47%, `AtRisk`). NAV 0.9550 to 0.9000 is refused with `StepTooLarge` (#401), then lands with the override flag (LTV 92.82%, `Foreclosable`). The keeper forecloses: about 1,159,822.55 shares are sold, about 1,012,525.09 USDC proceeds, 10,025.00 USDC fee, bad debt 0, and 40,177.45 shares go back to Alice, who moves them out. Amounts are 7-decimal integers on chain; the script prints exact values. Never mark straight from 1.0000 to 0.9000: that is a 10% step and is refused unless the override flag is set.

**Alternative ending:** repay and close; the lock lifts; the shares were never anywhere else.

**Adversarial checks visible in the demo:** pledged-share transfer refused, lookalike token refused, over-limit borrow refused, foreclose on a healthy loan refused.

## 9. Non-goals and scope cuts

**Roadmap slide only (not built):** fixed-rate loans, risk tranches, liquidator marketplace, partner lender liquidity adapters, real buy-straight-into-Oriel purchases, issuer-side partial freeze, multi-asset baskets, real issuer pilot, audit and mainnet, pay and settle modules.

**Not built at all:** real fund purchases and KYC (test shares are minted), real money, mainnet, audits; quantum canary, confidential tokens, a standalone post-quantum account; cross-chain exit, private netting, corridor prefunding, a DEX; our own token, fiat ramps, a mobile app, governance; borrowing against volatile tokens (one collateral type: allowlisted fund shares); any promise of yield or returns; using other lending platforms' liquidity [V, IDEA section 19].

Do not add features outside this PRD without a decision from Dylan (D-03).

## 10. Success and business essentials

**Hackathon success (measurable):** a fresh clone runs the never-cut flow on testnet; every claim in the README links to a contract ID or tx hash; Tier 0 recorded by 2026-12-24 (G4); top-10 placement [I, uncalibrated estimate in the brief: top 10 about 45%, podium about 20%].

**Business model [I, no rates measured]:**
- Revenue: share of interest (10% reserve factor), 0.25% origination fee, 1% foreclosure fee. No custody revenue.
- Customers: fund-share holders needing after-hours liquidity; USDC lenders seeking RWA-backed yield; liquidators.
- Pricing hypothesis: variable rate set by utilization, competitive with custodial exchange collateral programs, priced lower because no custodian sits in the middle [I].
- Operating costs: NAV publishing integration with each issuer, an audit before mainnet, keeper infrastructure, frontend hosting.
- Distribution: pilot with one issuer (it authorizes Oriel addresses and publishes NAV), then wallet and agent integrations.
- Liquidity cold start: the team seeds the pool for the demo; a launch lender for a pilot; idle pool cash can earn through the strategy adapter.
- Why now: tokenized assets past 5B USD on Stellar, a securities depository targeting tokenized collateral on Stellar in H1 2027, exchanges already proving demand off-chain [V, FINDINGS section 3].

**Next 90 days after the hackathon [I]:** talk to two issuers active on Stellar about a pilot; audit scope for account, market and NAV feed; NAV feed signed by a real issuer; one partner lender.

## 11. Evaluation and evidence

| Criterion (weight) | Artifact that proves it |
| --- | --- |
| Working product (30) | One-command run in README; never-cut flow on testnet; SC-08 with contract IDs and hashes; fresh-clone log |
| Innovation (25) | Refusal tx (`LienActive`) from the account itself; foreclose-only lender power; issuer pinning refusal; honest prior-art table (section 12) |
| Market fit (25) | Section 1 personas and pain with sourced numbers; section 10 business model; issuer pilot path |
| Code quality (20) | Contract tests for every deny rule and the foreclosure math; property tests for pool accounting; typed SDK with refusal decoding; ARCHITECTURE and SMART-CONTRACT specs; lint and typecheck clean; no secrets |

## 12. Prior art and honest differentiation

- **Off-chain collateral programs** (Binance with Ceffu, Bybit, OKX) accept tokenized fund shares: proof of demand, custodial by design. Oriel is the non-custodial, on-chain version.
- **Closest:** KeyStone (repo with tokenized-Treasury collateral "held in place", but on a custodian's books), HiYield (custodial receipt tokens), BLNT V3 (pooled, collateral transferred, unaudited), Caravel (collateral transferred), Nonco (BENJI as derivatives collateral, transferred), Octarine (exit by selling), Koul (keeper plus smart account, not fund collateral). See `docs/research/FINDINGS.md` sections 5 and 11.
- **Our twist:** the collateral stays in the holder's account because the account enforces the lock, and the lender receives one narrowly scoped power instead of custody. Helper keys and strategies follow the same pattern.
- **Claims discipline:** we say "we found no Stellar product that keeps allowlisted fund shares in the holder's own self-custodied account under a lien with a foreclose-only power for the lender", re-checked before submission. Never "first", and never "in-place collateral" alone (KeyStone does that through custodians).

## 13. Risks and guarantees

### 13.1 Real vs simulated (identical in README, UI and every doc)

| Item | Status |
| --- | --- |
| Oriel account, lien policy and refusals, factory, registry and issuer pinning, NAV feed rules, pool and interest, loans, foreclosure, rescue | Real contracts on testnet |
| Wallet signing (and passkey in Tier 1) | Real |
| Fund share token | Simulated asset with the real issuer-flag behavior; labelled |
| NAV values and mark-downs | Simulated; labelled |
| Issuer | Simulated by us; real issuer onboarding is step one of a pilot |
| Liquidator | A demo key we control, authorized by our simulated issuer; labelled |
| USDC | Simulated USDC (a Stellar Asset Contract we issue, labelled). Circle's testnet faucet releases only 20 USDC per 2 hours, too little to seed the pool (S6 fallback, reported by Bagas 2026-12-18) |
| Strategy yield (Tier 1) | Real testnet venue if spike S8 passes, else a labelled stand-in |
| Audits | None. Testnet only |

### 13.2 What Oriel guarantees, and what it does not

- **Guaranteed by the contracts [I, proven by tests and testnet txs]:** pledged shares cannot leave the Oriel account by any owner-signed call, allowance pull or sub-call; only the market can release shares, and only inside a foreclosure that passes every check; a foreclosure sells no more than the debt needs; no borrow and no foreclosure on a stale NAV.
- **Not guaranteed:** the issuer can still claw back or freeze shares (outside our control; health reflects it at once and new borrows pause); NAV is as honest as its publisher; strategies carry venue risk; nothing is audited.

### 13.3 Risks

| Risk | Severity | Mitigation | Owner |
| --- | --- | --- | --- |
| A contract account cannot hold the allowlisted asset, or the policy cannot block it | High | Spikes S1 to S3 first (gate G1); fallback token with the same authorization semantics | Bagas |
| Scope too large for two people | High | Strict tiers, Tier 0 first, fixed cut order, feature freeze 2026-12-27 | Both |
| Wallet signing for a smart account is a time sink | Medium | Spike S4 early; maintained smart-account kit path as fallback | Bagas, Dylan |
| "The fund token is fake" | Medium | Label it; the lock and foreclosure are real on-chain; show the tx | Dylan |
| Novelty challenge (exchanges do this off-chain) | Medium | Pitch as the non-custodial, on-chain version | Dylan |
| Issuer actions cannot be eliminated | Medium | Effective collateral accounting; `CollateralFrozen`; Clawback Clock stretch | Bagas |
| Eligibility and payout | Open | Blockers B-01 (age) and B-02 (payee) | Dylan |
| Name collision for "Oriel" | Low | Blocker B-03 (name check) | Dylan |

**Killer question and answer.** Q: "What is simulated, and show me the transaction where the guarantee holds." A: "The fund token, its NAV and the stress are ours and labelled. The lock, the refusal, the rescue and the foreclosure are real contracts: here is the refusal transaction and here is the foreclosure transaction, both on testnet, linked on the proof page."

## 14. Sources and glossary

**Sources:** `ideas/oriel/IDEA.md` v2 (2026-12-16, founder-approved brief); `docs/HACKATHON.md`; `docs/research/FINDINGS.md`; Stellar docs complex-account and delegate-auth examples (read 2026-12-18).

**Decisions referenced:** D-03 scope, D-04 frontend stack, D-05 account base, D-09 demo actors, D-10 parameters; blockers B-01 to B-03 (all in `docs/OPEN-DECISIONS.md`).

**Glossary:**
- **Fund share:** a token representing a share of a tokenized fund. **NAV** is its net asset value per share, usually published daily.
- **Allowlisted asset:** an asset whose issuer must authorize each holder before it can receive the asset.
- **Oriel account:** the user's smart account; one per wallet, at an address derived from the wallet.
- **Lien (pledge, lock):** a record inside the Oriel account saying "X shares are pledged to loan N"; while it exists the account refuses to move those shares.
- **LTV:** loan-to-value, debt divided by collateral value at the current NAV. Max 85%, warning 87%, liquidation 90% (defaults, D-10).
- **Health:** how far the loan is from foreclosure; green, amber (at or above 87%), red (at or above 90%).
- **Foreclose:** sell just enough pledged shares to an approved liquidator to clear the debt.
- **Refusal:** a transaction the chain rejects with a named reason; Oriel shows refusals as proof.
- **Keeper:** anyone who triggers foreclosure when the rules allow it.
- **Helper key (Tier 1):** a limited key (bot or agent) that can only protect the loan or move money between the account and approved strategies.
- **Delegated auth (CAP-71, Protocol 27):** a smart account forwards its authorization to a registered signer, here the user's existing wallet.
- **Stellar Asset Contract (SAC):** the built-in contract that lets classic Stellar assets be used by smart contracts.
