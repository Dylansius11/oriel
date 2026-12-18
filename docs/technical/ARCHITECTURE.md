# Oriel system architecture

> Frontend stack: LOCKED by Dylan 2026-12-18 (exact versions in section 11). Backend and contract parts: DRAFT recommendation for Bagas to confirm. Nothing built or deployed yet.

## 1. TL;DR | Owner: Dylan

1. [I] Oriel is a Stellar self-custody finance protocol; its first product lends USDC against tokenized fund shares.
2. [I] A connected Stellar wallet controls a deterministic Soroban account; lenders fund the USDC pool, not the borrower's custody.
3. [I] Core invariant: pledged shares never leave the owner's Oriel account except through a checked foreclosure. The invariant governs protocol-controlled outflows; issuer freeze and clawback remain outside Oriel's control.
4. [I] Contracts decide custody, NAV validity and settlement; the SDK translates chain reads, wallet signatures and refusal receipts into screen state.
5. [I] This is a testnet design for Stellar Hacks: Full Orbit. Interface, spikes, deployments and demo execution are not yet evidenced.

[V] denotes sourced evidence with a date; [I] a design, decision or illustrative value; [U] an unverified dependency or outcome. Unless explicitly marked otherwise, the architecture below is [I].

## 2. System and trust boundaries | Owners: Dylan (web, SDK, agent), Bagas (chain, services)

```mermaid
flowchart LR
  subgraph browser["User browser: owner custody"]
    wallet["Stellar wallet: owner signs"]
    client["Next.js client app"]
    sdkb["packages/sdk: browser entry"]
    client --> sdkb
    sdkb <-->|"prepare / ask for signature"| wallet
  end
  subgraph servers["Server and service boundary: no owner keys"]
    next["Next.js server components and route handlers, including /api/demo/*"]
    keeper["Keeper: foreclosure and optional rescue"]
    relayer["Fee relayer: Tier 1"]
    agent["Agent MCP server: Tier 1"]
    sdks["packages/sdk: service and read entry"]
    next --> sdks
    keeper --> sdks
    relayer --> sdks
    agent --> sdks
  end
  subgraph access["Generated client and public network boundary"]
    bindings["packages/contracts-client"]
    rpc["Stellar RPC: Soroban reads, simulation, submission, receipts"]
    horizon["Horizon: classic account and trustline reads"]
    bindings --> rpc
  end
  subgraph chain["Soroban testnet: independent authority checks"]
    factory["oriel-factory"]
    account["oriel-account"]
    market["oriel-market: registry, pool, loan book, foreclosure"]
    nav["nav-feed"]
    share["Fund share SAC: simulated asset"]
    usdc["USDC SAC: stand-in only if S6 fails"]
    strategy["strategies: strategy-adapter and safe-strategy, Tier 1"]
    factory --> account
    account <-->|"account auth and market-only lien calls"| market
    market --> nav
    account --> share
    market --> share
    market --> usdc
    account --> usdc
    account <-->|"allowlist + caps"| strategy
    strategy --> usdc
  end
  client -->|"HTTPS: fixed demo actions, no keys"| next
  sdkb --> bindings
  sdks --> bindings
  sdkb --> rpc
  sdks --> rpc
  sdkb --> horizon
  sdks --> horizon
  rpc --> factory
  rpc --> account
  rpc --> market
  rpc --> nav
  rpc --> share
  rpc --> usdc
```

| Component | Responsibility | Inputs | Outputs | Owned state | Owner | Tier |
| --- | --- | --- | --- | --- | --- | --- |
| Browser wallet adapter | Connect and request owner authorization | Wallet choice, testnet network, prepared signing request | Owner address, signed artifacts or rejection | Session reference only; wallet provider holds key | Dylan | 0; passkey 1 |
| Next.js client | Render screens and terminal transaction evidence | SDK state, signed-in wallet actions, explicit demo operations | Views, actionable errors, proof links | UI state and query cache | Dylan | 0; SC-04 is 1 |
| Next.js server and `/api/demo/*` | Serve proof reads and gate scripted testnet actor actions | Public artifacts, validated demo requests, server signer configuration | Proof data or typed results | No durable app state; server-only key access | Dylan, with Bagas supplying actor setup | 0 |
| `packages/sdk` | Own chain wiring, amounts, read projections, refusal decoding and demo UX API | Config, wallet/service adapters, typed requests | Views, receipts, event pages, signing requests | Per-client transport, cursors; local fixture state only | Dylan | 0; Tier 1 extensions |
| `packages/contracts-client` | Generated contract bindings, never hand-edited | Published specs, WASM, deployment IDs | Typed contract requests and results | Generated files only | Bagas | 0; Tier 1 bindings as enabled |
| RPC/Horizon integration | RPC authoritative for recent Soroban state and transactions; Horizon for classic accounts, trustlines and balances | Requests scoped to configured testnet | Ledger data, simulation and receipts | Provider nodes maintain ledger and history; no Oriel state | Dylan (SDK integration) | 0 |
| `oriel-account` | Owner auth, lien and approvals guard, controlled sale release | Auth contexts, market lien operations, SAC balance | Named refusals, lien transitions, authorized calls | Owner and delegates, market reference, liens, optional rescue/strategy policy | Bagas | 0; policies 1 |
| `oriel-factory` | Derive and deploy one account per wallet | Owner, agreed salt derivation, account WASM | Deterministic address and deployment provenance | Account template and factory provenance | Bagas | 0 |
| `oriel-market` | Registry, pool, loans and atomic settlement | Factory provenance, exact asset identity, NAV, owner/LP/liquidator authorizations | Loan, LP and foreclosure receipts | Asset configs, allowlist, loan book, borrow index, reserves, LP shares | Bagas | 0; rescue 1 |
| `nav-feed` | Publisher and step checks, timestamped NAV | Asset, publisher authorization, NAV update | NAV snapshot or named refusal | Latest NAV, publish time, controls per asset | Bagas | 0 |
| Fund share SAC | Regulated simulated testnet collateral; classic asset with `AUTH_REQUIRED`, `AUTH_REVOCABLE`, `AUTH_CLAWBACK_ENABLED`, wrapped by SAC and created by script, not a crate | Classic asset code and issuer, issuer holder authorization, transfers | Balances and transfer results | SAC balances and authorization; G-address trustlines on classic Stellar | Bagas (test asset) | 0 |
| USDC SAC | Pool funding, draws and repayment | Configured token identity, payer authorizations | Stablecoin balances and transfers | Stablecoin SAC and classic trustlines where applicable | Bagas (testnet integration) | 0 |
| `strategies/` | Standard interface and approved safe strategy | Account, caps, funding or redemption request | Account position and value | Position by account and adapter config | Bagas | 1 |
| Keeper | Find eligible loans; prepare foreclosure or scoped rescue | Market/NAV reads, event cursor, distinct actor signers | Submitted transaction or structured skip/receipt | In-flight work and cursor; ledger is source of truth | Bagas | 0; rescue 1 |
| Relayer | Sponsor allowed fee-bump envelopes | Signed inner envelope and fee limits | Sponsored submission or refusal | Sponsor source and operational limits, not owner auth | Bagas | 1 |
| Agent MCP | Typed tools over SDK, not an authority bypass | Validated requests and signing or scoped helper context | Quote, status, prepared action or receipt | No ownership state or owner secrets | Dylan (confirm with Bagas) | 1 |

[V] Stellar testnet protocol 30, RPC 30.0.1 with captive core 30.0.0, and Horizon 30.0.0 with core 30.1.0 were observed by the lead on 2026-12-18 in [stack evidence](../research/STACK-EVIDENCE.md). Protocol version, host version and SDK package versions are different quantities.

## 3. Demo data flows | Owners: Dylan (UI and SDK), Bagas (chain and actors)

These beats bind to IDEA sections 5.3, 10 and 12.1. The core run is Tier 0 on testnet; Tier 1 rescue is additive, not a precondition for foreclosure. Narrative values are [I] scripted targets, not results. At NAV 1.0000, 1,200,000 shares imply a 1,020,000 USDC collateral debt ceiling at 85% before fees, interest and pool cash. The 1,000,000 USDC draw, about 6% APR and about five seconds are story targets, not guaranteed quote or latency. Live quotes and receipt figures use the configured origination fee, accrued interest and on-chain rounding.

### 3.1 Connect, deterministic address and first use | SC-01

```mermaid
sequenceDiagram
  participant W as Owner wallet
  participant S as Next client and SDK
  participant R as Stellar RPC
  participant F as oriel-factory
  W->>S: Connect and return owner plus network
  S->>S: Derive account address from deployment network, factory and owner salt
  S->>R: Read instance and factory provenance
  alt Wrong wallet network or inconsistent identity
    S-->>W: Switch to testnet or stop on configuration mismatch
  else Verified existing account
    S-->>W: Show deterministic address as ready
  else Not yet deployed
    S-->>W: Show deterministic address and undeployed state
    W->>S: Start first use with ensureAccount
    S->>W: Request deployment authorization as specified at G0
    alt User rejects or deploy fails
      S-->>W: Show not deployed; no successful receipt
    else Deploy succeeds or instance already created
      S->>R: Submit deployment if needed, then confirm provenance
      R->>F: Deploy account at the derived address if absent
      S-->>W: Show account as ready after authoritative read
    end
  end
```

[V] Stellar contract identifiers incorporate the network and contract preimage; the official factory guide uses a salt to deploy an account from installed WASM (2026-12-18 sources below). [I] G0 publishes the precise salt bytes, factory address dependency and derivation test vectors. Connect itself is read-only. Deployment is a first-use step, separate from the actual Move in transfer if the deployment does not already exist; do not count it as part of Borrow's one-signature claim. The issuer can receive the derived address before deployment, subject to S1.
[V] Stellar contract identifiers incorporate the network and contract preimage; the official factory guide uses a salt to deploy an account from installed WASM (2026-12-18 sources below). [I] G0 publishes the precise salt bytes, factory address dependency and derivation test vectors. Client derivation must agree with factory `address_of`; `get_or_deploy` handles first use. Connect itself is read-only. Start account deployment as part of the Move in action where possible and fold deployment into the same signing flow only if the contract/wallet path is proven. Otherwise show the deployment and SAC transfer as explicit substeps of that action; never hide an extra signature or include it in Borrow's one-signature claim. The issuer can receive the derived address before deployment, subject to S1.
### 3.2 Move in | SC-01

