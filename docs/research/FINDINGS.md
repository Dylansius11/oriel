# Oriel: research findings

> What research established before the build, and why it shapes Oriel. Owner: Dylan.
> Labels: **[V]** verified in a primary source or stored capture (source file named), **[I]** our inference, **[U]** unknown.
> Raw captures live in the ideation workspace: `C:/Users/HP Victus/Documents/personal-projects/hackathon/ideation/events/stellar-hacks-full-orbit-2026/sources/` (files `01` to `17`), with the synthesis in `RESEARCH.md` and the full brief in `ideas/oriel/IDEA.md` section 20. Research ran 2026-12-15 to 2026-12-16; a prior-art and name refresh is open (section 9).

## TL;DR

1. **The organizer asked for this.** SDF's own idea list says "put tokenized assets to work: borrow against one, or a clean way to exit one" [V source 03].
2. **The field left it empty.** 169 entries, about 45 agent spend vaults, about 30 each of escrow, x402 and invoices, and one entry touching tokenized-fund collateral [V source 07].
3. **The demand is real but off-chain.** Binance, Bybit and OKX already accept tokenized fund shares as collateral, custodially [V source 14]. Over 40% of one issuer's instant redemptions happen at evenings, nights or weekends [V source 15].
4. **Stellar's biggest 2026 exploit came from pricing collateral off a thin market** (about 10.2M USD, 2026-02-22) [V sources 09, 17]. Oriel prices from issuer NAV with staleness and step limits.
5. **One hard dependency:** an allowlisted asset can sit in a contract account only if the issuer authorizes that contract address [V, Stellar Asset Contract docs]. Spike S1 tests it first.

## 1. The event and the organizer's intent

- [V source 01] Full Orbit is SDF's last Stellar Hacks of 2026, a year-in-review event: six protocol upgrades, RWA from 785M USD to over 5B USD, monthly payments from 1.8B USD (January) to 18.5B USD (October), new stablecoins, three cross-chain rails, x402 and MPP on mainnet, Raven MCP and Stellar Skills for AI builders.
- [V source 03] Organizer prompts by heat. Mild: price guard, CCTP deposit, passkey plus sponsored fees, Registry verified source. **Medium: agent wallet with real limits, "put tokenized assets to work: borrow against one, or a clean way to exit one", yield router.** Spicy: quantum-safe account, confidential token wallet. Wild: prediction, options, CDP, cross-chain treasury agent.
- [V source 04] Innovation is "new for Stellar, or a real twist on a known idea". A twist is enough; no "first ever" is required.
- [I] Brag test, the line SDF could repost: "tokenized treasuries on Stellar finally earn their keep", and "Protocol 27 delegated auth in the wild".

## 2. The field (169 submissions by 2026-12-15) [V source 07]

Counts are regex clusters over deduplicated one-liners from Raven's stored copy (the DoraHacks gallery is private), so they overlap and are directional [I].

| Cluster | Approx. entries | Verdict |
| --- | --- | --- |
| Agent spend-limit vaults and guards | about 45 | Saturated |
| Escrow, milestone, bounty | about 30 | Saturated |
| x402 or MPP gateways | about 30 | Saturated; on the organizer's "already built" list |
| Invoices, receipts, hash anchoring | about 30 | Crowded |
| Risk scanners | about 12 | Crowded, wrapper-like |
| Post-quantum ML-DSA accounts | 10 to 12 | Crowded for a weeks-old primitive |
| Indonesia themes (arisan and others) | about 12 | Crowded; not our edge |
| DeFi with real integrations (Blend, Soroswap, DeFindex, Zenex, Templar) | **0** | **Empty** |
| Cross-chain (CCTP, LayerZero, Axelar, USDT0) | 0 to 1 | Empty |
| **Tokenized fund collateral or exit** | **1** (a sealed-bid auction) | **Empty for the organizer's own prompt** |

[I] Many empty clusters are empty because they are hard to demo on testnet. Our answer: our own contracts plus a labelled simulated fund token and NAV, the same approach a past Blend winner used [V source 08].

## 3. Market: who holds tokenized funds and why they need dollars

