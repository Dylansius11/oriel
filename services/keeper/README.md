# `@oriel/keeper`

Testnet foreclosure keeper and D-09 demo actor helpers (`LB-23`, `LB-24`).

## Modes

1. **Read-only inspection (default, no secrets):**
   ```bash
   pnpm --dir services/keeper build
   node services/keeper/dist/index.js --once
   ```
   Scans the authoritative sequential loan set (`1..N`) from `deployments/testnet.json`, reads fresh `health(loan_id)`, and emits structured JSON decisions (`NotForeclosable`, `Paused`, `AlreadyClosed`, or `eligible_dry_run`). Performs zero ledger writes.

2. **Authorized live testnet foreclosure (`--execute`):**
   Requires `ORIEL_NETWORK=testnet`, `ORIEL_DEMO_MODE=1`, `ORIEL_KEEPER_SECRET`, and `ORIEL_LIQUIDATOR_SECRET` loaded from gitignored `.env.local` (exported via `scripts/export-demo-env.ps1`).
   ```bash
   node services/keeper/dist/index.js --once --execute
   ```
   - `keeper` pays the network fee and submits `oriel_market.foreclose(loan_id, liquidator)`.
   - `liquidator` signs only its non-root USDC payment authorization entry (`authorizeEntry`).
   - In-flight coalescing prevents duplicate submissions; secrets and signed XDR are never logged.

## D-09 Server Helpers (`src/demo-actors.ts`)

Exports `authorizeHolder`, `markNav`, `forecloseLoan`, and `ALLOWED_NAV_PRESETS` for server-only `apps/web/app/api/demo/` handlers. Enforces `ORIEL_NETWORK=testnet`, `ORIEL_DEMO_MODE=1`, manifest passphrase match, and strict NAV presets before touching any key.