```mermaid
sequenceDiagram
  participant W as Owner wallet
  participant S as Next client and SDK
  participant D as Demo issuer route
  participant R as Stellar RPC
  participant T as Fund share SAC
  S->>R: Read canonical share identity, balances and authorization
  opt Testnet demo recipient is not authorized
    S->>D: Request authorization of the verified demo Oriel address
    D->>R: Submit issuer-signed set_authorized
    R->>T: Apply issuer authorization
  end
  alt Recipient still unauthorized or funding insufficient
    S-->>W: Show issuer onboarding or balance requirement
  else Recipient authorized and account ready
    S->>R: Simulate transfer from owner wallet to Oriel account
    S->>W: Request one wallet signature for the transfer
    alt User rejects, simulation fails or chain refuses
      S-->>W: No balance advancement; preserve observed evidence only
    else Transfer confirmed
      S->>R: Submit signed transfer, poll receipt and refresh balance
      R->>T: Move canonical shares into owner's account
      S-->>W: Show confirmed amount and transaction hash
    end
  end
```

[V] The official SAC docs distinguish authorized contract holders from G-address trustlines (2026-12-18). [I] Alice's prefilled Move in amount is 1,200,000 simulated fund shares. Move out is a direct SAC transfer under Oriel account authorization, not an account entry point. A pledged token contract is blocked in Tier 0; stablecoin movement still obeys any account rules and recipient trustline requirements.

### 3.3 Open loan in one owner signature | SC-02

```mermaid
sequenceDiagram
  participant W as Owner wallet
  participant S as Next client and SDK
  participant R as Stellar RPC
  participant M as oriel-market
  participant A as oriel-account
  participant U as USDC SAC
  S->>R: Read quote inputs and simulate open_loan
  alt Quote refuses or simulation fails
    S-->>W: Show named refusal or RPC error without claiming submission
  else Quote is actionable
    S->>W: Present terms and request one owner signature, S4 target
    alt User declines
      S-->>W: Leave loan and balances unchanged
    else Signed request
      S->>R: Submit and poll for ledger result
      R->>M: Invoke open_loan for the account, asset, pledge and draw
      M->>A: Require account authorization and register_lien
      alt Registry, NAV, signer, collateral, LTV or cash check fails
        M-->>R: Reject atomically; no lien or draw persists
        S-->>W: Show decoded refusal and observed hash if available
      else Market accepts
        M->>U: Transfer borrow amount from pool to Oriel account
        M-->>R: Persist loan and emit LoanOpened
        S-->>W: Confirm debt, USDC balance, unchanged shares and hash
      end
    end
  end
```

[I] One prompt is the UX goal and one owner signature is the acceptance target, not a claim about the adapter. S4 must prove how the owner wallet signs CAP-71 delegated authorization and how the envelope is signed and funded. If signing the auth entry and envelope requires two wallet signatures, report it explicitly and take the S4 fallback decision rather than calling two signatures one. A failed ledger transaction can still consume fees; balance invariance here refers to collateral, debt and draw.

### 3.4 Prove refusals | SC-03

```mermaid
sequenceDiagram
  participant W as Owner wallet
  participant S as Next client and SDK
  participant R as Stellar RPC
  participant A as oriel-account
  participant M as oriel-market
  W->>S: Try to move my pledged shares
  S->>R: Simulate the demo transfer in recording-auth mode with no auth entries
  alt Recording simulation supplies usable resources and authorization tree
    S->>W: Confirm explicitly labelled refusal demo and fee; sign valid auth
    alt User declines or submit is rejected before ledger inclusion
      S-->>W: No on-chain refusal claimed
    else Admitted to testnet ledger
      S->>R: Submit signed envelope and poll getTransaction
      R->>A: Enforce account auth and all lien contexts
      A-->>R: LienActive; transfer rolls back
      R-->>S: Failed ledger result, hash and available diagnostics
      S-->>W: Show decoded refusal and failed testnet receipt link
    end
  else Recording simulation or proof path unavailable
    S-->>W: Show actual failure stage, no on-chain refusal claim
  end
  W->>S: Try a lookalike token with the same ticker
  S->>R: Simulate open_loan using the seeded alternate issuer SAC
  R->>M: Run issuer-pinned registry check
  alt Exact token, code and issuer tuple is not registered
    M-->>S: UnknownIssuer from simulation
    opt Ledger proof wanted for SC-08 (same path as LienActive)
      S->>W: Confirm labelled refusal demo; sign
      S->>R: Submit expected-to-fail envelope and poll getTransaction
      R-->>S: Failed ledger result with UnknownIssuer and hash
    end
    S-->>W: Show decoded refusal; hash only if the envelope landed
  else Unexpected acceptance or unrelated failure
    S-->>W: Fail demo check and do not sign or submit
  end
```

[V] Stellar RPC documents `record` as recording authorization without enforcing it and `enforce` as running authorization checks (2026-12-18). [I, pending S2] An unsigned recording-auth simulation does not call `__check_auth`; only the enforcing run executes the guard. Assemble from the recording result using genuine approved demo signing, then submit this one explicitly requested, expected-to-fail envelope instead of running a blocking enforcing preflight. Keep normal preflight on all other actions. S2 verifies ledger inclusion as `FAILED` and whether RPC diagnostics expose `LienActive` as a decodable code. Do not confuse an envelope hash or RPC admission with on-chain evidence. If S2 cannot produce that proof, report the observed stage and escalate the never-cut proof gate; do not manufacture a hash or treat predicted `LienActive` as decoded. `UnknownIssuer` is a registry check, not an account authorization check; it can already fail in recording simulation, and this demo does not bypass a failed simulation to force a second hash. If the transfer unexpectedly succeeds, fail the demo check and stop the run.

### 3.5 Simulated NAV mark-down | SC-07 to SC-03 and SC-06

```mermaid
sequenceDiagram
  participant I as Simulated issuer console
  participant D as Next demo route and SDK
  participant R as Stellar RPC
  participant N as nav-feed
  participant S as Loan and keeper screens
  I->>D: Select 0.9550 normal mark or 0.9000 stress override preset
  alt Testnet/demo gate, operator access or preset validation fails
    D-->>I: Refuse without using any issuer key
  else Request allowed
    opt Direct 0.9550 to 0.9000 stress step
      D->>D: Verify exact preset and set explicit override flag
    end
    D->>R: Simulate, sign with testnet publisher and submit
    R->>N: Apply publisher, step limit and explicit override checks
    alt Wrong publisher or step too large
      N-->>D: NotPublisher or StepTooLarge; prior NAV remains
    else NAV update confirmed
      N-->>R: New NAV and ledger timestamp
      D-->>I: Display simulated mark with real testnet receipt
      S->>R: Refresh NAV age and health
    end
  end
```

[I] Use NAV 0.9550 for the first 4.5% stress mark. The direct move from 0.9550 to 0.9000 is about 5.76%, exceeding the default 5% per-update limit. The scripted direct stress preset deliberately uses the issuer console's explicit override flag, with authorization as specified at G0; display that override in the console and receipt. Do not expose a free-form override to the browser. A rehearsal without override authority may use a visible, separately confirmed 0.9400 mark before 0.9000. Calculate age from ledger time and do not submit the next step on a failed or unknown receipt. All marks, including the starting NAV and stress sequence, are simulated and labelled.

### 3.6 Autopilot rescue, optional Tier 1 | SC-04

```mermaid
sequenceDiagram
  participant W as Owner wallet
  participant S as Next client and SDK
  participant A as oriel-account
  participant K as Keeper using scoped helper
  participant M as oriel-market
  W->>S: Approve rescue policy with 20,000 USDC buffer and 87 percent warning
  S->>A: Submit owner-authorized policy setup via RPC
  alt Owner rejects or setup fails
    S-->>W: Show not armed
  else Policy and buffer confirmed
    K->>M: Read current debt, fresh NAV and rescue eligibility
    alt LTV below warning, NAV stale, buffer empty or cap exhausted
      K-->>S: No rescue submitted; show current eligibility
    else Rescue eligible
      K->>M: Simulate and submit repay with helper authorization via RPC
      M->>A: Require context-bound helper authorization and enforce buffer scope
      alt State changed or scope refused
        M-->>K: No rescue; reconcile loan and report observed refusal
      else Repay confirmed
        M-->>S: Refresh debt, buffer, LTV and rescue receipt
      end
    end
  end
```

[I] At 0.9550, IDEA's simplified example moves from about 87.3% LTV to about 85.5% after repaying 20,000 USDC against 1,000,000 USDC debt. Including the default capitalized 25 bps origination fee but no elapsed interest gives 1,002,500 USDC at opening and 982,500 after rescue. The same policy can authorize `add_collateral` from free shares. Never substitute examples for the confirmed transition or show rescue in the Tier 0 recording if not implemented.

### 3.7 Foreclose with liquidator authorization | SC-06 to SC-03

```mermaid
sequenceDiagram
  participant K as Keeper or scoped demo route
  participant L as Testnet liquidator signer
  participant R as Stellar RPC
  participant M as oriel-market
  participant A as oriel-account
  participant T as Fund share SAC
  K->>R: Read fresh NAV, debt, effective collateral and liquidator eligibility
  alt Not eligible, liquidator unauthorized or unfunded, or CollateralFrozen at preflight
    K-->>K: Skip and report reason
  else Eligible
    K->>L: Request scoped liquidator authorization to pay USDC
    K->>R: Simulate and submit foreclose with fee-source and liquidator authorization
    R->>M: Recheck eligibility and compute sale and payoff
    alt NAV stale, threshold missed, liquidator disallowed or collateral frozen
      M-->>R: Reject; no payments, share transfer or lien release persist
    else Checked foreclosure
      M->>M: Collect liquidator USDC, credit pool and account for fee or shortfall
      M->>A: Invoke release_to_liquidator and clear lien within settlement
      A->>T: Transfer only the required shares to authorized liquidator
      M-->>R: Closed loan and sale receipt, BadDebt event if applicable
    end
    R-->>K: Ledger receipt; unsold shares stay with owner on success
  end
```

