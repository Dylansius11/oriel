# Oriel: hackathon contract

> The rules we are judged by, the clock we work against, and what must be in the submission. Owner: Dylan.
> Labels: **[V]** verified in a primary source (source id below, captured 2026-12-15 unless noted), **[I]** our inference or plan, **[U]** unknown.
> Source captures live in the ideation workspace: `C:/Users/HP Victus/Documents/personal-projects/hackathon/ideation/events/stellar-hacks-full-orbit-2026/` (`EVENT.md`, `sources/01` to `04`). Only Dylan contacts organizers.

## TL;DR

- **Event:** Stellar Hacks: Full Orbit on DoraHacks, run by the Stellar Development Foundation (SDF). Single open track, no sponsor bounties. https://dorahacks.io/hackathon/stellar-hacks-full-orbit [V S1, S4]
- **Deadline:** **2026-12-29 20:00 UTC = 2026-12-30 03:00 WIB.** The DoraHacks countdown is the official clock [V S1, S4]. We submit by **2026-12-29 08:00 UTC (15:00 WIB)** [I].
- **Scored on:** Working product 30, Innovation 25, Market fit 25, Code quality 20. Judges clone, build and run; anything they cannot confirm counts as not done; ties go to the higher Working product score [V S4].
- **Must ship:** public repo with full source and a README (what, who for, how to run, what is mocked), something running on Stellar testnet with contract IDs or tx hashes, run steps, a DoraHacks BUIDL submission. Video optional; we record one anyway [V S1, S4].
- **Biggest traps:** only work done in the submission window counts; simulated parts must be labelled; every team member must be 18 or older; the payee must pass ID, selfie and tax checks within 14 days or the prize is forfeited [V S4].

## 1. Timeline (UTC, WIB in brackets)

| When | What | Status |
| --- | --- | --- |
| 2026-12-10 16:00 | Pre-registration opened | [V S1] |
| 2026-12-14 16:00 (23:00 WIB) | Submissions opened; build permission open since then | [V S1, S4] |
| 2026-12-18 | Oriel repo created, first commit, documentation foundation | done [V git log] |
| 2026-12-18 to 2026-12-19 | Spikes S1 to S4 (Bagas), gate G1 | planned [I] |
| 2026-12-24 | **G4: Tier 0 complete and recorded** | planned [I] |
| 2026-12-27 | **G5: feature freeze**; README, proof page, fresh-clone test, video | planned [I] |
| 2026-12-28 | Buffer, polish, final deploy with frozen contract IDs | planned [I] |
| 2026-12-29 08:00 (15:00 WIB) | **Our submit time** on DoraHacks | planned [I] |
| 2026-12-29 20:00 (2026-12-30 03:00 WIB) | **Official deadline** | [V S1, S4] |
| Unknown | Judging and results dates | [U] |

The original ideation plan put the go or no-go commit gate on 2026-12-18 after spikes S1 to S4. No spike has run yet [V], so that gate moves to the moment S1 to S3 report (gate G1 in `docs/BUILD-PLAN.md`).

## 2. Judging and how we earn each point

| Criterion | Weight | Official question [V S1, S4] | What earns it for Oriel [I] | Proof artifact |
| --- | --- | --- | --- | --- |
| Working product | 30 | Does it build, run and do what your README says? | One command runs the demo; the never-cut flow works on testnet; refusals, rescue and foreclosure reproducible by script; no hidden manual steps | README run section, `deployments/testnet.json`, proof page SC-08 with tx hashes, fresh-clone log |
| Innovation | 25 | Is this new for Stellar, or a real twist on a known idea? | The account itself enforces the lock; the lender holds one narrow foreclose power, not custody; issuer pinning; limited helper keys. Twist on a known product (exchange collateral programs), stated honestly | PRD sections on insight and prior art; on-chain refusal tx (`LienActive`) |
| Market fit | 25 | Who is it for, and would they actually use it? | Named personas, after-hours liquidity pain with numbers, revenue model, pilot path through one issuer | PRD problem and business sections, `docs/research/FINDINGS.md` |
| Code quality | 20 | Would another developer trust it and build on it? | Modular contracts, a test for every deny rule and the foreclosure math, property tests for pool accounting, typed SDK, threat model, lint clean, no secrets | `contracts/` tests, `docs/technical/`, CI |