| Finding | Label and source |
| --- | --- |
| Stellar activity is stablecoin payments and institutional RWA, not memecoin trading. Stablecoins on chain about 556M USD (USDC about 435.5M USD) | [V source 09] |
| RWA on Stellar: SDF's Q3 report says past 5B USD; another tracker shows 4.12B USD. Definitions differ, cite each with its source | [V source 09] |
| Lending TVL on Stellar about 109M USD; Blend about 55.1M USD, Templar about 10.8M USD (Raven, 2026-12-15) | [V source 09, RESEARCH section 8] |
| Tokenized funds have few holders: about 684 for one treasury fund token, about 997 for BENJI. BENJI had 8 transfers worth 61.8M USD in October, 3 carrying 99.5% of the value (Alea) | [V source 09] |
| BENJI pays dividends as additional shares, including weekends, but cash redemption still waits for business hours | [V source 09] |
| One European tokenized-fund issuer (Spiko) reports over 40% of instant redemptions happen in evenings, nights or weekends (SDF Meridian 2026 briefing) | [V source 15] |
| A major securities depository (DTCC) targets tokenized collateral on Stellar in H1 2027 (Blockworks) | [V source 15] |
| Binance (with Ceffu, since 2026-02-11, BENJI), Bybit (since 2026-09-28) and OKX (with a bank partner) accept tokenized fund shares as collateral. Proof of demand, custodial by design | [V source 14] |
| 10,994 accounts spent 3.98M XLM on lookalike-ticker tokens (Bitquery). Basis for issuer pinning | [V source 09] |
| Payment volume numbers conflict by about 15 times between analytics firms (1.95B USD stablecoin payments over 12 months vs 23.3B USD Q3 payment operations). Always cite the source | [V source 09] |

**What it means [I]:** holders of tokenized funds are few, large and institutional. They want liquidity outside business hours without selling and without breaking the compliance setup that lets them hold the asset. Exchanges already sell exactly this, but only by taking custody. Oriel is the self-custodied, on-chain version.

## 4. Security events that shape the design [V sources 09, 17]

- **2026-02-22, YieldBlox pool on Blend V2, about 10.2M USD.** An attacker traded USTRY (Etherfuse tokenized Treasury) on an almost empty SDEX market; the oracle's 300-second aggregation window absorbed the single trade, and the pool overvalued the collateral. Validators coordinated to quarantine about 48M XLM (73% of the movement). Reported by BlockSec, Blockaid and Consensys Diligence.
- **2026-08-25, Comet BLND-USDC pool, about 717K USD**, from a pool accounting bug.
- **Design rules taken into Oriel:** never price collateral from a thin market; price from the issuer's NAV; pause the asset when NAV is stale (no new borrows, no foreclosure); reject NAV updates that move more than a step limit without an explicit override; property-test pool accounting.

## 5. Prior art on Stellar (sources 13, 14; Raven search cross-checked by direct reads)