[I] At NAV 0.9000 with the illustrative post-rescue debt of 980,000 USDC and 1,200,000 shares, LTV is about 90.7%. IDEA illustrates about 1,133,800 shares sold and about 66,200 left; an actual proof page reports contract results, not those approximations. Without Tier 1, the same stress path forecloses the unrecovered loan with a different receipt. Recompute `debt`, `payoff`, discounted sale price, realized proceeds, fee/reserve contribution and shortfall from the same settlement; accrued interest and fees change the numbers. `CollateralFrozen` is a preflight refusal; a freeze between preflight and execution can still fail the SAC transfer and rolls back settlement fully. A failed transaction cannot also persist a market pause; if an explicit operational pause is needed, use a separate authorized market action and show its own receipt.

[I] Compute `payoff = debt * (1 + foreclosure_fee)` and `price_to_liquidator = NAV * (1 - discount)` in contract precision. Sale proceeds repay the pool, with the fee credited to reserves as defined by settlement; if realized collateral cannot cover debt, reserves absorb the shortfall first and LPs bear any remainder, reflected in `BadDebt` and pool accounting.

### 3.8 Repay and close, alternative ending | SC-03

```mermaid
sequenceDiagram
  participant W as Owner wallet
  participant S as Next client and SDK
  participant R as Stellar RPC
  participant M as oriel-market
  participant A as oriel-account
  S->>R: Read accrued debt and build repay_and_close with close terms
  S->>W: Present payoff and request authorized payment
  alt User declines, balance short or loan already closed
    S-->>W: Show refusal or failure and refresh authoritative state
  else Signed payment
    S->>R: Submit and await terminal receipt
    R->>M: Accrue and settle full debt
    alt Payment or bound fails at execution
      M-->>R: Atomic refusal; lien remains
    else Fully repaid
      M->>A: Release lien, no share transfer
      M-->>S: Confirm closed loan and Move out becomes available
    end
  end
```

[I] Use a separate seeded loan or a new demo run for this ending; do not repay a foreclosed loan to fabricate a second close. Quote close cost with interest through a recent ledger; G0 settles support for a payer maximum and where repayment is sourced. A partial repay alone does not unlock collateral without a checked release. Full payoff releases the lien even when NAV is stale; it does not move shares or override an issuer freeze.

### 3.9 Proof page | SC-08

```mermaid
sequenceDiagram
  participant J as Judge browser
  participant P as Next server and SDK
  participant D as Deployment and demo receipt artifacts
  participant R as Stellar RPC
  J->>P: Open public Proof page without wallet
  P->>D: Load matching testnet manifest and demo receipts
  alt File missing, inconsistent run or not recorded
    P-->>J: Show evidence not recorded or configuration mismatch
  else Matching artifacts exist
    P->>R: Optionally refresh recent receipt status by stored observed hash
    alt RPC unavailable or outside retention
      P-->>J: Show recorded status with source and unverified-live label
    else Status available
      P-->>J: Show observed statuses, IDs, hashes, outcomes and simulated labels
    end
  end
```

Do not render a testnet explorer link for a simulation-only result, an unobserved hash or fixture output. The report includes successful and failed ledger receipts, and lists simulation-only refusals separately.

## 4. Codebase and interface handshake | Owners: Dylan (app and SDK), Bagas (contracts and service paths)

```text
oriel/
  apps/web/                           Dylan: Next.js routes, wallet UX and server presentation
    app/api/demo/                     Dylan: gated demo handlers using Bagas's actor setup
  packages/sdk/                      Dylan: app and service chain boundary, fixture transport
  packages/contracts-client/         Bagas: generated TypeScript bindings, never hand-edited
  contracts/                         Bagas: one Cargo workspace for Soroban WASM and tests
    oriel-account/                   Bagas: smart-account authorization and liens
    oriel-factory/                   Bagas: deterministic deploy and provenance
    oriel-market/                    Bagas: registry, pool, loan book and settlement
    nav-feed/                        Bagas: publisher, step and freshness inputs
    strategies/                      Bagas: Tier 1 strategy-adapter and safe-strategy
  services/keeper/                   Bagas: foreclosure discovery and Tier 1 rescue
  services/relayer/                  Bagas: Tier 1 sponsored fees
  services/agent/                    Dylan: Tier 1 MCP tools on SDK, confirm with Bagas
  scripts/                           Bagas: repeatable deploy, seed, demo and artifact capture
  deployments/                       Bagas: public testnet IDs, WASM hashes and demo receipts
  docs/                              Dylan: product and repo coordination documentation
    technical/                       Bagas owns SMART-CONTRACT.md; Dylan and Bagas share ARCHITECTURE.md by section
```

- Inside the monorepo, `apps/web` imports only `packages/sdk` for chain work, including its server-only entry for demo actor calls and artifact loading. `packages/sdk` imports `packages/contracts-client`. Services import the SDK, not generated bindings or route handlers; nothing imports `apps/web`. External UI dependencies are not prohibited by this boundary. Operator scripts may use the Stellar CLI for bootstrap and generation, then the SDK for repeatable demo actions.
- [I] Recommend pnpm workspaces for TypeScript and one Cargo workspace under `contracts/`, pending Bagas for shared tooling. Pin exact versions and lockfiles only after the owning lane confirms compatibility. Goal: `pnpm demo` (planned, not run) brings up a visibly scoped testnet demo from a fresh clone using documented prerequisites, with a clear read-only proof option and no silent deploy, key creation or network mutation.
- At G0, Bagas publishes interface v0 in [SMART-CONTRACT.md](SMART-CONTRACT.md), including account derivation, provenance, contract function signatures, error numbers, event payloads and rounding. Dylan builds against names and typed SDK fixtures before deployment. At G2, the deploy script writes `deployments/testnet.json` and regenerates `packages/contracts-client/`; the SDK wraps those bindings without app changes to the published shape. For interface changes, Bagas updates SMART-CONTRACT.md and bindings in one commit and records the change in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md). ContractSpec owns final contract signatures and error numbers; the SDK maps generated errors by reserved contract range and exact code, not by diagnostic-message matching.

## 5. Wiring seam: public SDK | Owner: Dylan

These are proposed **SDK** types, not contract ABI. The browser binds a `WalletAdapter`; server bootstraps only the actor-specific signers it needs. In live mode a successful read has no transaction evidence. Successful writes expose a receipt only after terminal ledger success; an idempotent already-present account or local fixture operation can succeed without one.

```ts
export type OwnerAddress = string & { readonly stellarOwner: unique symbol };
export type ContractAddress = string & { readonly stellarContract: unique symbol };
export type StellarAddress = OwnerAddress | ContractAddress;
export type Amount7 = bigint & { readonly amount7: unique symbol };
export type Nav7 = bigint & { readonly nav7: unique symbol };
export type LedgerSeconds = bigint & { readonly ledgerSeconds: unique symbol };
export type BasisPoints = number & { readonly basisPoints: unique symbol };
export type LoanId = string & { readonly loanId: unique symbol };
export type TxHash = string & { readonly txHash: unique symbol };
export type Mode = 'testnet' | 'fixture';
export type Stage = 'build' | 'simulate' | 'sign' | 'submit' | 'confirm' | 'read';
export type ContractName = 'oriel-account' | 'oriel-factory' | 'oriel-market' | 'nav-feed' | 'strategies';
export type Refusal = { contract: ContractName; name: string; plainEnglish: string };
export type TxEvidence = { hash: TxHash; status: 'submitted' | 'success' | 'failed'; ledger?: number };
export type Result<T> = { mode: Mode } & (
  | { kind: 'success'; value: T; tx?: TxEvidence }
  | { kind: 'refused'; reason: Refusal; errorNumber: number; stage: Stage; tx?: TxEvidence }
  | { kind: 'failed'; reason: 'wallet-rejected' | 'wrong-network' | 'invalid-input' | 'rpc-unavailable'
      | 'timeout' | 'fee-too-low' | 'simulation-failed' | 'transaction-failed' | 'configuration';
      stage: Stage; message: string; tx?: TxEvidence }
);
export type TxProgress =
  | { state: 'building' | 'awaiting-signature' }
  | { state: 'submitted'; tx: TxEvidence };
export interface WalletSession { owner: OwnerAddress; networkPassphrase: string; walletId: string }
export interface WalletAdapter {
  connect(): Promise<WalletSession>;
  disconnect(): Promise<void>;
  signTransaction(envelopeXdr: string, session: WalletSession): Promise<string>;
  signAuthEntry?(authEntryXdr: string, session: WalletSession): Promise<string>;
}
export type OwnerAction = { session: WalletSession; onProgress?: (progress: TxProgress) => void };
export type AssetId = { token: ContractAddress; code: string; issuer: OwnerAddress };
export type AccountView = { address: ContractAddress; deployed: boolean };
export type BorrowInput = { account: ContractAddress; asset: AssetId; shares: Amount7; borrow: Amount7 };
export type NavView = { price: Nav7; timestamp: LedgerSeconds; age: LedgerSeconds; stale: boolean };
export type Health = {
  status: 'healthy' | 'warning' | 'foreclosable' | 'paused' | 'closed';
  debt: Amount7; effectiveCollateral: Amount7; ltvBps: BasisPoints | null;
  liquidationNav: Nav7 | null; nav: NavView; asOfLedger: number;
};
export type Quote = {
  maxBorrow: Amount7; aprBps: BasisPoints; originationFee: Amount7;
  foreclosureFeeBps: BasisPoints; resultingDebt: Amount7; health: Health;
};
export type Loan = {
  id: LoanId; account: ContractAddress; asset: AssetId; pledged: Amount7;
  debt: Amount7; state: 'open' | 'closed'; asOfLedger: number;
};
export type Pool = {
  cash: Amount7; borrows: Amount7; reserves: Amount7; lpShareSupply: Amount7;
  utilizationBps: BasisPoints; aprBps: BasisPoints; asOfLedger: number;
};
export type CloseReceipt = { loanId: LoanId; paid: Amount7; releasedShares: Amount7 };
export type ForeclosureReceipt = {
  loanId: LoanId; soldShares: Amount7; remainingShares: Amount7;
  proceeds: Amount7; fee: Amount7; shortfall: Amount7;
};
export type EventFilter = { loanId?: LoanId; account?: ContractAddress; fromLedger?: number; cursor?: string };
export type ChainEvent = { ledger: number; id: string; contract: ContractAddress; topic: string; txHash?: TxHash };
export type EventPage = { events: readonly ChainEvent[]; nextCursor?: string; oldestLedger: number };
export type TxLookup = TxEvidence | { status: 'not-found' };
export type AssetView = { asset: AssetId; enabled: boolean; simulated: boolean };
export type HolderView = { address: StellarAddress; token: ContractAddress; balance: Amount7; authorized: boolean };
export type LpPosition = { owner: OwnerAddress; shares: Amount7; redeemable: Amount7 };
export type ProofView = {
  contracts: readonly { name: string; address: ContractAddress; wasmHash?: string }[];
  beats: readonly { action: string; outcome: 'success' | 'refused' | 'failed'; tx?: TxEvidence;
    refusal?: string; simulatedInputs: readonly string[] }[];
  source: 'recorded' | 'recent-rpc' | 'fixture';
};

export interface OrielSdk {
  readonly mode: Mode;
  connect(adapter: WalletAdapter): Promise<Result<WalletSession>>;
  getOrielAddress(owner: OwnerAddress): ContractAddress;
  getAccount(owner: OwnerAddress): Promise<Result<AccountView>>;
  ensureAccount(action: OwnerAction): Promise<Result<AccountView>>;
  listAssets(): Promise<Result<readonly AssetView[]>>;
  getHolder(address: StellarAddress, token: ContractAddress): Promise<Result<HolderView>>;
  moveIn(action: OwnerAction, asset: AssetId, shares: Amount7): Promise<Result<AccountView>>;
  moveOut(action: OwnerAction, token: ContractAddress, amount: Amount7): Promise<Result<AccountView>>;
  quoteLoan(asset: AssetId, shares: Amount7, draw: Amount7): Promise<Result<Quote>>;
  openLoan(action: OwnerAction, input: BorrowInput): Promise<Result<Loan>>;
  borrowMore(action: OwnerAction, loanId: LoanId, amount: Amount7): Promise<Result<Loan>>;
  addCollateral(action: OwnerAction, loanId: LoanId, shares: Amount7): Promise<Result<Loan>>;
  releaseCollateral(action: OwnerAction, loanId: LoanId, shares: Amount7): Promise<Result<Loan>>;
  repay(action: OwnerAction, loanId: LoanId, amount: Amount7, payer: StellarAddress): Promise<Result<Loan>>;
  repayAndClose(action: OwnerAction, loanId: LoanId, payer: StellarAddress): Promise<Result<CloseReceipt>>;
  getLoan(loanId: LoanId): Promise<Result<Loan>>;
  listLoans(filter: { account?: ContractAddress; cursor?: string }): Promise<Result<{ loans: readonly Loan[]; nextCursor?: string }>>;
  getHealth(loanId: LoanId): Promise<Result<Health>>;
  getNav(asset: AssetId): Promise<Result<NavView>>;
  poolState(): Promise<Result<Pool>>;
  getLpPosition(owner: OwnerAddress): Promise<Result<LpPosition>>;
  getProof(): Promise<Result<ProofView>>;
  lpDeposit(action: OwnerAction, amount: Amount7): Promise<Result<Pool>>;
  lpWithdraw(action: OwnerAction, lpShares: Amount7): Promise<Result<Pool>>;
  foreclose(input: { loanId: LoanId }): Promise<Result<ForeclosureReceipt>>;
  tryMovePledgedShares(action: OwnerAction, loanId: LoanId): Promise<Result<void>>;
  tryLookalike(input: BorrowInput): Promise<Result<Quote>>;
  decodeRefusal(errorNumber: number): Refusal | null;
  pollEvents(filter: EventFilter): Promise<Result<EventPage>>;
  watchEvents(filter: EventFilter, signal: AbortSignal): AsyncIterable<Result<EventPage>>;
  getTransaction(hash: TxHash): Promise<Result<TxLookup>>;
}
```

