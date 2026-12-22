# Demo Foreclose Runbook (Loan #3 — `v0.3` Testnet)

**Status:** Ready for live G3 / video demo (verified on Stellar Testnet Protocol 30, 2026-12-21).  
**Manifest:** `deployments/testnet-owner-call.json` (`v0.3-owner-call-28e86fa`).

---

## 1. Live Target State & Prerequisites (Verified 2026-12-21)

| Component | Value / Status | Proof |
| --- | --- | --- |
| `oriel-market` (`v0.3`) | `CBM7KFA44IUA7MW7IFTAQZAH5LT5UMKZYLZRCO2GKMP2P5MCWXD3WK4H` | `deployments/testnet-owner-call.json` |
| `nav-feed` (`v0.3`) | `CBKK3EJOCU4URNG7XVEZWAOX7YFW6OUPA6MAZFQJNJPH4LQZ2TY42EMC` | `deployments/testnet-owner-call.json` |
| `ORSH` Fund Share SAC | `CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR` | `AUTH_REQUIRED \| REVOCABLE \| CLAWBACK` |
| `USDC` Stablecoin SAC | `CCZYXQNIQTZURMTRLPOFVJFL77QBICCDAKPOAODRSFWQ5KQTGODU6FEL` | Simulated testnet USDC SAC |
| Target Loan | **Loan #3 (Bob)** — OrielAccount `CD25DYZIU55KS2UJJIGNK3YJLWB6OZ5XFQHDCMF2CCYMMTGFBOGMKJZY` | Open (`c3e9...17f1`) + `BorrowMore` +50k (`b5fb9294...abda`, ledger `6367010`) |
| Collateral / Debt | `600,000.0000000 ORSH` pledged / `501,311.90+ USDC` debt (`LTV 83.55%`, `liquidation_nav = 0.9283553`) | Exact 1:2 scaled twin of Alice's `1.2M / 1.0M` beat |
| Current NAV | `1.0000` (`10_000_000`) refreshed at ledger `6367009` (`d2bc93b6...5f65`, 72h freshness window) | Fresh |
| `liquidator` (`GCUT...ZVI5`) | `4,975,149.85 USDC` balance, `ORSH authorized = true`, `9,999.90 XLM` | Ready |
| `keeper` (`GDCT...TGEZ`) | `9,999.98 XLM` | Ready |
| `issuer` (`GAE6...IVFO`) | `9,999.30 XLM` (registered `nav-feed` publisher, 5% step cap) | Ready |
| Demo Env (`apps/web/.env.local`) | Generated via `scripts/export-demo-env.ps1` (gitignored; contains `ORIEL_NETWORK=testnet`, `ORIEL_DEMO_MODE=1`, `ORIEL_DEMO_OPERATOR_TOKEN`, `ORIEL_ISSUER_SECRET`, `ORIEL_LIQUIDATOR_SECRET`, `ORIEL_KEEPER_SECRET`, `NEXT_PUBLIC_ORIEL_DATA_MODE=testnet`) | Never commit or paste secrets into chat |

> **Why Loan #3 was topped up (`+50,000 USDC`):** With `450k` draw (`451.1k` debt) on `600k` shares, `NAV 0.9000` only produced `83.54%` LTV (`< 90%`, which would return `NotForeclosable #305`). Raising debt to `501.31k` (`b5fb9294...abda`) sets `liquidation_nav = 0.9283553`, so `0.9550 → 0.9000` cleanly triggers `AtRisk (87.49%) → Foreclosable (92.84%)`.

---

## 2. Step-by-Step Live Sequence (Demo Console / API Routes)

Ensure `apps/web/.env.local` is present and the web server is running (`pnpm --filter web dev` on `http://localhost:3000`). Let `$TOKEN` be `ORIEL_DEMO_OPERATOR_TOKEN` from `apps/web/.env.local`.

### Step 0 — Verify Demo Status Gate & Loan #3 Health
```powershell
Invoke-RestMethod -Uri "http://localhost:3000/api/demo/status"
```
Confirm `enabled: true` and verify `oriel-market::health(3)` shows `state: Open`, `ltv_bps: ~8355`.

