# `@oriel/relayer`

Tier 1 Soroban fee-bump sponsor relayer (`LB-32`, S7).

## Security Boundaries
- Testnet-only (`ORIEL_NETWORK=testnet`, `Networks.TESTNET`).
- Accepts only single-operation `invokeHostFunction` (`invokeContract`) inner envelopes targeting allowlisted Oriel testnet contracts (`oriel-factory`, `oriel-market`, canonical `ORSH`/`USDC` SAC, or verified Oriel accounts).
- Enforces outer fee cap (`ORIEL_SPONSOR_MAX_FEE_STROOPS`) and per-source sliding-window rate limit (`ORIEL_SPONSOR_RATE_LIMIT`).
- Signs **only** the outer `FeeBumpTransaction` with `ORIEL_SPONSOR_SECRET`; never modifies inner calldata or signs on behalf of the owner.

## Commands
```bash
pnpm --dir services/relayer install
pnpm --dir services/relayer build
pnpm --dir services/relayer test
```