- `foreclose` on the browser SDK uses a scoped demo route, not a browser liquidator key. The server-only SDK uses scoped signing for foreclosure, holder authorization and scripted NAV, and extends the same reads for keeper eligibility and Tier 1 rescue; cannot import the browser bundle or expose signers from a response. `tryMovePledgedShares` chooses the actual pledged asset and a fixed owner destination; `tryLookalike` uses the manifest's alternate issuer token in simulation only. Neither demo API accepts arbitrary calldata. A demo-only action must report failure distinctly from refusal; unexpected success is a proof failure, not a fabricated refusal. `tryLookalike` can return a quote only if issuer pinning unexpectedly accepts the alternate token; the UI stops the demonstration without signing it.
- `getOrielAddress` is pure for a configured client, validates the owner plus derivation inputs and mirrors factory `address_of`; `getAccount` checks ledger/factory provenance. `ensureAccount` uses `get_or_deploy` only when absent and reconciles concurrent creation from chain. `quoteLoan` mirrors `quote_loan` with asset, shares and draw; `openLoan` also binds the account and enforces its live holdings and authorization. `repay` distinguishes the payment signer from loan owner; arbitrary repayment is allowed only with authorization of the source it spends. The market is final on eligibility, chronology and cash.
- Use `bigint` for raw i128 amounts and NAV at 7 decimals and for raw ledger timestamps in seconds (u64); convert to or from XDR with range checks. Basis points are integer u32 at the boundary, as safe JS numbers, constrained to the relevant field's domain. Parse decimal text without floating-point arithmetic, reject exponent notation, out-of-range counts, negatives and more than seven fractional digits; enforce positive inputs on writes. Format from integer division and remainder, with a disclosed display precision; keep exact raw values on receipts. The SDK uses decimal strings for bigint and opaque IDs across JSON, React serialization or MCP; do not round-trip through `Number`. Quote/health projections use ledger timestamps, exact integer rounding and golden vectors agreed with Bagas. Null LTV represents undefined division, not a healthy zero. When displaying paired values, use a consistent ledger snapshot or surface staggered reads and revalidate at execution.
- The live client is initialized from `deployments/testnet.json` plus explicit env overrides for public transport endpoints; reject a network/passphrase/protocol or binding mismatch before writes. Unknown or undecodable contract errors retain stage and diagnostic context in a failed result without inventing a domain refusal. Hashes in `tx` come from RPC submission or a ledger result; `submitted` alone never means execution. An ambiguous timeout uses `getTransaction` and does not blindly rebuild or resubmit. A short-lived active event watcher polls RPC with cursors, dedupes by event ID and restarts with authoritative reads when the cursor ages out. Events invalidate reads; they are not the balance or loan authority.
- Select fixture mode explicitly at startup via `NEXT_PUBLIC_ORIEL_SDK_MODE=fixture`; live demo/production-of-demo uses `testnet`. The SDK runs one transport per client, uses the same public API and type rules, skips all RPC and real wallet signing in fixture mode, and produces no transaction hash or explorer link. Every fixture page, result and cache key carries `fixture`; render a persistent **Local fixture, not live** label even for empty, error and proof states. A live RPC failure never falls back to fixture data. Missing deployment artifacts fail live startup or render an explicit missing-proof state where read-only public presentation is possible.

## 6. Frontend architecture | Owner: Dylan

Dylan locked the frontend stack in section 11. Next.js App Router is the working layout. Route paths are proposed integration points, not visual specs.

| Route | Screen ID | Data sources, through SDK unless static | Wallet actions | Tier |
| --- | --- | --- | --- | --- |
| `/` | SC-00 Landing | Static scope, honesty table, deployment mode | None required | 0 |
| `/connect` | SC-01 Connect and Move in | Wallet/network, factory/instance, asset identity, holder status and balances | Connect, first-use deployment authorization, Move in and Move out | 0 |
| `/borrow` | SC-02 Borrow | Registry identity, canonical shares, NAV age, pool cash and quote | Sign `openLoan` | 0 |
| `/loans/[loanId]` | SC-03 Loan detail | Loan, health, NAV age, event and refusal receipts | Borrow more, add/release collateral, repay/close, explicitly sign pledged-transfer demo only | 0 |
| `/autopilot` | SC-04 Autopilot | Rescue policy, buffer and caps, strategy positions, measured or labelled net carry | Authorize policy and strategy changes | 1 |
| `/earn` | SC-05 Earn for lenders | LP position, pool utilization, borrow rate, reserves, available cash | Sign LP deposit or withdraw | 0 |
| `/keeper` | SC-06 Keeper | Market loan candidates, fresh health, expected settlement, demo receipt | No owner signature for foreclosure; demo route obtains liquidator authorization | 0 |
| `/issuer` | SC-07 Issuer console | Simulated NAV presets, holder status, publisher receipts | No owner signature; scoped server action by demo issuer | 0 |
| `/proof` | SC-08 Proof page | Public manifest, captured receipts and optional RPC refresh | None required | 0 |

- Server components render static landing, route structure and read-only proof content. Client components own wallet events, forms, transaction mutations and live polling; never import a server signer or ask for wallet secrets. Use TanStack Query for RPC reads because network-aware keys, active-screen polling, cancellation and precise mutation invalidation avoid bespoke caches. Key by mode, network, deployment fingerprint, account and entity. Poll active views; stop on hidden/unmounted views or invalid network, and invalidate affected reads after terminal success. Show pending rows or balance deltas optimistically as **Pending**, separate from confirmed data; on refusal or cancellation discard the prediction. Never optimistically mark a loan or repayment confirmed.
- Use Stellar Wallets Kit with Freighter as the primary wallet in the supported test matrix. S4 still proves Freighter auth-entry integration and the one-signature path. Minimize pop-ups: connect once, reuse the session on the same network, select one approved signing request per owner action wherever possible, and make first-use deployment part of Move in rather than a separate screen. Subscribe to wallet account/network changes; clear stale quotes and pending forms, but preserve receipt tracking under the original account/network. Do not start signing under a different network than the configured deployment.
- UI lifecycle: `idle` → `building` → `awaiting signature` → `submitted` → `confirmed`, `refused` with decoded reason, or `failed`; any previous step may terminate before `submitted`. A simulation refusal says **Refused in simulation, not submitted**. A failed ledger transaction with decoded domain error says **Refused on testnet**. A timeout says **Status unknown** and retains a way to check the original hash; fee, wallet and RPC errors stay distinct. An `aria-live` region announces material state changes without echoing every polling tick.
- Honesty boundary: **simulated and labelled** = fund share token, NAV values and stress mark-downs, issuer, liquidator, strategy yield if S8 fails, USDC if S6 fails. **Real testnet contracts** = account lock and refusals, factory, registry and issuer pinning, NAV feed rules, pool and interest, loans, foreclosure, rescue. No audits, testnet only, no yield or return promises. Phrase any novelty claim only as "we found no Stellar product that". The proof page and README must repeat the split; a real testnet execution can still use simulated inputs.
- [V] StellarExpert testnet transaction link: append the 64-hex-character hash to `https://stellar.expert/explorer/testnet/tx/`. On 2026-12-18 a fresh hash obtained from the official Horizon testnet transaction list returned HTTP 200 on this route with the StellarExpert app shell; that verifies the URL pattern, not an Oriel transaction or Explorer-side indexing. Replay confirmation remains on RPC. Link text identifies testnet, hash and result instead of depending on color or icons.
- Accessibility and responsive baseline: keyboard and visible focus through connect, review, sign and outcomes; explicit labels and inline error associations with a return path; readable status text independent of color; target WCAG AA contrast; 44 px touch target goal. Provide narrow-screen forms and readable receipt tables with a mobile representation if needed; no full-page horizontal scrolling. Verify 375, 768 and 1440 px widths together with keyboard access, reduced-motion preference and wallet-return focus. Visual design, typography and motion specs are separate.