Ties go to the higher Working product score [V S4], so Working product wins every trade-off.

## 3. Prizes and payout

| Place | Amount (paid in XLM at a public rate on the send day) |
| --- | --- |
| 1st | USD 3,000 |
| 2nd | USD 2,000 |
| 3rd | USD 1,250 |
| 4th | USD 1,000 |
| 5th | USD 750 |
| 6th to 10th | USD 400 each |

Total USD 10,000. Prizes go to the project, one prize per project, one payee per project. Fewer than ten eligible submissions means unawarded places [V S4].

**Payout conditions [V S4]:** the payee passes Didit verification (government photo ID, live selfie, sanctions and PEP screening), submits a tax form (W-8BEN for non-US persons [I]) and gives a Stellar address they control, all within 14 days of notice, or the prize is forfeited.

## 4. Eligibility and conduct

- **Age and place [V S4]:** every team member must be 18 or older (age of majority where they live) and not located in Cuba, Iran, North Korea, Syria, Russian-controlled Ukraine or other comprehensively sanctioned places, not on sanctions lists, not where holding crypto is illegal, and not an SDF employee, Stellar Hacks team member, judge or their household. Indonesia is not excluded [I from the list].
- **Team:** Dylan (over 18 [V, founder]) and Bagas (age [U]). Team size cap: none stated [U].
- **In-window rule [V S4]:** "Only work done during the submission period is scored. Your repository as it stood at the deadline is what gets judged." This repo was created on 2026-12-18 inside the window. Never import earlier project code (for example Countersign or Crest) as product code.
- **Open source [V S1, S4]:** public GitHub, GitLab or Bitbucket repo, full source, license of our choice; SDF gets a non-exclusive license to show the submission.
- **Prohibited [V S4]:** copied work, malware, exposed secrets or private keys, harm to users, plagiarism, misrepresentation, several accounts, fake or borrowed on-chain evidence, hidden or misleading content.
- **AI tools:** no rule found [V S4]. We still state in the README what is simulated [I].

## 5. Submission package checklist

Tick only with evidence in the same commit.

| # | Item | Requirement [V S1, S4] | Evidence before ticking | Owner |
| --- | --- | --- | --- | --- |
| 1 | Public repo | Full source, README: what, who for, how to run, what is mocked | `git ls-remote <url>` works logged out; first commit dated 2026-12-18 | Dylan |
| 2 | Running on Stellar | Testnet (or mainnet) with contract IDs or a few tx hashes | Every ID in `deployments/testnet.json` opens on a testnet explorer; success and refusal tx hashes listed on SC-08 and in README | Bagas (deploy), Dylan (proof page) |
| 3 | Run instructions | Setup, env var names (no secrets), one command that starts the demo; a live link also works | Fresh clone on a clean machine runs it, log saved | Both |
| 4 | Real vs simulated table | Not a rule by name, but "mocked claims count as not done" | README and UI show the same table | Dylan |
| 5 | Demo video (optional) | 2 to 3 minute fallback recording | File plus link in README | Dylan |
| 6 | DoraHacks BUIDL | Registered and submitted before the deadline | Submission confirmation screenshot | Dylan (only he submits) |
| 7 | Payee decided | Didit, tax form, Stellar address ready within 14 days of notice | Name recorded in `docs/OPEN-DECISIONS.md` | Dylan |

## 6. What the organizer asked for, and what to avoid