### Step 1 — Beat B06: Mark NAV to `0.9550` (`override: false`, 4.5% drop ≤ 5% step guard)
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/demo/nav" `
  -Headers @{ "x-oriel-operator" = $TOKEN; "content-type" = "application/json" } `
  -Body '{"nav":"0.9550","override":false}'
```
- **Expected:** `SUCCESS`. Loan #3 LTV moves from `83.55%` → **`~87.49%` (`AtRisk`)**.

### Step 2 — Beat B07: Attempt `0.9000` WITHOUT Override (`override: false`, 5.76% drop > 5% guard)
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/demo/nav" `
  -Headers @{ "x-oriel-operator" = $TOKEN; "content-type" = "application/json" } `
  -Body '{"nav":"0.9000","override":false}'
```
- **Expected:** Refused cleanly with **`StepTooLarge (#401)`**. NAV remains `0.9550`.

### Step 3 — Beat B08: Mark NAV to `0.9000` WITH Explicit Override (`override: true`)
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/demo/nav" `
  -Headers @{ "x-oriel-operator" = $TOKEN; "content-type" = "application/json" } `
  -Body '{"nav":"0.9000","override":true}'
```
- **Expected:** `SUCCESS`. Loan #3 LTV moves to **`~92.84%` (`Foreclosable` ≥ 90%)**.

### Step 4 — Beat B09: Keeper Foreclose on Loan #3
> **One-shot action:** Foreclosing closes Loan #3 permanently. Confirm before running during rehearsal vs final recording.
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/demo/foreclose" `
  -Headers @{ "x-oriel-operator" = $TOKEN; "content-type" = "application/json" } `
  -Body '{"loanId":"3"}'
```
- **Expected (`ForeclosureReceipt`):**
  - `price_to_liquidator`: `0.9000 × (1 - 0.03) = 0.8730000`
  - `payoff`: `debt × 1.01 ≈ 506,325 USDC`
  - `shares_sold`: `ceil(payoff / 0.8730) ≈ 579,983 ORSH`
  - `shares_unsold`: `~20,017 ORSH` **stays inside Bob's OrielAccount (`CD25...KJZY`)** with lien cleared (`bad_debt = 0`).

### Step 5 — Reset NAV Back to `1.0000` Immediately After Demo
> **CRITICAL:** Leaving NAV at `0.9000` leaves Alice's Loan #2 (`1.2M / 1.0M`) in `Foreclosable` state! Always restore NAV to `1.0000` right after foreclosing Loan #3:
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/demo/nav" `
  -Headers @{ "x-oriel-operator" = $TOKEN; "content-type" = "application/json" } `
  -Body '{"nav":"1.0000","override":true}'
```

---

## 3. Direct Stellar CLI Equivalents (If Running Outside Next.js)

```powershell
$NAV = "CBKK3EJOCU4URNG7XVEZWAOX7YFW6OUPA6MAZFQJNJPH4LQZ2TY42EMC"
$MKT = "CBM7KFA44IUA7MW7IFTAQZAH5LT5UMKZYLZRCO2GKMP2P5MCWXD3WK4H"
$ORSH = "CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR"
$ISSUER = "GAE6ARJYOGCRI3W4I6T6I6ZKXEP5NDBOFFLRDDMTHD4VAB4BEFJJIVFO"
$LIQ = "GCUTWVWX4QOHXKMVA36CQLEZOOW55YECGT32TF5B5JWCMQG6PYMFZVI5"

# 1. Mark 0.9550 (normal step)
stellar contract invoke --id $NAV --source issuer --network testnet -- set_nav --publisher $ISSUER --asset $ORSH --price 9550000 --override_step false

# 2. Mark 0.9000 (override_step = true; fails with #401 if false)
stellar contract invoke --id $NAV --source issuer --network testnet -- set_nav --publisher $ISSUER --asset $ORSH --price 9000000 --override_step true

# 3. Check health (expect Foreclosable, ltv_bps >= 9000)
stellar contract invoke --id $MKT --source keeper --network testnet -- health --loan_id 3

# 4. Execute foreclosure (liquidator signs USDC payment)
stellar contract invoke --id $MKT --source liquidator --network testnet -- foreclose --loan_id 3 --liquidator $LIQ

# 5. Restore NAV to 1.0000 so Loan #2 & Dylan's account stay healthy
stellar contract invoke --id $NAV --source issuer --network testnet -- set_nav --publisher $ISSUER --asset $ORSH --price 10000000 --override_step true
```