## 7. Backend service recommendations | Owners: Bagas (keeper and relayer), Dylan (demo handlers and MCP)

### Keeper | Bagas

Poll a bounded page of market loan candidates for Tier 0, with `getEvents` as an asynchronous hint to refresh sooner. G0 needs a paginatable read model or a documented authoritative enumeration for the seeded loans so event retention cannot hide an open loan. Read debt/index, canonical collateral balance and effective collateral, NAV timestamp and age, liquidation threshold, liquidator allowlist plus issuer authorization, and available liquidator USDC. Calculate eligibility at fresh ledger state, simulate against current terms, then obtain the liquidator authorization to pay and submit. The keeper may initiate the transaction, but only the funded, issuer-authorized and market-allowlisted liquidator approves its USDC payment; no owner signature or caretaker custody. Do not retry after `NavStale`, `NotForeclosable`, `LiquidatorNotAllowed` or `CollateralFrozen` until inputs change. With Tier 1, use a separate helper key and attempt rescue only on armed eligible loans. If there is an unresolved rescue in flight, reconcile it before submitting the demo foreclosure; the chain remains authoritative if another keeper acts.

Idempotency: coalesce in-flight jobs by network, deployment, loan and action; for uncertain submit, poll the observed hash until terminal status or known expiration, then reread loan and fresh terms before considering another attempt. Separate fee-source keys for concurrent workers or serialize each source sequence. If another keeper wins, a closed loan is a normal skip, never a second payment. After restart or expired event cursor, scan the authoritative set again. Log mode, ledger, loan ID, public actor address, action, skip reason, observed hash, terminal status and measured latency; omit secrets, signed XDR, credentials and raw provider dumps.

### Demo actors and route handlers | Dylan (handlers), Bagas (keys and seed)

Generate distinct testnet-only issuer, demo liquidator and keeper keys in `scripts/` into gitignored `.env.local` and load them only in trusted server processes. Optional Tier 1 helper and sponsor keys are separate capabilities. The browser reaches demo actors only via server-side `apps/web/app/api/demo/` handlers. At minimum, `POST /api/demo/authorize-holder`, `POST /api/demo/mark-nav` and `POST /api/demo/foreclose` refuse unless `ORIEL_NETWORK=testnet` and `ORIEL_DEMO_MODE=1` and manifest/passphrase match testnet. Apply scoped operator access, request schema, origin checks for state-changing browser requests, and seeded account/loan/preset validation before touching keys. Public judge proof stays readable without privileged actor access. The fixed action plus validated identifiers determines calldata server-side. No arbitrary XDR signing or source/destination override. Return typed status, decoded refusal and observed hash when available. An owner always signs in a browser wallet, not through these routes. Only the standalone keeper or the gated manual demo action should drive the scripted foreclosure run to avoid unnecessary contention.

### Tier 1 fee relayer | Bagas

S7 proves the chain accepts a fee-bump envelope around a correctly signed contract-account inner transaction, with auth entries and sequence/time bounds still valid. The relayer validates the network, authorized callers, accepted operations and fee/rate budget, signs only the outer fee-bump and uses the SDK to track the observed hash and inner action. It must not alter inner calldata or sign for the owner. Account keys and sponsor keys are separate. If S7 fails, fall back to pre-funded demo accounts and label the funding in the README; Tier 0 already uses pre-funded accounts. Fee sponsorship alone does not solve S4's auth-entry and transaction-signature UX.

### Tier 1 MCP agent | Dylan, ownership confirmation with Bagas pending

Expose IDEA 7.10 tools over the SDK: `quote_loan` (rate, resulting LTV, liquidation NAV, fees or explicit refusal); `open_loan`, `repay`, `release` (prepare for owner authorization; only `repay` may execute unattended within helper policy); `loan_status` (debt, health, liquidation NAV, NAV age, rescue buffer); `set_autopilot_policy` (owner signs) and `autopilot_status` (read, including strategy policy). Helper loops run through keeper scope, never general-purpose signing. Serialize amounts as decimal strings, validate all inputs and return refusal names without claiming generated text was authoritative. Benchmark the same task against raw SDK exploration, recording task, model/settings, repetitions and measured tokens; publish no ratio until measured.

[I] Recommend TypeScript on Node using the Stellar JS SDK for keeper, relayer and MCP: one set of types, XDR/network code and status/refusal adapters with the app. Rust is a reasonable choice for a long-running service that needs tightly bounded memory, stronger static modeling or native integration, but it duplicates the TypeScript binding and auth-envelope seam for this two-person demo. Keep on-chain code in Rust regardless; do not attempt to share in-memory state between runtimes.

## 8. State and artifacts | Owners: Bagas (on-chain state and writers), Dylan (SDK readers and presentation)

All relations below are logical, not storage schema or ABI assertions. Ledger state and confirmed receipts are authoritative, never JSON fixtures or the browser cache.

```mermaid
erDiagram
  FACTORY ||--o{ ORIEL_ACCOUNT : derives
  ORIEL_ACCOUNT ||--o{ LIEN : holds
  ORIEL_ACCOUNT ||--o{ LOAN : borrows
  ASSET_CONFIG ||--o{ LIEN : identifies
  ASSET_CONFIG ||--o{ LOAN : secures
  ASSET_CONFIG ||--|| NAV_ENTRY : prices
  USDC_POOL ||--o{ LOAN : funds
  USDC_POOL ||--o{ LP_POSITION : records
  LOAN ||--o| LIEN : locks
  ORIEL_ACCOUNT ||--o| RESCUE_POLICY : configures
  ORIEL_ACCOUNT ||--o{ STRATEGY_POSITION : owns
  DEPLOYMENT_MANIFEST ||--o{ DEMO_RECEIPT : contextualizes
```

| State | Contents and source | Visibility |
| --- | --- | --- |
| Factory/account/lien | Owner, factory provenance and bound market; lien links exact asset and loan to pledged amount. Tenant identity is a public Stellar address. Canonical SAC ledger holds balances and authorization, not the market. | Public on chain |
| Asset config and NAV | Token contract plus classic code/issuer, enabled flag, collateral terms, NAV feed, max age and allowlist; feed holds publisher, latest NAV, ledger timestamp and step control. | Public on chain |
| Pool and LP | Cash, borrows, borrow index and accrual time, reserve and LP share accounting; LP balance and exchange rate determine liquidity-limited withdrawal. | Public on chain |
| Loan | ID, account, collateral identity, pledged amount or reference, principal/index, state; health derives from current debt, effective collateral and NAV, not an off-chain status flag. | Public on chain |
| Rescue/strategy (Tier 1) | Warning/caps, day usage, rescue buffer, helper address, allowlisted strategy caps and account-owned positions. | Public policy/state; helper signing key secret |
| `deployments/testnet.json` | Versioned JSON: `schemaVersion`, `network`, `networkPassphrase`, `protocol`, `rpcUrl`, `horizonUrl`; `contracts` maps factory, market, nav feed and enabled strategies to deployed `contractId` and `wasmHash`; account template stores `wasmHash` and factory reference, not a global per-owner account ID; `assets` stores `fundShare`, `usdc` and demo `lookalike` with `contractId`, `code`, `issuer`, `simulated`, `kind`; deployment ledger, public role addresses and binding revision or spec digest. Native SAC has an ID, not an Oriel WASM hash. | Public, deploy-script output only |
| `deployments/testnet-demo-receipts.json` | Versioned JSON written by demo script: `schemaVersion`, `runId`, `network`, `deploymentFingerprint`, capture time, ordered beats. A beat has action/screen/feature IDs, mode, stage, observed outcome, simulated-input labels, optional refusal name, observed hash and ledger if included, and measured display values as raw decimal strings. Simulation-only refusals do not have a ledger hash. Can hold separate Tier 0 and Tier 1 runs or reference a recorded run explicitly. | Public; no private keys, reusable signed envelopes or privileged endpoint tokens |
| Public runtime env | `NEXT_PUBLIC_ORIEL_SDK_MODE`; optional public RPC/Horizon transport overrides documented at setup; network/passphrase remain manifest-validated. | Public browser config; never put tokens in public URLs |
| Server env | `ORIEL_NETWORK`, `ORIEL_DEMO_MODE`; testnet transport config if private, operator credential, issuer/NAV publisher, liquidator, keeper, and optional helper/sponsor signing secrets. | Flags server-only; credentials and keys secret, excluded from client, logs and git |
| Operational transient state | Query cache, high-water cursor, in-flight transaction records, redacted logs. Typed fixture snapshots are local and separate. | Runtime only; redact telemetry and isolate modes |