- **Prompt we answer [V S3]:** "put tokenized assets to work: borrow against one, or a clean way to exit one". SDF also notes that very little tokenized RWA value is used in DeFi.
- **"Already built (a lot)" list, avoid as our core [V S3]:** shielded pools and mixers, x402 paywalls, agent registries and marketplaces, ZK KYC gates, proof-of-reserves demos, Battleship or poker clones.
- **Field [V sources 07]:** 169 entries (145 unique) by 2026-12-15, crowded with agent spend vaults, escrow, x402 and invoices; one entry touches tokenized-fund collateral. Detail in `docs/research/FINDINGS.md`.

## 7. Toolchain

| Tool | Event page listed [V S2, 2026-12-15] | Latest stable observed [V 2026-12-18] |
| --- | --- | --- |
| Stellar CLI | 30.0.1 | 30.1.0 (GitHub release 2026-12-15, crates.io) |
| Rust SDK (soroban-sdk) | 30.0.0 | 30.1.0 (crates.io, 2026-12-18) |
| JS SDK (@stellar/stellar-sdk) | 17.4.0 | 17.5.0 (npm, 2026-12-02) |
| Node.js | 22.12+ | 26.15.1 LTS (nodejs.org) |
| Network protocol | | Testnet and mainnet both on protocol 30 (RPC `getNetwork`, Horizon root) |

Exact pins and the reasoning live in `docs/technical/ARCHITECTURE.md` and `docs/OPEN-DECISIONS.md`.

## 8. Resources

| Resource | Link | Use |
| --- | --- | --- |
| Stellar docs and software versions | https://developers.stellar.org/docs/networks/software-versions | Toolchain truth |
| Stellar Raven MCP | https://raven.stellar.org/mcp | Ecosystem and docs search for agents |
| Stellar skills catalog | https://skills.stellar.org/ | Source of our project skills (see `docs/technical/INTEGRATIONS.md`) |
| Hackathon FAQ | https://github.com/briwylde08/stellar-hackathon-faq | Common questions |
| Telegram group | https://t.me/+xbR70co9lYU1YmQx | Organizer announcements (Dylan reads; agents never post) |
| Stellar Dev Discord | https://discord.gg/stellardev | Technical help (humans only) |

## 9. Eligibility traps, ranked

1. **In-window rule:** no earlier code as the product. New repo, new commits [V S4].
2. **Age:** both founders are over 18 (B-01, resolved 2026-12-19).
3. **Payout:** the payee is settled (B-02, Dylan, 2026-12-22). Didit, tax form and Stellar address are still due within 14 days of notice.
4. **Mocked claims:** every simulation labelled in README and UI, or it counts as not done [V S4].
5. **Repo and proof hygiene:** private repo, missing contract IDs or a run command that fails on a clean clone all cost Working product points [V S1].
6. **Accounts:** one DoraHacks account submits; several accounts disqualify [V S4].

## 10. Organizer questions (drafts; only Dylan sends them)

| # | Question | Status |
| --- | --- | --- |
| 1 | Who are the judges, and is judging done on the repo at the deadline commit? | draft |
| 2 | If an app runs on testnet with a clearly labelled simulated price feed and simulated fund token, does Working product count it as running? | draft |
| 3 | Do teams need to disclose AI coding tools in the README? The rules do not say. | draft |
| 4 | Is there a team size cap, and can the payee differ from the DoraHacks account owner? | draft |
| 5 | When are results announced and through which channel? | draft |

## 11. Source log

| Id | Source | Captured | Capture file (ideation workspace) |
| --- | --- | --- | --- |
| S1 | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail | 2026-12-15 | `sources/01-details.md` |
| S2 | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources | 2026-12-15 | `sources/02-resources.md` |
| S3 | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas | 2026-12-15 | `sources/03-ideas.md` |
| S4 | https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules (Official Rules, last updated 2026-12-09) | 2026-12-15 | `sources/04-rules.md` |
| S5 | Builds gallery | 2026-12-15 | private ("Submissions are set private by the hackathon organizer") |
| S6 | Raven `scout.getHackathon`, `searchHackathonBuilds` | 2026-12-15 | `sources/07-field-census-raw.md`, `sources/08-past-winners-raven.md` |
