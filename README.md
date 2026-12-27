# Oriel

![Oriel: borrow against your fund shares without handing them over. A hand rests on a locked wooden chest.](docs/images/banner.jpg)

**Oriel is the self-custody finance protocol for tokenized fund shares: every asset stays yours.**

Need cash from your fund? Today you sell your shares, or hand them to an exchange. With Oriel they stay in your own account and still work for you. *Your shares stay. Your capital moves.*

[**Open the app**](https://oriel-protocol.vercel.app) · [**Break a rule yourself**](https://oriel-protocol.vercel.app/app/proof) (no wallet needed) · [**See the proof**](#proof) · [**Read the code**](contracts/)

[![Web CI](https://github.com/Dylansius11/oriel/actions/workflows/web-ci.yml/badge.svg)](https://github.com/Dylansius11/oriel/actions/workflows/web-ci.yml) [![Contracts CI](https://github.com/Dylansius11/oriel/actions/workflows/contracts-ci.yml/badge.svg)](https://github.com/Dylansius11/oriel/actions/workflows/contracts-ci.yml) ![Network: Stellar testnet](https://img.shields.io/badge/network-Stellar%20testnet-14110d) [![License: MIT](https://img.shields.io/badge/license-MIT-c09a45)](LICENSE)

| [Borrow](#borrow) | [Protect](#protect-the-anti-liquidation-bot) | [Earn](#earn) | [Pay](#pay) | [Guard](#guard) |
| --- | --- | --- | --- | --- |
| Cash against your shares, up to 85% of their value, in one signature | A bot repays part of the loan when the price drops. It can never take your shares | Lend spare dollars and earn the interest borrowers pay | Set who, how much and until when. The contract enforces it | A post-quantum key can cancel large payments. Old prices stop new loans |

**Why it works:** your account is a smart contract. While you borrow, it locks the pledged shares in place, so the lender is covered without ever holding them. If the price falls too far, just enough shares are sold to cover the loan.

Live on Stellar testnet with test money.

## Contents

1. [Check it in two minutes](#check-it-in-two-minutes)
2. [The problem](#the-problem)
3. [The solution: how it works](#the-solution-how-it-works)
4. [Architecture](#architecture)
5. [Features](#features)
6. [Proof](#proof)
7. [Honest status: real and simulated](#honest-status-real-and-simulated)
8. [Track and judging map](#track-and-judging-map)
9. [Getting started: run it locally](#getting-started-run-it-locally)
10. [Project structure](#project-structure)
11. [Built during the window, and AI disclosure](#built-during-the-window-and-ai-disclosure)
12. [Risks and limitations](#risks-and-limitations)
13. [Roadmap](#roadmap)
14. [Team and license](#team-and-license)

## Check it in two minutes

| Time | Do this | What you see |
| --- | --- | --- |
| 0:30 | Open [Proof](https://oriel-protocol.vercel.app/app/proof), pick the thin pool or drag the price out of the band, press **Check price** | A live contract on Stellar answers no, with its error code. No wallet needed |
| 0:30 | Open the [refused transfer](https://stellar.expert/explorer/testnet/tx/2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c) and the [bot rescue](https://stellar.expert/explorer/testnet/tx/903894d473f917c787c2b461acac308eeec147b04c4a718578c7f783ff1d8e30) | One failed transaction and one successful one, both on purpose |
| 1:00 | Read [`auth.rs`](contracts/oriel-account/src/auth.rs), the guard that says no | The rule is code in your account, not a promise from us |

Have a [Freighter](https://varialwallet.com/) wallet (now called Varial) set to testnet? Open the [app](https://oriel-protocol.vercel.app/app), take test shares from the faucet, borrow against them, then press **Try move out**.

## The problem

Tokenized funds are already used as collateral. The catch is who holds them.

| Who accepts fund shares as collateral | Who holds the shares |
| --- | --- |
| [Binance, with Franklin Templeton](https://www.franklintempleton.com/press-releases/news-room/2026/franklin-templeton-and-binance-advance-strategic-collaboration-with-institutional-off-exchange-collateral-program) | A custodian |
| [Bybit, with Franklin Templeton](https://unchainedcrypto.com/bybit-accepts-franklin-templetons-tokenized-money-fund-shares-as-off-exchange-collateral/) | A custodian |
| [OKX, with Standard Chartered](https://www.sc.com/en/press-release/standard-chartered-and-okx-launch-world-leading-collateral-mirroring-programme/) | A custodian |
| **Oriel** | **You** |

The demand is real, and so is the cost of the usual way: once the shares leave, you trust someone else to give them back. Selling instead of borrowing ends your position, and many fund redemptions wait for business hours.

**Who feels it:** a small company or fund with idle cash in tokenized fund shares that needs dollars on a Friday night.

A normal wallet cannot solve this, because its owner can always sign a transfer. That is why lenders ask for custody. An account that runs its own code can solve it: it can say no to its own owner.

## The solution: how it works

![Diagram: dollars move from lenders to you, while 120,000 fund shares stay locked in your Oriel account. Moving them out is refused.](docs/images/how-it-works.png)

1. **Move in.** Your wallet gets one Oriel account at an address you can compute in advance. You own it.
2. **Borrow.** One signature. The market pays you USDC, and your account locks the pledged shares in place.
3. **Try to move them.** The account refuses: `LienActive #100`. The lender holds zero shares.
4. **Repay.** The lock opens and the shares are free.

![Diagram: at 85% loan to value new borrowing stops, at 87% the bot repays part of the loan, at 90% just enough shares can be sold.](docs/images/loan-lines.png)

The lender has one power, and only past the last line: sell just enough shares to an approved buyer to cover the loan, in one transaction or not at all. The rest stays in your account.

```mermaid
sequenceDiagram
  autonumber
  actor You as You (existing wallet)
  participant Acc as oriel-account
  participant Mkt as oriel-market
  participant Nav as nav-feed
  You->>Acc: owner_call(OpenLoan), one signature
  Acc->>Mkt: open_loan_by_account
  Mkt->>Nav: read issuer price and its age
  Nav-->>Mkt: NAV, fresh or refused
  Mkt->>Acc: lock pledged shares in place (lien)
  Mkt-->>Acc: pay USDC
  You->>Acc: try to transfer pledged shares
  Acc-->>You: refused, LienActive (100)
  You->>Acc: owner_call(RepayAndClose)
  Acc->>Mkt: repay the debt
  Acc-->>You: lien released, shares free
```

*Figure 1. One loan, from signature to release. The shares never travel to the market.*

## Architecture

![Architecture: your wallet signs calls to your Oriel account, which sits at the center on Stellar and talks to the market, strategies and factory. The Protect bot acts only within limits.](docs/images/architecture.png)

*Figure 2. Components and trust boundaries. Every box is a folder in this repository. If our site and servers go offline, the account rules still hold on chain.*

<details>
<summary><b>The same architecture as text, with every edge</b></summary>

```mermaid
flowchart LR
  subgraph user["Your side: only you hold the key"]
    W["Your wallet"]
    WEB["apps/web + packages/sdk"]
  end
  subgraph off["Team services: never hold your key"]
    BOT["services/keeper<br/>Protect bot"]
    API["Demo API<br/>faucet, test price"]
  end
  subgraph chain["Stellar testnet: the rules"]
    FAC["oriel-factory"]
    ACC["oriel-account<br/>holds shares, says no"]
    MKT["oriel-market<br/>pool, loans, sale"]
    NAV["nav-feed<br/>issuer price"]
    STR["strategies<br/>Earn"]
    RTE["oriel-route<br/>Pay"]
    GATE["issuer-gate<br/>24 h notice"]
  end
  WEB -->|"asks for a signature"| W
  W -->|"owner_call"| ACC
  FAC -->|"deploys one per wallet"| ACC
  ACC -->|"borrow, repay"| MKT
  MKT -->|"lock, release, sell past 90%"| ACC
  MKT -->|"reads price and age"| NAV
  MKT -->|"accepts only its accounts"| FAC
  BOT -->|"repay and rebalance, within limits"| ACC
  ACC -->|"capped deposits"| STR
  RTE -->|"sends a share of income to the loan"| MKT
  API -->|"publishes test NAV"| NAV
  GATE -->|"delays issuer actions"| TOK["demo fund token"]
```

*The same picture in text form, so people and tools can read each connection.*

</details>

```mermaid
stateDiagram-v2
  [*] --> Free: shares moved in
  Free --> Locked: open loan, up to 85% LTV
  Locked --> Warning: LTV reaches 87%
  Warning --> Locked: bot or owner repays
  Warning --> Sale: LTV reaches 90%
  Sale --> Free: just enough shares sold, rest stays
  Locked --> Free: repay in full
  Free --> [*]: move out any time
```

*Figure 3. Life of pledged shares. The market and the account enforce each change, not the app.*

### Why the lock holds

| Attack | What stops it | Where |
| --- | --- | --- |
| Owner signs a transfer of pledged shares | Refused, `LienActive #100` | [`auth.rs`](contracts/oriel-account/src/auth.rs), [`owner_call.rs`](contracts/oriel-account/src/owner_call.rs) |
| Someone gets an allowance and pulls the shares | Allowances on shares are off from day one, `ApprovalDisabled #102` | [`auth.rs`](contracts/oriel-account/src/auth.rs) |
| Rules changed in the middle of a loan | Refused, `AccountLocked #101`. No contract has an upgrade function | [`oriel-account`](contracts/oriel-account/src/) |
| Fake token with the same ticker | The market pins the exact contract, `UnknownIssuer #300` | [`loans.rs`](contracts/oriel-market/src/loans.rs) |
| Old or manipulated price | Price older than 72 h stops new loans and sales, `NavStale #302`. A jump over 5% needs an explicit override, `StepTooLarge #401` | [`nav-feed`](contracts/nav-feed/src/lib.rs) |
| Lender sells too early | Refused below 90%, `NotForeclosable #305` | [`foreclose.rs`](contracts/oriel-market/src/foreclose.rs) |
| Helper bot goes rogue | It can repay your loan and move idle USDC between strategies you allowed, all within your caps. It cannot send shares or cash out. `HelperScopeViolation #110` | [`auth.rs`](contracts/oriel-account/src/auth.rs) |

The guard is **deny by default**: an action that is not on the list does not run. More detail: [architecture](docs/technical/ARCHITECTURE.md), [contract specification](docs/technical/SMART-CONTRACT.md), [security self-review](docs/technical/SH-03-SECURITY-SELF-REVIEW.md).

### Why Stellar

- **Smart accounts are native.** An account can be a contract that checks every call it is asked to approve. The whole product rests on this.
- **Real funds live here.** Stellar Assets carry issuer controls that regulated funds need, and Oriel works with them instead of around them.
- **Signature checks on chain.** The Guardian key uses ML-DSA-44, verified inside the contract. It follows Stellar's own [quantum readiness](https://developers.stellar.org/docs/build/quantum-readiness) work.

### Tests

| Suite | Passing |
| --- | --- |
| Rust contracts, with fuzz tests for pool accounting and sale math | 32 |
| TypeScript SDK | 196 (1 skipped) |
| Web app | 118 |
| Protect bot | 21 |
| Fee relayer | 2 |

CI also runs format, `clippy -D warnings`, type checks and builds: [contracts](.github/workflows/contracts-ci.yml), [web](.github/workflows/web-ci.yml).

## Features

One account, five jobs. Your fund shares never leave it to do any of them.

### Borrow

Up to 85% of your share value in USDC, in one signature. The screen shows the fee, the rate and how far the price can fall before anything is at risk.

![Borrow screen: 100,000 test USDC against 120,000 test shares, 83.5% loan to value, zero shares sent to the pool.](docs/images/app-borrow.png)

Then try to take the shares out. The account says no, and the pool still holds zero.

![Vault screen: the Oriel account holds 120,000 pledged shares, the lending pool holds 0, and a move out is refused with LienActive 100.](docs/images/app-refused.png)

### Protect: the anti-liquidation bot

Set aside a cash buffer and limits before you borrow. If the price falls and your loan reaches 87%, a bot repays part of it from that buffer. It can never take your shares.

**Seen live:** the price dropped, and 15 seconds later the bot [repaid 2,000 USDC](https://stellar.expert/explorer/testnet/tx/903894d473f917c787c2b461acac308eeec147b04c4a718578c7f783ff1d8e30). Debt went from $100,250 to $98,250.

![Protect screen: automatic rescue armed at 87%, with buffer, limit per rescue, daily limit and the last rescue of 2,000 USDC.](docs/images/app-protect.png)

### Earn

Lend spare USDC to the pool and earn the interest borrowers pay. The rate follows demand, so it is never a promise. The account can also place idle USDC in allowed strategies, up to a cap you set.

![Earn screen: pool use, interest rate curve and a deposit form.](docs/images/app-earn.png)

### Pay

Set the rule once: who can be paid, how much, until when. The contract enforces it. You can also send a share of every incoming payment to your loan. A payee who is not on the list gets nothing, `PayeeNotAllowed #801`.

![Pay screen: a payment to an address that is not on the list is refused by the contract with PayeeNotAllowed 801.](docs/images/app-pay.png)

### Guard

- **Guardian.** Large USDC transfers wait in a queue. A second key can cancel them, even if your main key is stolen. That key is post-quantum (ML-DSA-44), and the contract checks its 2,420-byte signature.
- **Data freshness.** Every price carries its age. Too old, and the market stops lending instead of guessing.
- **Clawback Clock.** Issuers of regulated tokens can freeze or claw back. Our gate makes them announce it 24 hours ahead, on chain.
- **Lookalike check.** Oriel accepts one exact token contract, never a name.

## Proof

All transactions below were checked on Horizon on 2026-12-27.

| What happened | Result | Transaction |
| --- | --- | --- |
| Owner tries to move pledged shares (v0.1 contracts, same rule) | **Refused** on chain, `LienActive` | [`2fc56e78`](https://stellar.expert/explorer/testnet/tx/2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c) |
| Account created for a wallet | Success | [`32b7b894`](https://stellar.expert/explorer/testnet/tx/32b7b89477bd81c9df520ab688680a190c535850e80f8c16df18e73b7ab7b867) |
| Loan opened with one signature | Success | [`b10b7336`](https://stellar.expert/explorer/testnet/tx/b10b73368543d0b2f5d5c1b28be9e75d864eb857b44c24984b68c15254f66877) |
| Bot repays 2,000 USDC after a price drop | Success | [`903894d4`](https://stellar.expert/explorer/testnet/tx/903894d473f917c787c2b461acac308eeec147b04c4a718578c7f783ff1d8e30) |
| Sale past 90%, in one transaction | Success | [`35080161`](https://stellar.expert/explorer/testnet/tx/3508016194ec37b24138d544f24975d918ae1e86d9f5a1382b2bd3f17813f736) |
| Leftover shares go back to the owner's wallet | Success | [`b725bdf9`](https://stellar.expert/explorer/testnet/tx/b725bdf976f860c5bfdbf58cfda41482299daf8416bc2be5abbd46d5d5e19f29) |
| Lender deposits USDC | Success | [`775cdd85`](https://stellar.expert/explorer/testnet/tx/775cdd85135ef9b75be80246718d3bfbc6dd4432bc1d4139c7d623a23fc24e41) |
| Post-quantum key cancels a queued payment | Success | [`b89cf3bc`](https://stellar.expert/explorer/testnet/tx/b89cf3bc2c7027f919d13436fe1b9e64f69ec647e54cb9cd89c7fac54659d67a) |
| Incoming money repays a loan by rule | Success | [`8292bc8b`](https://stellar.expert/explorer/testnet/tx/8292bc8b6576fdc56daaeda3d0ec543f5f44e972851c5cbc4ae2bd82b5948917) |
| Issuer emergency action, committee plus post-quantum signature | Success | [`06d0a8e0`](https://stellar.expert/explorer/testnet/tx/06d0a8e088e3f951b338ffc91becf4292eb7f7982f91dc4257137ba9593ac514) |
| Sealed-bid auction settles, surplus goes to the owner | Success | [`5c443680`](https://stellar.expert/explorer/testnet/tx/5c443680809695a72d1eb0841cf599a7caf3120597bba22b6e5952d1607e6122) |

Most refusals never reach the ledger, because the network simulates a call before it is sent and our contracts say no right there. That costs the user nothing. The first row is one we pushed through on purpose.

### Deployed contracts

Stellar testnet, protocol 30. Each name links to the explorer.

| Contract | Job | Address |
| --- | --- | --- |
| [oriel-account](https://stellar.expert/explorer/testnet/contract/CC462WKO22AN2TW6YMK7G7VC2RG2QNHC2VJ7ZQBUXAOBRKGYSKDGEK2Y) | Holds your assets, enforces the lock. One per wallet, this is the demo one | `CC462WKO22AN2TW6YMK7G7VC2RG2QNHC2VJ7ZQBUXAOBRKGYSKDGEK2Y` |
| [oriel-factory](https://stellar.expert/explorer/testnet/contract/CBYJTMF4UEM7UQVMYAOHAD6KPHW77TWJXKRPDEIQBXQOGI7KFKAZATIE) | Creates accounts, proves they are genuine | `CBYJTMF4UEM7UQVMYAOHAD6KPHW77TWJXKRPDEIQBXQOGI7KFKAZATIE` |
| [oriel-market](https://stellar.expert/explorer/testnet/contract/CBM7KFA44IUA7MW7IFTAQZAH5LT5UMKZYLZRCO2GKMP2P5MCWXD3WK4H) | Lending pool, loans, sale | `CBM7KFA44IUA7MW7IFTAQZAH5LT5UMKZYLZRCO2GKMP2P5MCWXD3WK4H` |
| [nav-feed](https://stellar.expert/explorer/testnet/contract/CBKK3EJOCU4URNG7XVEZWAOX7YFW6OUPA6MAZFQJNJPH4LQZ2TY42EMC) | Issuer price with age and step limits | `CBKK3EJOCU4URNG7XVEZWAOX7YFW6OUPA6MAZFQJNJPH4LQZ2TY42EMC` |
| [oriel-route](https://stellar.expert/explorer/testnet/contract/CAVHCFFN2GVUNPXH26UCFGGZLPULR6NOD6WRGXLZYRMS3PRWTO6K3YAG) | Payment rules | `CAVHCFFN2GVUNPXH26UCFGGZLPULR6NOD6WRGXLZYRMS3PRWTO6K3YAG` |
| [issuer-gate](https://stellar.expert/explorer/testnet/contract/CCBTE4N5V2P7VCBJT7RFXYGY2CXJPNYZ75MVX4OH7FYWOE6UKL7WW5HB) | Clawback Clock | `CCBTE4N5V2P7VCBJT7RFXYGY2CXJPNYZ75MVX4OH7FYWOE6UKL7WW5HB` |
| [touchstone-guard](https://stellar.expert/explorer/testnet/contract/CB7KYQB3P5WCMVGXMWNOUERKKHVRRUDZPV554AA3C6GDG65AGNIXDG5J) | Refuses thin or off-price markets | `CB7KYQB3P5WCMVGXMWNOUERKKHVRRUDZPV554AA3C6GDG65AGNIXDG5J` |
| [oriel-auction](https://stellar.expert/explorer/testnet/contract/CCE3YRZITTA4AZATTUESMSO6K3V4MTIM3FRB2YVBJOLJ3FIN34PQG6Q3) | Sealed-bid sale | `CCE3YRZITTA4AZATTUESMSO6K3V4MTIM3FRB2YVBJOLJ3FIN34PQG6Q3` |
| [safe-strategy](https://stellar.expert/explorer/testnet/contract/CC5L7G3TVG6YATNHPEKDFHH4KD2HW3WEKA3BFEHUJZRFLTGJ5R5576T3) | Earn, simulated rate | `CC5L7G3TVG6YATNHPEKDFHH4KD2HW3WEKA3BFEHUJZRFLTGJ5R5576T3` |
| [zenex-strategy](https://stellar.expert/explorer/testnet/contract/CCESJWHI5UVQVMHMIEPUVMH3UFMXNYYP6X6Q3ID2KWAMNSQY6LODWU4O) | Earn, simulated hedge written by us | `CCESJWHI5UVQVMHMIEPUVMH3UFMXNYYP6X6Q3ID2KWAMNSQY6LODWU4O` |

Machine-readable records with ledgers and WASM hashes: [core](deployments/testnet-owner-call.json), [core receipts](deployments/testnet-owner-call-receipts.json), [account features](deployments/testnet-tier1-receipts.json), [route, gate, auction, price guard](deployments/testnet-tier2-receipts.json).

## Honest status: real and simulated

| Part | Status |
| --- | --- |
| Account lock, refusals, factory, lending pool, interest, repay, sale | **Live** on testnet, usable in the app |
| Protect bot, payment rules, Guardian key, Clawback Clock, price guard | **Live** on testnet, usable in the app |
| Passkey signer, sponsored fees, sealed-bid auction | **Live contracts and services** with receipts, no app flow yet |
| Fund share token (ORSH) | **Simulated.** We are the issuer. It is not a real fund |
| Share price (NAV) | **Simulated.** We publish it, and the stale and step limits on it are real |
| USDC | **Test stand-in**, not Circle's token |
| Strategy yields | **Simulated** rates in contracts we wrote |
| Issuer, approved buyer, bot operator | **Played by our team** on testnet |
| Price guard and Clawback Clock | Work on demo assets. They do not yet price or control Oriel loans |
| Security review | By the contract author only. No outside audit |

## Track and judging map

Event: [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit), one open track. Prompt we answer: *"put tokenized assets to work: borrow against one, or a clean way to exit one"*.

| Criterion | Weight | Where to look |
| --- | --- | --- |
| Working product | 30% | [Live app](https://oriel-protocol.vercel.app), [transactions](#proof), [status table](#honest-status-real-and-simulated) |
| Innovation | 25% | An account that refuses its own owner while a loan is open: [`auth.rs`](contracts/oriel-account/src/auth.rs). A post-quantum key that cancels payments: [`tier1.rs`](contracts/oriel-account/src/tier1.rs) |
| Market fit | 25% | Three large exchanges already take fund shares as collateral, all through custody: [the problem](#the-problem). Research: [findings](docs/research/FINDINGS.md) |
| Code quality | 20% | [369 tests](#tests), checked arithmetic, typed errors, no upgrade path, [threat table](#why-the-lock-holds) |

## Getting started: run it locally

You need Node 22.12 or newer and pnpm 12. For contracts, also Rust 1.100.1 and Stellar CLI 30.1.0.

```sh
git clone https://github.com/Dylansius11/oriel.git
cd oriel
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

The app opens at `http://localhost:3000` and reads the contracts already on testnet. No keys are needed to look around or to use your own testnet wallet. The faucet and the test price controls need server keys, so use the [live app](https://oriel-protocol.vercel.app) for those. Variable names are in [`.env.example`](.env.example).

```sh
pnpm test                          # SDK, web, bot, relayer
cd contracts && cargo test         # contracts
```

Bot guide: [services/keeper](services/keeper/README.md).

## Project structure

```text
contracts/
  oriel-account/      your account: the lock, limits, Guardian
  oriel-factory/      one account per wallet
  oriel-market/       pool, loans, sale
  nav-feed/           issuer price
  oriel-route/        payment rules
  issuer-gate/        Clawback Clock
  touchstone-guard/   market price guard
  oriel-auction/      sealed-bid sale
  strategies/         Earn adapters
packages/
  sdk/                typed calls, refusal codes, wallet flow
  contracts-client/   generated bindings
services/
  keeper/             Protect bot and sale keeper
  relayer/            sponsored fees
apps/web/             the app (Next.js 16, React 19)
deployments/          addresses and receipts
docs/                 product, architecture, security, research
```

## Built during the window, and AI disclosure

| | |
| --- | --- |
| Before the event | Nothing. No earlier project code was imported |
| First commit | 2026-12-18, inside the submission window |
| History | More than 130 commits, contracts first, then SDK, app and bot |
| Built on | Soroban SDK 30.1, Stellar JS SDK 17.5, Next.js, React, Motion, GSAP |

**AI tool disclosure.** We used AI coding assistants for parts of the code, tests and docs, and image models for the paintings. The team set the design, reviewed the changes, and tested them on testnet.

## Risks and limitations

- **Your shares can still be sold.** If the price falls past 90% and nobody repays, just enough of them go to an approved buyer. The buffer lowers that risk. It does not remove it.
- **Testnet only.** No real money, no outside audit yet.
- **The price comes from the issuer.** Oriel limits its age and its jumps, but it trusts who signs it.
- **Issuers keep their legal powers.** A real issuer can freeze or claw back its own token. Oriel can make that visible, not impossible.
- **Set the rules before you borrow.** Protect and Guardian settings are locked while a loan is open.
- **One asset, one market** in this version.

## Roadmap

Next 90 days:

1. Talk to two fund issuers active on Stellar about a pilot.
2. Outside audit of the account, market and price feed.
3. A price feed signed by a real issuer.
4. One partner lender for the pool.
5. App screens for passkeys and sponsored fees.

No mainnet before the audit.

## Team and license

| Who | What |
| --- | --- |
| **Dylan** | Product, frontend, connecting the app to the chain |
| **Bagas** | Smart contracts, backend services |

[MIT](LICENSE). Your shares stay. Your capital moves.