[I] No Tier 0 database: contracts own state, candidate reads can rescan authoritative state, and public deployment/receipt artifacts cover reproduction and proof. Keep events for UX invalidation and recent history, not durable accounting. [V] Official RPC `getEvents` and `getHealth` docs describe a configurable window with stock default 120,960 ledgers (about seven days at five-second ledger cadence). A read-only `getHealth` response from the public SDF testnet RPC on 2026-12-18 reported `ledgerRetentionWindow` 120960, with oldest ledger 6192573 and latest ledger 6313532, a full window at observation. It is provider-configured, not a testnet consensus guarantee. Recapture the health window at rehearsal; preserve receipts independently of RPC history and testnet resets. Contracts also need instance/WASM/storage TTL kept through judging; receipt persistence alone cannot make an expired instance callable.

### Parameter and arithmetic seam | Bagas

[I] Defaults from IDEA section 8, unmeasured: max LTV 85% (8,500 bps), warning 87% (8,700), liquidation 90% (9,000), discount 3% (300), foreclosure fee 1% (100), origination 0.25% (25), reserve factor 10% (1,000), annual rate base 2% (200), slope1 6% (600), kink 80% (8,000), slope2 60% (6,000), NAV max age 72 hours (259,200 seconds), NAV step 5% (500), Tier 1 guardian delay 10 minutes (600 seconds), Tier 2 clawback delay 24 hours (86,400 seconds). The origination fee adds to debt. Pool utilization is borrows / (cash + borrows); use `base + slope1 * utilization` up to the kink, then the steeper slope. The borrow index accrues per ledger second; projected debt uses principal times current index / stored loan index. Use fresh NAV, effective collateral and accrued debt for thresholds; distinguish percentage display from threshold comparisons. Bagas publishes exact kink semantics, zero-utilization denominator handling, checked intermediate math, accrual, rounding and dust handling at G0, including the integer ceiling for shares sold and a pool/fee/shortfall receipt that reconciles. SDK math predicts, not authorizes.

## 9. Failure modes and Tier 0 traceability | Owners: Dylan (detection and UX), Bagas (chain and test cases)

All test cases below are planned, not run. `FM` IDs are document-level references, not contract errors.

| Failure | Detection | User-visible state | Recovery | Planned test |
| --- | --- | --- | --- | --- |
| FM01 Wallet rejects | Wallet cancellation before submission | Signature declined, no receipt | Return to reviewed action, explicitly re-request | Reject once; no RPC submit or state advance |
| FM02 RPC down | Transport failure or unhealthy response | Testnet RPC unavailable; last read labelled stale | Retry read on explicit reconnect; check any known hash | Drop RPC during read and submit lookup; no fixture swap |
| FM03 NAV stale pause | Ledger age beyond per-asset max, `NavStale` | Asset paused; no new borrows or foreclosure | Authorized fresh NAV; repay/close remains available | Cross stale boundary; assert borrows and foreclosure refused, repayment works |
| FM04 `PoolCashLow` | Market simulation/execution or LP cash read | Insufficient available pool cash | Reduce draw/withdrawal or wait for real liquidity; re-quote | Request just above cash; debt, lien and balance unchanged |
| FM05 `CollateralFrozen` | Market preflight SAC authorization check; a transfer may still fail if issuer freezes before execution | Issuer froze the collateral; no partial settlement | Issuer restores authorization; market operator clears separate pause after verification if used | Freeze before preflight to assert the named refusal; then freeze between preflight and execution to assert atomic rollback |
| FM06 Failed simulation | RPC simulation error, no valid prepared envelope | Distinguish named simulated refusal from generic build failure | Refresh ledger/config; correct input or restore resources through documented flow | Invalid footprint and named domain refusal; no submit on normal flow |
| FM07 Transaction timeout | No terminal receipt within client deadline | Status unknown, original observed hash if any | Check hash and authoritative state through validity/retention window before a new signature | Delay confirmation; pending receipt resolves without duplicate submission |
| FM08 Fee too low | Simulation fee estimate or admission status | Current fee insufficient; no confirmed action | Rebuild with current resources/fee and obtain fresh consent after reconciling old envelope | Underfund fee; assert no successful receipt and updated fee preview |
| FM09 Account not deployed | Expected deterministic address lacks a live instance/provenance | Deploy on first use, or explicit archived instance state | `ensureAccount` if absent; restore archived state as appropriate, never migrate silently | Before deploy derive same address as first confirmed instance; existing account is idempotent |
| FM10 Issuer has not authorized address | SAC holder authorization or classic trustline read | Awaiting issuer authorization | Demo route after gating; otherwise issuer onboarding outside Oriel | Unapproved receive refuses, authorized receive succeeds at same derived address |
| FM11 `LienActive` / `AccountLocked` / `ApprovalDisabled` | Account denies matching contexts | Named refusal; actual failed hash if included | Repay/close or eligible release first; never bypass approvals or signer lock | Direct, nested and batched auth checks, pre-pledge approval, then signed testnet refusal via S2 |
| FM12 `UnknownIssuer` / `AssetDisabled` | Exact identity/asset status check | Show code plus issuer; asset not eligible | Choose canonical enabled asset | Same ticker different issuer refused, canonical asset accepted |
| FM13 `StepTooLarge` / `NotPublisher` | NAV feed policy | Mark rejected; previous NAV remains | Use a permitted preset and publisher, or documented override if explicitly needed | Wrong publisher, exact boundary and over-step update paths |
| FM14 `OverMaxLtv` / `NotOrielAccount` / `LienExceedsBalance` | Market/auth preconditions | Quote or write refused with actionable reason | Lower draw, add collateral, or use a verified account | Boundary LTV cases; spoof account and insufficient real balance |
| FM15 `NotForeclosable` / `LiquidatorNotAllowed` / `LoanNotFound` | Current state or invalid liquidator | Not eligible; no trade, or already closed/missing | Refresh; use a verified authorized liquidator, or accept closed state | Stale keeper view, competing foreclosure, threshold and allowlist edges |
| FM16 `BadDebt` event | Proceeds insufficient at confirmed foreclosure | Closed with shortfall, reserves absorb first and LPs absorb remaining loss | Reflect on-chain cash/share accounting; no retry of closed loan | Controlled clawback/price stress followed by eligible sale; verify loss conservation |
| FM17 Missing or stale proof artifacts | Missing files, manifest mismatch, reset or RPC history expired | Evidence absent or recorded-only; never live fixture | Regenerate from an authorized run or show recorded timestamp and provenance | Clean-clone proof missing-file, mismatch and aged-out cases |

| Feature | Components | SDK functions | Screens | Failure modes |
| --- | --- | --- | --- | --- |
| F1 Oriel account, delegated owner auth and lien policy | Wallet, account, market | `connect`, `tryMovePledgedShares`, `decodeRefusal` | SC-01, SC-03, SC-08 | FM01, FM11 |
| F2 Deterministic account factory | Factory, deployment manifest | `getOrielAddress`, `getAccount`, `ensureAccount` | SC-01, SC-08 | FM09, FM17 |
| F3 Guided Move in and Move out | Wallet, account, fund share SAC, demo issuer | `moveIn`, `moveOut`, `getAccount` | SC-01, SC-03 | FM01, FM05, FM09, FM10, FM11 |
| F4 Registry and issuer pinning | Market, canonical and alternate share assets | `quoteLoan`, `tryLookalike`, `decodeRefusal` | SC-02, SC-03, SC-08 | FM12, FM14 |
| F5 NAV feed, staleness and step policy | Nav feed, market, demo issuer | `getNav`, `getHealth`, `quoteLoan`, server demo NAV action | SC-02, SC-03, SC-06, SC-07, SC-08 | FM03, FM13 |
| F6 Lending pool, interest and reserves | Market, USDC SAC | `poolState`, `lpDeposit`, `lpWithdraw`, `quoteLoan` | SC-02, SC-05, SC-08 | FM04, FM06, FM16 |
| F7 Borrow, adjustments, repay and close | Market, account, both SACs | `openLoan`, `borrowMore`, `addCollateral`, `releaseCollateral`, `repay`, `repayAndClose`, `getLoan` | SC-02, SC-03 | FM01, FM03, FM04, FM07, FM08, FM14, FM15 |
| F8 Foreclosure and bad debt | Keeper, market, account, liquidator and both SACs | `listLoans`, `getHealth`, `foreclose`, `getTransaction`, `pollEvents` | SC-03, SC-06, SC-08 | FM03, FM05, FM07, FM15, FM16 |
| F9 Web app and proof | Next.js routes, SDK, demo handlers, public artifacts | `connect`, `getHealth`, `poolState`, `tryMovePledgedShares`, `tryLookalike`, `watchEvents`, `getTransaction` | SC-00, SC-01, SC-02, SC-03, SC-05, SC-06, SC-07, SC-08 | FM01, FM02, FM06, FM07, FM11, FM12, FM17 |
| F10 Testnet fund token, deploy, seed and demo scripts | Scripts, SAC, manifest, generated client, proof receipts | `getAccount`, `getNav`, `getTransaction`, `pollEvents`; CLI bootstrap precedes SDK | SC-01, SC-07, SC-08 | FM08, FM09, FM10, FM12, FM17 |

## 10. Security model | Owners: Bagas (authority and settlement), Dylan (wallet and app trust)

Protected assets: pledged shares and amounts, owner's free assets, loan and LP accounting, pool USDC/reserves, NAV integrity and availability, actor private keys, and trustworthy proof attribution.

**Shared security boundaries:**

1. Lien policy default-deny over every auth context: any call to a pledged asset contract is refused (`LienActive`); signer, policy, guardian and upgrade changes refused while any lien exists (`AccountLocked`); `approve` on any token other than the borrowed stablecoin refused (`ApprovalDisabled`).
2. Only the registered market may call `register_lien`, `release_lien`, `release_to_liquidator`, and the market calls `release_to_liquidator` only inside a checked foreclosure.
3. Foreclosure succeeds only if liquidator allowlisted (and issuer-authorized), NAV fresh, LTV >= liquidation LTV, and sells `min(effective_collateral, ceil(payoff / price_to_liquidator))` shares, rest stays with owner; `effective_collateral = min(pledged, account token balance)`.
4. NAV stale => asset paused: no new borrows and no foreclosure.
5. Tier 1 helper key may only call `market.repay` from the rescue buffer and `market.add_collateral` from free shares, and `deposit`/`withdraw` on allowlisted strategies within caps; rescue only at or above warning LTV with fresh NAV.
6. Issuer clawback/freeze is outside our control and handled by `effective_collateral` and `CollateralFrozen`.

