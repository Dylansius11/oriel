# Oriel

**Self-custody finance protocol for tokenized fund shares: every asset stays yours.**

*Your shares stay home. You get dollars.*

Oriel turns a holder's account into a programmable, self-custodied vault on Stellar. The first module, **Borrow**, lends USDC against tokenized fund shares while the shares never leave the holder's own Oriel account: the account itself refuses every outgoing move of pledged shares. The lender gets exactly one power: past a loan-to-value limit, sell just enough shares to an approved buyer in one transaction and return the rest.

Built for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit) (deadline 2026-12-29 20:00 UTC).

## Status

Documentation foundation only. No application code, contracts or deployments exist yet. This README grows into the full submission README (what, who for, one-command run, contract IDs, transaction hashes, what is simulated) as the build lands.

## What will be simulated (and labelled as such)

The fund share token, its NAV values and stress mark-downs, the issuer and the liquidator are run by the team on testnet. The account lock, refusals, pool, interest, rescue and foreclosure are real testnet contracts. Nothing here is audited, nothing runs on mainnet, and nothing promises yield or returns.

## Read next

- Product: [`docs/prd.md`](docs/prd.md)
- Build plan and lanes: [`docs/BUILD-PLAN.md`](docs/BUILD-PLAN.md)
- Architecture: [`docs/technical/ARCHITECTURE.md`](docs/technical/ARCHITECTURE.md)
- Contract specification: [`docs/technical/SMART-CONTRACT.md`](docs/technical/SMART-CONTRACT.md)
- Agent rules: [`CLAUDE.md`](CLAUDE.md)

## Team

- Dylan: product, frontend, frontend-to-chain wiring
- Bagas: smart contracts, backend services