| Project | What it is | How it differs from Oriel |
| --- | --- | --- |
| HiYield (live, grant-funded) | Closed platform issuing its own receipt tokens, with KYC and a custodian | Custody; borrow mechanics unverified |
| BLNT V3 (mainnet since 2026-10-25, unaudited) | Money-market fork with RWA support and clawback-aware accounting | Pooled collateral, transferred in |
| Caravel (hackathon build, Meridian) | Term repo for tokenized treasuries | Collateral is transferred |
| KeyStone (Meridian entry; now https://keystoneos.xyz/financing) | Repo and securities lending where tokenized-Treasury collateral is "held in place" on the borrower's custodian's books, or delivered [V, read 2026-12-18] | **Closest idea.** The hold is kept by a custodian on its own books; in Oriel the holder's own smart account enforces the lock with no custodian. Whether KeyStone runs on Stellar today is [U] |
| Nonco / SwapGlobal (https://stellar.org/case-studies/nonco) | BENJI used as collateral for a derivatives transaction, transferred peer to peer to the counterparty [V, read by worker 2026-12-18] | Collateral moves to the counterparty; not a loan with a lien |
| Octarine (pre-release) | RFQ exit venue for tokenized assets | Exit by selling, not borrowing |
| Pontoro | Liquidity pools for private funds | Not lending |
| Koul (Istanbul 2026, 2nd) | Rules in Soroban, a keeper triggers, the user's smart account executes on XOXNO | Closest pattern for keeper plus smart account; not fund collateral in place |
| Pluto Loans | Self-repaying lending | Inactive per Raven |
| Oracle adapters (Blend-compatible TWAP and circuit breaker; price caps elsewhere) | Generic market-price safety | Not issuer NAV with a replay |

- [I] We found no Stellar product that keeps allowlisted fund shares **in the holder's own self-custodied account** under a lien with a bounded foreclose-only power. The 2026-12-18 refresh weakened the wider claim: KeyStone already sells "collateral held in place", but at a custodian. Always phrase the twist as self-custody enforced by the account, never as "in-place collateral" alone. Absence is not proof; re-check before submission (SH-07).
- [V, Stellar Asset Contract docs] Hard dependency: an allowlisted (AUTH_REQUIRED) asset can sit in a contract account only if the issuer authorizes that contract address. Per-transaction approval regimes could complicate automated foreclosure. Spike S1.
- [V, official complex-account example] An account's `__check_auth` receives every authorized call (contract, function, arguments) and can refuse any of them; the official example enforces per-token spend limits this way. The lien policy reuses the pattern. Whether the policy can read a token balance inside that check is [U], so Tier 0 tracks pledged amounts in the account's own storage.
- [V, Stellar docs delegate-auth example, read 2026-12-18] Protocol 27 (CAP-71) lets an account forward its authorization to registered delegate signers (`get_delegated_signers`, `delegate_auth`), which is how an existing wallet can sign for an Oriel account.
- [V source 09] Zenex has a live mainnet and a testnet app; its contract interface and asset list are [U] (spike S9).

## 6. Past winners: what wins on Stellar [V source 08, 93 winner rows over 18 events]

| Winner | Award | What it does | Why it won [I] |
| --- | --- | --- | --- |
| Cards402 | Stellar agents x402/Stripe/MPP, 1st | Agent wallets, spend management, real Visa card issuance | Crypto becomes a real card |
| Nest | HackMeridian 2026, 1st | Discovery and wallet-approved execution across Stellar DeFi | Real DeFi, human approves |
| Alloy | HackMeridian 2026, 1st | Multi-asset fund tokens of real assets, on mainnet | Live RWA |
| Pera Wallet | Istanbul 2026, 1st | Smart wallet: local anchor to USDC, idle funds to DeFindex, daily agent caps | Real local rail |
| Koul | Istanbul 2026, 2nd | Keeper triggers rules the user's smart account executes | Automation with limits |
| Blend Pool Creator | Stellar Hacks Blend, 1st | Launch custom Blend pools | Real sponsor primitive |
| Olio, Wraith, Umbra | Privacy winners | Confidential payments and wallets | Privacy UX |

**Pattern [I]:** winners are rarely first of their kind. They attach a real rail or real DeFi to a known mechanism and ship a clean UX that runs on clone. No winner is a dashboard or a scanner. Oriel follows the pattern: a known product (fund-share collateral), a real twist (the account enforces the lock), real testnet contracts, and visible on-chain refusals.

**Borrowed genes, with credit [V per hub Bible and source 08]:** Zona (borrow against tokenized stocks, Arbitrum Open House), Lockgate (exit infrastructure for tokenized credit), Atoma (RWA yield vault), Hobba (self-repaying loan payments, Colosseum), Koul (keeper plus smart account), and the Bible lines "autonomy with a leash judges can see" and "show one refusal on screen".

## 7. Judges

- [V source 04] Judges are chosen by the organizer and will clone, build and run submissions and check on-chain references. Names unpublished [U].
- [I] Panel card: SDF DevRel and ecosystem engineers. They decide by whether it runs, whether contract IDs are real, and whether the Stellar part is load-bearing. Pet peeve: unverified claims and mocked data presented as real. **Killer question:** "What is simulated, and show me the transaction where the guarantee holds." Our answer is the proof page SC-08.

## 8. Ideas considered and why they died

Kept here so nobody re-proposes a dead idea without a new fact.

| Idea | One-liner | Outcome |
| --- | --- | --- |
| Lifebuoy | A helper bot repays or tops up your loan before liquidation | In Oriel as Autopilot Protect (F11) |
| Egress | Sign once to exit a fund into USDC on another chain | Killed: others already do it |
| Hedgeline | The loan opens a short on a perps market to offset a price drop | Tier 2 strategy (F18); known globally, new on Stellar only |
| Fixed-rate borrowing | A loan whose rate is fixed | Roadmap |
| Tranche cover | Senior and junior lender classes; the junior slice takes losses first | Roadmap |
| Binbook | A trading venue with liquidity in price bins | Killed: weak hook |
| Private netting | Companies settle mutual debts privately | Killed: published since 2020 and live on Stellar |
| Corridor prefunding | Pre-funding payout accounts abroad | Killed: crowded |
| Routing and auto-repay | Choose where borrowed USDC goes; income repays the debt | Tier 2 Route (F17) |
| Typed agent tools | Safe, limited commands an AI agent can call | Tier 1 (F15) |
| Issuer pinning | Only the exact issuer's token is accepted | Tier 0 (F4) |
| Clawback Clock | The issuer must announce a clawback and wait 24 hours | Tier 2 (F20) |
| Sealed-bid auction | Buyers bid in secret for foreclosed shares | Tier 2 (F21) |
| Quantum canary | A bait address that reveals a quantum attack | Out: not new |
| Touchstone | Price guard that refuses manipulated prices, with an exploit replay | Tier 2 module (F19); standalone it is a niche patch (source 17) |
| Standalone post-quantum account, confidential tokens | | Out: crowded or too heavy |
| FX forward from two yields, reversible payments, ISO 20022 bridge, redemption backstop, endowment wallet, agent-wallet devtool | | Out: complex, saturated, boring hook, or overlapping |
| Agent spend vaults, arisan, privacy pools, prediction markets | | Rejected 2026-12-15: crowded or on the organizer's "already built" list |

## 9. Open research items

| Item | Why | Owner | Status |
| --- | --- | --- | --- |
| Prior-art refresh (Raven, GitHub, web) | "We found no Stellar product that" must be re-checked before submission | Dylan before submit (SH-07) | First refresh done 2026-12-18, section 11 |
| Oriel name check (web, domains, X, trademarks) | Avoid a collision; Raven showed no exact Stellar match | Dylan | Open, blocker B-03 |
| Real issuer onboarding path (BENJI, Spiko, Etherfuse) | Pilot story for Market fit | Dylan | [U] |
| NAV feeds for named fund tokens on Stellar | Touchstone (F19) assumption | Bagas | [U] none found |
| Testnet USDC for the pool | Real vs stand-in USDC | Bagas | Spike S6 |
| Testnet yield venue for the safe strategy | Real vs stand-in yield | Bagas | Spike S8 |

## 10. Evidence quality notes

- The DoraHacks gallery is private; the census comes from Raven's stored copy [V].
- X posts were not readable during research (blocked), so organizer posts on X are [U].
- Where two sources disagree, the capture file in `sources/` shows both.
- Captures are dated 2026-12-15 to 2026-12-16; numbers older than that are cited from their own reports.

## 11. Refresh of 2026-12-18 (prior art and name)

Read-only web research on 2026-12-18. Full notes stayed in the lead's scratch folder; the facts that matter are below.

**Prior art: claim weakened, still holds in its narrow form.**
- [V] KeyStone (https://keystoneos.xyz/financing) now sells repo and securities lending with tokenized-Treasury collateral "held in place" at the borrower's custodian, verified on the custodian's own books, then held for the term or delivered. That is the closest idea to Oriel. The difference: a custodian keeps the hold; in Oriel the holder's own smart account enforces it, with no custodian and a foreclose-only power for the lender.
- [V] Nonco and SwapGlobal used BENJI as collateral for a derivatives trade on Stellar (https://stellar.org/case-studies/nonco), with the collateral transferred to the counterparty.
- [V] Koul (https://koul.me/) remains the closest smart-account pattern (keeper triggers, user's account executes), not fund collateral.
- [U] Public Full Orbit builds since 2026-12-15 were not readable (gallery private).
- **Rule:** pitch the twist as "self-custody enforced by the account", never as "in-place collateral" alone.

**Name "Oriel": collision risk high for a crypto finance product [I].**
- [V] Oriel Markets (https://orielmarkets.com/) publishes reference curves for macro-event (prediction) markets and a monitor for a digital dollar trading on Uniswap: an exact-name, crypto-adjacent financial product.
- [V] Oriel Finance (https://www.orielfinance.com/) is a mortgage finance specialist; Oriel Financial Solutions (https://orielmoney.in/) offers financial services in India.
- [V] Diggit lists an "Oriel" crypto token on Elysium (unverified team, per the listing).
- [V] Domains: oriel.xyz is listed for sale (its llms.txt says so); getoriel.com is a meeting-notes app; oriel.fi redirects to a Finnish company. oriel.finance and oriel.money could not be checked [U].
- [U] Trademarks: search snippets suggest an ORIEL mark in an insurance and financial category (US) and a class 36 registration (India); neither was confirmed on an official register. X handles could not be verified (blocked).
- **Decision for Dylan (B-03):** keep "Oriel" for the hackathon, or add a qualifier now (for example "Oriel Protocol") before the README and video are made. This is not legal advice; a proper trademark search is needed before any launch.