[V] The official complex-account example inspects contract, method and argument contexts within `__check_auth`; delegated auth exposes an unsanitized delegate list, and OZ docs say the client selects `context_rule_ids` per context (2026-12-18 sources below). [I] The guard belongs unconditionally inside Oriel's own `__check_auth` over **every** context, before any authorization is accepted, whichever account base Bagas chooses. Do not implement the invariant solely as an attachable client-selected OZ rule. Match every delegated identity against registered roles, reject missing or unrecognized delegates (`NoDelegates`, `UnknownDelegate`), and test nested/alternate contexts. Token approvers cannot create a pre-lien allowance on a non-USDC token, avoiding an allowance pull that might omit account auth. Keep Tier 0 whole-asset lock; F14 is a separately reviewed Tier 1 free-surplus accounting refinement, not a Tier 0 exception.

[I] Recommend the custom CAP-71 account (option B), pending Bagas and S2/S4: native delegated auth with a small unconditional lien guard avoids carrying a version-incompatible base. The guard and invariant requirements hold even if Bagas adopts a compatible OZ revision.

| Actor | Authorized action | Boundaries |
| --- | --- | --- |
| Owner wallet / account | Deploy own account, Move in/out, owner loan writes, repay, sign scoped policy setup | Account auth, context rules, registered provenance, collateral and health checks; no external signer/upgrade/policy change while lien exists |
| LP or outside payer | Deposit/withdraw against LP position or pay any loan from own funds | User must authorize the funding source; no share custody or lien-release authority |
| Market contract | Register or release liens and release a bounded sale | Account binds it to registered market, rejects `NotMarket`; no release-to-liquidator outside checked foreclosure |
| Any keeper | Trigger `foreclose`, read candidates | Neither custody nor liquidator spend authority; market enforces NAV/LTV and recipient constraints |
| Allowlisted liquidator | Authorize paying own USDC and receive exact sale amount | Market allowlist plus issuer authorization, sufficient balance; authorization tied to the checked transaction |
| Issuer / NAV publisher | Issuer authorizes/freeze/claws back SAC holders; publisher updates NAV | Roles are conceptually distinct; publisher access and step limits, Oriel cannot override SAC admin actions |
| Registry operator | Authorized registry, eligibility and pause administration per G0 | No direct owner signing or unconditional share release; do not put admin key online in demo handlers |
| Tier 1 helper | Scoped rescue or strategy actions only | Own loan, buffer, fresh warning threshold, caps, verified adapter, no authority to borrow or send arbitrary funds |
| Tier 1 guardian | Cancel a queued, covered stablecoin outflow during delay | Cancel only; no ability to spend, change signer or release lien |
| Tier 1 relayer / MCP | Pay fees or prepare typed requests, respectively | Relayer signs outer fee-bump only; MCP supplies no signing authority of its own |

| Adversary | Control | Residual risk |
| --- | --- | --- |
| Stolen owner key | Default-deny lien guard and locked account changes; Tier 1 guardian veto for configured large stablecoin outflows | Free assets and drawn USDC can still be at risk, especially in Tier 0; keep demo balances test-only |
| Malicious keeper | Market and account recheck exact floors, limits and caller; liquidator signs its own payment | Can race honest keepers or trigger an eligible sale; absence of keeper execution is liveness risk |
| Malicious helper key | Per-context allowlist and caps, account-owned destinations, warning threshold and buffer segregation | Policy-authorized adverse timing or strategy risk; rotate only under account rules |
| Lookalike issuer | Pin canonical SAC plus classic code/issuer; display pair in app and agent tools | Users can still authorize an unrelated asset outside Oriel |
| Price manipulator | Collateral valuation uses publisher NAV, not DEX spot; staleness and step controls | Feed can lag economic value; no guarantee of liquidity or measured collateral safety |
| Compromised NAV publisher | Role gate, authenticated timestamping, step cap and separately scoped explicit override | Timely small false updates can accumulate into a bad price; pause/rotate on incident, do not pitch cap as oracle security proof |
| Compromised demo server key | Distinct bounded testnet actor roles, gated handlers, no owner or registry-admin key | Issuer role can still freeze or claw back simulated shares; publisher can publish allowed false NAV; liquidator or keeper key can lose its own test funds |

Keys stay in wallet or server-only custody, never in bindings, artifacts, browser bundles or logs. Validate SDK boundary: address kinds and network, derive/reconcile account identity, verify asset tuple and deployment fingerprint, enforce bigint range and amount/term domains, canonicalize allowed wallet/route actions, bind public receipts and all requests to testnet, and show source, destination, fee and scope before signature. Client validation is convenience, not a security boundary; contracts recheck privileges and economics. Plan security tests for basic negatives and stateful accounting conservation, but no security audit is claimed. Testnet resets, TTL archival, insufficient liquidity, issuer freeze/clawback, fee spikes, and unverified dependencies remain operational risks. No mainnet rollout.

## 11. Approved tech stack | Owners: Dylan (frontend lock), Bagas (backend recommendations)

[V] Exact stable versions were observed by the lead on 2026-12-18, not installed or tested on Oriel. [I] Frontend choices are locked by Dylan on 2026-12-18; optional rows do not authorize adding unused dependencies. Backend choices still need Bagas's confirmation. SDF public testnet services are external observations.

| Layer | Choice | Exact stable version | Verified date and source | Why / compatibility | Status |
| --- | --- | --- | --- | --- | --- |
| Chain | Stellar testnet | Protocol 30 | 2026-12-18, SDF RPC `getVersionInfo` in stack evidence | Target for contract auth, SAC and execution tests | recommended, pending Bagas |
| RPC / Horizon | SDF public testnet | RPC 30.0.1, captive core 30.0.0; Horizon 30.0.0, core 30.1.0 | 2026-12-18, SDF RPC and Horizon in stack evidence | Soroban path and classic account/trustline read path | recommended, pending Bagas |
| Contracts compiler | Rust stable | 1.100.1 | 2026-12-18, rust-lang/rust releases in stack evidence | SDK MSRV 1.91.0, CLI MSRV 1.93.0; one planned Cargo toolchain | recommended, pending Bagas |
| Contract SDK | `soroban-sdk` | 30.1.0 | 2026-12-18, crates.io in stack evidence | Protocol 30 primitives; test the actual resolved dependency graph | recommended, pending Bagas |
| Contract CLI | `stellar-cli` | 30.1.0 | 2026-12-18, crates.io and GitHub release in stack evidence | Build, deploy and generate TypeScript bindings | recommended, pending Bagas |
| XDR and test host | `stellar-xdr`, `soroban-env-host` | 30.0.0; 30.0.1 | 2026-12-18, crates.io in stack evidence | Protocol types/test host evidence; avoid extra direct pins unless required | recommended, pending Bagas |
| Account base and alternative | Custom CAP-71 account (option B); evaluate OZ Stellar Accounts only as a fallback | Native SDK 30.1.0; OZ 0.8.0 stable; SDK 30 candidate on unreleased main at `c7e9cc845c` | 2026-12-18, crates.io dependency API and OZ main in stack evidence | Stable OZ depends on `soroban-sdk ^28.0.0`, incompatible with the chosen 30.x contract type graph. Main pins `30.0.0`; would require an immutable git pin and S2/S4 evidence. | recommended, pending Bagas |
| Smart-account client candidate | `smart-account-kit` | 0.11.1 | 2026-12-18, npm and repository README in stack evidence | Unaudited, targets OZ 0.8.0; do not assume its auth encoding works with a native/custom SDK 30 account. SDK peer ^17.4.0; optional Wallets Kit peer >=2.6.0 and <3.0.0. | recommended, pending Bagas |
| Chain client and services | `@stellar/stellar-sdk` on Node | 17.5.0 | 2026-12-18, npm registry in stack evidence | Node >=22.12.0; shared SDK path for scripts and services | recommended, pending Bagas |
| Service input validation | `zod` | 4.6.7 | 2026-12-18, npm registry in stack evidence | Runtime validation for demo and MCP boundaries, no substitute for chain auth | recommended, pending Bagas |
| Agent SDK | `@modelcontextprotocol/sdk` | 1.32.3 | 2026-12-18, npm registry in stack evidence | Tier 1 Node >=18; MCP usage Dylan's lane, service compatibility recommendation pending Bagas | recommended, pending Bagas |
| Web framework | Next.js App Router | 16.5.3 | 2026-12-18, npm registry in stack evidence | Node >=20.9.0, React ^18.2 or ^19 | LOCKED by Dylan 2026-12-18 |
| UI runtime | `react`, `react-dom` | 19.3.1 | 2026-12-18, npm registry in stack evidence | Compatible React major with observed Next peers | LOCKED by Dylan 2026-12-18 |
| Language | TypeScript | 7.1.2 | 2026-12-18, npm and Next.js commit in stack evidence | Native TS 7 compiler with Biome | LOCKED by Dylan 2026-12-18 |
| Styling toolchain | `tailwindcss`, `@tailwindcss/postcss` | 4.3.5 | 2026-12-18, npm registry in stack evidence | No design system implied | LOCKED by Dylan 2026-12-18 |
| Wallet connection | `@creit.tech/stellar-wallets-kit`; Freighter primary wallet | 2.8.0 | 2026-12-18, npm registry in stack evidence | Kit uses Stellar SDK ^17.0.0 and Freighter API 6.0.0; standalone API 6.0.2 observed, not a new pin; check sign operations in S4 | LOCKED by Dylan 2026-12-18 |
| Frontend chain client | `@stellar/stellar-sdk`, through `packages/sdk` | 17.5.0 | 2026-12-18, npm registry in stack evidence | Node >=22.12.0; no direct app import for chain actions | LOCKED by Dylan 2026-12-18 |
| Data fetching | `@tanstack/react-query` | 5.108.8 | 2026-12-18, npm registry in stack evidence | Polling, cache isolation and mutation invalidation | LOCKED by Dylan 2026-12-18 |
| Frontend boundary validation | `zod` | 4.6.7 | 2026-12-18, npm registry in stack evidence | Parse external inputs before calling typed SDK paths | LOCKED by Dylan 2026-12-18 |
| Optional motion | `motion`, `gsap`, `@gsap/react` | 15.0.3; 3.15.1; 2.1.2 | 2026-12-18, npm registry in stack evidence | Motion peers React ^18 or ^19; only add when a screen needs it | LOCKED by Dylan 2026-12-18 |
| Optional 3D | `three`, `@react-three/fiber` | 0.187.0; 9.8.2 | 2026-12-18, npm registry in stack evidence | R3F peers React >=19 and <19.4; no 3D requirement | LOCKED by Dylan 2026-12-18 |
| Optional component source | shadcn/ui copy-in components | Not a pinned runtime package | 2026-12-18, Dylan frontend lock; no registry version asserted | Use selected source components only when a screen needs them | LOCKED by Dylan 2026-12-18 |
| Frontend tests | `vitest`, `@playwright/test` | 5.1.2; 1.66.1 | 2026-12-18, npm registry in stack evidence | Vitest needs Node ^22.12, ^24 or >=26; Playwright needs >=20 | LOCKED by Dylan 2026-12-18 |
| Lint and formatting | `@biomejs/biome` | 2.6.11 | 2026-12-18, npm registry in stack evidence | Compatible TS 7 choice without ESLint compiler API dependency | LOCKED by Dylan 2026-12-18 |
| Package manager | pnpm workspaces | 12.30.1 | 2026-12-18, npm registry in stack evidence | Node >=18; workspace dependency and lockfile consistency | LOCKED by Dylan 2026-12-18 |
| Node runtime | Node.js LTS, engine floor >=22.12 | 26.15.1 Active LTS | 2026-12-18, Node dist index and release schedule in stack evidence | Satisfies Stellar SDK, Next.js and test-tool engines; match node types to selected major | LOCKED by Dylan 2026-12-18 |

