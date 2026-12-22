# Oriel

**Self-custody finance protocol for tokenized fund shares: every asset stays yours.**

*Your shares stay home. You get dollars.*

Oriel turns a holder's account into a programmable, self-custodied vault on Stellar. The first module, **Borrow**, lends USDC against tokenized fund shares while the shares never leave the holder's own Oriel account: the account itself refuses every outgoing move of pledged shares. The lender gets exactly one power: past a loan-to-value limit, sell just enough shares to an approved buyer in one transaction and return the rest.

Built for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit) (deadline 2026-12-29 20:00 UTC).

## Status

Live on Stellar testnet: **https://oriel-protocol.vercel.app**. Test money only.

- Contracts are deployed on testnet. Ids are in [`deployments/testnet-v03.json`](deployments/testnet-v03.json) and [`deployments/testnet-tier2-receipts.json`](deployments/testnet-tier2-receipts.json).
- The web app covers moving shares in, Borrow, Earn, Pay, Protect and Proof.
- Open work is tracked in [`docs/BUILD-PLAN.md`](docs/BUILD-PLAN.md).

## Run it locally

Needs Node 22.12 or newer and pnpm. Copy the names in [`.env.example`](.env.example) into `apps/web/.env.local` for live demo routes, then:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

## What is simulated

The fund share token, its NAV values and stress mark-downs, the issuer and the liquidator are run by the team on testnet. The account lock, refusals, pool, interest, rescue and foreclosure are real testnet contracts. Nothing here is independently audited, nothing runs on mainnet, and nothing promises yield or returns.

## Deployment

Vercel builds from this repository. A merge into `main` deploys production; any other branch gets a preview. Server secrets exist only in the production environment.

## Read next

- Product: [`docs/prd.md`](docs/prd.md)
- Build plan and lanes: [`docs/BUILD-PLAN.md`](docs/BUILD-PLAN.md)
- Architecture: [`docs/technical/ARCHITECTURE.md`](docs/technical/ARCHITECTURE.md)
- Contract specification: [`docs/technical/SMART-CONTRACT.md`](docs/technical/SMART-CONTRACT.md)
- Agent rules: [`CLAUDE.md`](CLAUDE.md)

## Team

- Dylan: product, frontend, frontend-to-chain wiring
- Bagas: smart contracts, backend services