[V] The lead's stack evidence attributes the Next.js `create-next-app` decision to commit `db12087` on 2026-12-16: use TS 7 with Biome or no linter, TS 6 with ESLint because typescript-eslint still needs the TS 6 compiler API. The lead notes Next build passes with TS 7 on Node 22 in that evidence, not that Oriel builds on Node 26. The observed TS 6 alternative was 6.0.3, not the chosen pin. [I] Dylan chose TS 7.1.2 and Biome 2.6.11; Bagas should validate generated bindings against that choice before G2.

## 12. Deployment, gates and verification | Owners: Bagas (chain and deploy), Dylan (frontend and demo integration)

| Environment | Purpose | Entry and evidence |
| --- | --- | --- |
| Local unit | Soroban host tests for auth and accounting; SDK integer/refusal/fixture tests; browser route and UX tests | No testnet keys or network required; fixtures visibly separate, not judge proof |
| Stellar testnet | Real authorization, SAC movements, pool, loan lifecycle, refusal and proof | Explicit network, deployed ID/WASM manifest, scoped funded actors and observed ledger receipts |

**Planned, not run** (all commands and actions in this procedure):

1. Pin the compatible Rust toolchain/SDK/CLI after Bagas confirms and use Dylan's locked TypeScript runtime/dependencies. Install with `pnpm install --frozen-lockfile`; run Rust tests with `cargo test --workspace` from `contracts/`; compile WASM with `stellar contract build` from the relevant contract workspace or crate scope. Record versions, compiled hashes and the exact invocation in the runbook.
2. Build one authorized testnet deploy plan: verify network passphrase/protocol, create and flag the simulated classic fund asset, deploy/reference its SAC, resolve canonical testnet USDC or the separate labelled S6 stand-in, and create the alternate-issuer demo SAC. Configure issuer permissions before transferring shares and verify G-address trustlines where needed. Upload account WASM and deploy factory and NAV feed. Deploy market after factory, feed and token references are known; bind the market/factory-account relationship before any account becomes loan-eligible, with initialization order settled by G0. If the factory needs the market at creation, use a two-phase setup that cannot admit accounts until both references are pinned. Register exact asset and publisher parameters, seed real testnet pool liquidity, fund roles, issuer-authorize the derived owner Oriel address and the liquidator as required, and verify code/instance TTL through judging. Deploy strategies only when Tier 1 is enabled and verified.
3. Write `deployments/testnet.json` only from confirmed IDs and WASM hashes. Generate `packages/contracts-client/` with `stellar contract bindings typescript` from the same deployed specs and record the spec revision. Verify generated binding references match the manifest; then build SDK and web (`pnpm build`). Do not create bindings by hand or patch package imports around a mismatched manifest.
4. Rehearse from an empty checkout using documented runtime prerequisites and confirmed manifest: `pnpm install --frozen-lockfile`, then `pnpm demo` as the intended one-command demo. Read-only by default if operator credentials are absent, including public proof; fixture mode explicit and separate. An authorized prepared testnet rehearsal must have pre-funded test accounts and explicit user authorization for network mutations. Sign in the owner wallet, run the never-cut flow, exercise both endings, observe terminal receipts, and write `deployments/testnet-demo-receipts.json` from chain outcomes. Judges need no issuer/liquidator secrets. Document any owner-side setup, demo operator interaction and missing proof up front rather than hiding them.
5. Use GitHub Actions for `cargo test --workspace`, `pnpm test` and `pnpm typecheck` on each change, including bindings/manifest consistency for integration changes; keyless CI by default. Keep live testnet verification a separately approved run. Test individual deny rules, nested contexts, one-signature path, issuer pinning, NAV bounds, partial operations, exact settlement rounding, bad-debt loss, and receipt provenance. Record hashes, ledger statuses, return values and measured timings, not just screenshots.

| Spike | Gate for architecture | Fallback if it fails |
| --- | --- | --- |
| S1 | F2/F3/F10: issuer preauthorizes deterministic contract address; canonical test shares arrive and are visible | IDEA fallback is a labelled Soroban fund-share token with equivalent auth semantics, losing real classic flag fidelity; document before changing deploy plan |
| S2 | F1/F9: enforce unconditional account guard, verify named refusal receipt, determine feasibility of cross-contract read | Keep Tier 0 guard static using account storage; if unconditional enforcement or receipt proof remains unproven, stop and revisit never-cut design |
| S3 | F8: registered market can execute only the checked collateral sale | Dedicated market-only release entry; untrusted callers still fail |
| S4 | F1/F7/F13: real wallet CAP-71 acceptance and one owner signature, Tier 1 passkey compatibility | Evaluate maintained kit compatibility or explicit local demo test key imported into a browser wallet; never claim primary wallet, one signature or passkey before evidenced |
| S5 | F16: guardian ML-DSA meets verification budget | Use Ed25519 guardian and drop post-quantum claim |
| S6 | F6/F7/F10: real testnet USDC can fund the pool | Clearly labelled stand-in USDC SAC |
| S7 | F13: fee-bump sponsor works with contract-account authorization | Pre-funded demo accounts, labelled in README |
| S8 | F12: contract account can safely deposit and withdraw at a usable testnet yield venue | Labelled stand-in vault with fixed simulated rate, no yield promise |
| S9 | F18: contract account can open, read and close testnet perps position | Zenex stays on the roadmap only |

| Team gate | Evidence expected |
| --- | --- |
| G0 | Bagas publishes interface v0 in SMART-CONTRACT.md for Dylan to wire against. |
| G1 | S1 to S4 reported with actual outcomes and any fallback decisions. |
| G2 | Tier 0 contracts deployed on testnet; confirmed IDs in `deployments/testnet.json`, bindings regenerated. |
| G3 | Never-cut flow end to end on testnet, including refusal proof, foreclosure and alternative repay/close. |
| G4 | Tier 0 recorded; target 2026-12-24. |
| G5 | Feature freeze 2026-12-27; final judge fresh-clone rehearsal and public evidence. |

Tier 0 is F1 to F10 and never cut. Tier 1 is F11 to F16; Tier 2 is F17 to F21. Preserve IDEA section 9 cut order: F21, F17, F20, F18, F19, F16, F15, F14, F13, F12; F11 last if needed. Submit by 2026-12-29 08:00 UTC, ahead of the 20:00 UTC event deadline (IDEA sections 0 and 12). Tier 2 modules are not dependencies of the never-cut flow.

## 13. Sources | Owners: Dylan (product and frontend evidence), Bagas (contract and backend evidence)

- 2026-12-18, read IDEA.md v2 from the Stellar Hacks: Full Orbit ideation workspace (`ideas/oriel/IDEA.md`), sections 1 to 16, 19 and 20: narrative, parameters, threat model, demo, feature list and spikes. Exact versions come from the newer [stack evidence](../research/STACK-EVIDENCE.md) observed by the lead on 2026-12-18, not the older event toolchain in IDEA section 20.
- 2026-12-18, official Stellar docs: [complex account authorization](https://developers.stellar.org/docs/build/smart-contracts/example-contracts/complex-account), [delegated authorization](https://developers.stellar.org/docs/build/smart-contracts/example-contracts/delegate-auth), [CAP-71](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0071.md), [Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract), [deployer factory convention](https://developers.stellar.org/docs/build/guides/conventions/deploy-contract), [Stellar transaction and contract ID preimage](https://developers.stellar.org/docs/learn/fundamentals/contract-development/contract-interactions/stellar-transaction).
- 2026-12-18, [OpenZeppelin smart account](https://docs.openzeppelin.com/stellar-contracts/accounts/smart-account): client rule selection and per-context policy. Version/dependency checks from lead stack evidence, not a compatibility test.
- 2026-12-18, official RPC docs: [simulateTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/simulateTransaction), [getTransaction](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction), [getEvents](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents), [getHealth](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth), [event ingestion](https://developers.stellar.org/docs/build/guides/events/ingest). Live read-only `getHealth` against [SDF testnet RPC](https://soroban-testnet.stellar.org).
- 2026-12-18, [SDF Horizon testnet recent transaction list](https://horizon-testnet.stellar.org/transactions?order=desc&limit=1) and that response's [StellarExpert testnet transaction route](https://stellar.expert/explorer/testnet/tx/6790d55e97c2b750b5bf11ad70da496132bf0d04bc73311b1c39988580e67b2c), URL check only, not Oriel evidence.
- 2026-12-18, lead evidence links [Next.js TS 7/ESLint scaffold decision](https://github.com/vercel/next.js/commit/db12087659c0c7791d7a084958f5fed8d232002b); evidence file names npm, crates.io, GitHub releases and the Node.js dist index/release schedule for the corresponding version rows.
