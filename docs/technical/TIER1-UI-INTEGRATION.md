# Tier 1 Live UI Integration Guide (`v0.3` Testnet)

**Target Audience:** Lane D (`packages/sdk` + `apps/web` Tier 1 screens: `LD-40` Autopilot, `LD-41` Passkey/Relayer, `LD-43` Guardian & Free Surplus).  
**Contract Version:** `v0.3` (`deployments/testnet-owner-call.json`, account WASM `254d7a72...99f7`).  
**Live Protocol 30 Receipts:** `deployments/testnet-tier1-receipts.json` (and `deployments/testnet-tier2-receipts.json` for `zenex-strategy`).

All owner configuration actions go through **`OrielAccount::owner_call(call: OwnerCall)`** using ordinary `signTransaction` (supported uniformly by Varial/Freighter, xBull, Albedo, and Lobstr).

> **Control-Plane Rule:** `SetAutopilotPolicy`, `SetStrategyCap`, `SetPasskey`, `ClearPasskey`, `SetGuardian`, and `ClearGuardian` MUST be called when **no active lien** exists on the account (otherwise refused with **`AccountLocked #101`**).

---

## 1. Autopilot Protect & Earn (`F11` / `F12` / `F18`)

### 1.1 Contract IDs (`v0.3` Live)
- `oriel-market`: `CBM7KFA44IUA7MW7IFTAQZAH5LT5UMKZYLZRCO2GKMP2P5MCWXD3WK4H`
- `safe-strategy` (`risk_label = "Safe"`, `500 bps` simulated): `CC5L7G3TVG6YATNHPEKDFHH4KD2HW3WEKA3BFEHUJZRFLTGJ5R5576T3`
- `zenex-strategy` (`risk_label = "Hedge"`, `850 bps` simulated, Tier 2 `LB-41`): `CCESJWHI5UVQVMHMIEPUVMH3UFMXNYYP6X6Q3ID2KWAMNSQY6LODWU4O`

### 1.2 Arming Autopilot Protect (`OwnerCall::SetAutopilotPolicy`)
- **Entrypoint:** `OrielAccount.owner_call(OwnerCall::SetAutopilotPolicy(RescuePolicy))`
- **`RescuePolicy` struct fields** (exact fields from `contracts/oriel-account/src/types.rs`; keys sorted alphabetically in `ScMap`):
  ```ts
  type RescuePolicy = {
    buffer: bigint;       // Protected USDC floor in 7-decimal units (e.g. 20_000_0000000n = 20,000 USDC)
    daily_cap: bigint;    // Daily rescue cap (7 decimals, must be >= per_call)
    day_index: bigint;    // UTC day bucket (u64, Math.floor(timestamp / 86_400); pass 0n on initial arm)
    day_spent: bigint;    // Amount spent in day_index (i128; pass 0n on initial arm)
    enabled: boolean;     // true to arm, false to disarm
    helper: string;       // Stellar G-address of keeper/helper (e.g. manifest.roles.keeper)
    per_call: bigint;     // Single-rescue cap (7 decimals)
    warning_bps: number;  // Warning LTV bps (u32, e.g. 8700 = 87.00%)
  };
  ```
- **Read view:** `OrielAccount.autopilot_status() -> Option<RescuePolicy>`
- **Triggering a Rescue (Helper / Keeper Bot):**
  - Entrypoint: **`OrielMarket.repay(loan_id: u64, payer: Address /* OrielAccount */, amount: i128, mode: RepayMode::Rescue) -> Repayment`**
  - Signed by the configured `helper` key via CAP-71 delegated auth (`AccountAuth::Helper` on the OrielAccount auth entry — implemented and tested in `services/keeper/src/chain.ts`).
  - Refuses with **`RescueNotAllowed (#317 / #109)`** if `LTV < warning_bps` (87%) or NAV is stale, and **`HelperScopeViolation (#110)`** on any mismatched helper target/key/mode.
  - Outgoing owner stablecoin transfers that dip below `buffer` refuse with **`ProtectedBalance (#115)`**.
- **Live Proof (`deployments/testnet-tier1-receipts.json`):**
  - `SetAutopilotPolicy`: `bdc9ec09...e5ff` (ledger `6349565`)
  - `ProtectedBalance #115` refusal verified on live Loan #4.

### 1.3 Autopilot Earn (`SetStrategyCap`, `StrategyDeposit`, `StrategyWithdraw`, `rank_best_earn`)
- **Set Cap (before loan):** `OrielAccount.owner_call(OwnerCall::SetStrategyCap(strategy: Address, cap: i128, total_cap: i128))`
- **Deposit:** `OrielAccount.owner_call(OwnerCall::StrategyDeposit(strategy: Address, amount: i128))`
- **Withdraw:** `OrielAccount.owner_call(OwnerCall::StrategyWithdraw(strategy: Address, amount: i128))`
  - **Resource Note:** Because strategy yield accrues per ledger timestamp between simulate and submit, pad `SorobanDataBuilder` `writeBytes + 1024` and `resourceFee + 100_000` when submitting `StrategyWithdraw`.
- **Views:**
  - `SafeStrategy.value(account)` / `ZenexStrategy.value(account) -> i128`
  - `SafeStrategy.yield_hint()` / `ZenexStrategy.yield_hint() -> { annual_bps: u32, as_of: u64, simulated: bool }`
  - `ZenexStrategy.rank_best_earn(candidates: Vec<Address>) -> Vec<{ strategy, risk_label, annual_bps, simulated }>` (filters only market-allowlisted strategies, sorted descending by `annual_bps`).
- **Live Proofs:**
  - Safe Strategy (`testnet-tier1-receipts.json`): `SetStrategyCap` (`468c...a5e1`), `StrategyDeposit` (`92b0...6827`), partial & full withdraw (`ab79...2834`, `ace2...2aaa`).
  - Zenex Strategy (`testnet-tier2-receipts.json`): `rank_best_earn` (`850 bps Hedge > 500 bps Safe`), deposit (`8ea9...9702`), withdraw (`f453...835c`).

---

## 2. Passkey Login & Fee-Bump Relayer (`F13` / `S7`)

### 2.1 Registering a WebAuthn P-256 Passkey (`OwnerCall::SetPasskey`)
- **Entrypoint:** `OrielAccount.owner_call(OwnerCall::SetPasskey(PasskeyConfig))` (clear with `OwnerCall::ClearPasskey`).
- **`PasskeyConfig` struct:**
  ```ts
  type PasskeyConfig = {
    public_key: Uint8Array; // Exact 65 bytes uncompressed SEC1 secp256r1: 0x04 || X(32) || Y(32)
    rp_id_hash: Uint8Array; // Exact 32 bytes SHA-256(rpId), e.g. SHA-256("oriel.finance")
  };
  ```
- **WebAuthn Signature Verification (Protocol 30 `secp256r1_verify`):**
  - When signing an account auth entry via WebAuthn, pass `PasskeyAssertion` as the Soroban credential signature:
    ```ts
    type PasskeyAssertion = {
      authenticator_data: Uint8Array; // >= 37 bytes; bytes [0..32] MUST match rp_id_hash, UP flag (0x01) set
      client_data_json: Uint8Array;   // UTF-8 JSON containing `"challenge":"<base64url(signature_payload)>"`
      signature: Uint8Array;          // Exact 64 bytes compact low-S (r || s) P-256 signature over SHA-256(authData || SHA-256(clientDataJSON))
    };
    ```
  - **Important WebAuthn Detail:** `navigator.credentials.get` returns DER-encoded ECDSA signatures; convert DER `(r, s)` to 64-byte big-endian low-S (`if s > N/2 then s = N - s`) before packing into `PasskeyAssertion.signature`.

### 2.2 Sponsored Fee-Bump Relayer (`@oriel/relayer`)
- **Module:** `services/relayer/src/relayer.ts` (defaults to `deployments/testnet-owner-call.json`).
- **Core Server Function:**
  ```ts
  import { loadRelayerConfig, sponsorAndSubmit } from "@oriel/relayer";

  const cfg = loadRelayerConfig(process.env); // requires ORIEL_NETWORK=testnet & ORIEL_SPONSOR_SECRET
  const result = await sponsorAndSubmit(
    innerXdrBase64,      // Owner/Passkey-signed inner Stellar Transaction XDR (base64)
    cfg,
    [userOrielAccountId] // Extra allowlisted contract ID (the user's verified OrielAccount C-address)
  );
  // Returns: { outerHash, innerHash, sponsorPublicKey, status: "SUCCESS" | "FAILED", ledger }
  ```
- **Recommended Next.js API Route Contract (`POST /api/relayer/sponsor`):**
  - Request JSON: `{ "innerXdr": "<base64-tx-xdr>", "accountId": "<C... oriel account>" }`
  - Server-side check BEFORE calling `sponsorAndSubmit`: verify `factory.is_oriel_account(accountId) === true` so only genuine Oriel accounts enter `extraAllowedContracts`.
  - Response JSON: `{ "outerHash": "...", "innerHash": "...", "sponsorPublicKey": "GDY6...KVKU", "status": "SUCCESS", "ledger": 6349560 }`
  - Built-in relayer guards (unit-tested in `services/relayer/src/relayer.test.ts`): testnet-only, rejects nested fee-bumps, requires single `invokeHostFunction` op, enforces target allowlist, caps fee at `ORIEL_SPONSOR_MAX_FEE_STROOPS` (default `2_000_000`), and enforces per-source rate limit (`ORIEL_SPONSOR_RATE_LIMIT`, default `10/min`).
- **Live Proof (`deployments/testnet-tier1-receipts.json`):**
  - `SetPasskey`: `eabb8626...0367` (ledger `6349559`)
  - Sponsored P-256 WebAuthn `send_stable` via `@oriel/relayer`: outer `2d0df6e7...838a`, inner `b3a017e8...859f`, ledger `6349560`, `SUCCESS`.

---

## 3. Post-Quantum Guardian Veto (`F16`) & Free Surplus (`F14`)

### 3.1 Guardian Setup (`OwnerCall::SetGuardian` / `ClearGuardian`)
- **Entrypoint:** `OrielAccount.owner_call(OwnerCall::SetGuardian(GuardianConfig))`
- **`GuardianConfig` struct:**
  ```ts
  type GuardianConfig = {
    delay_secs: bigint;     // Mandatory queue delay in seconds (e.g. 600n = 10 min on testnet)
    public_key: Uint8Array; // Exact 1,312 bytes FIPS 204 ML-DSA-44 public key
    threshold: bigint;      // Outgoing USDC amount above which transfers must queue (7 decimals)
  };
  ```
- **Key & Signature Sizes (FIPS 204 ML-DSA-44, `@noble/post-quantum/ml-dsa`):**
  - Public key: **`1,312` bytes** (`BytesN<1312>`)
  - Signature: **`2,420` bytes** (`BytesN<2420>`)
  - Context bytes: empty (`Bytes::new(env)`)

### 3.2 Queuing, Cancelling (ML-DSA-44 Veto), and Executing
- **Queue Transfer:** `OrielAccount.owner_call(OwnerCall::QueuePayment(recipient: Address, amount: i128)) -> u64` (returns `queue_id`).
  - Note: while a guardian is configured, direct `SendStable` is refused with `ProtectedBalance (#115)`; outflows use `QueuePayment`.
- **Early Execute Refusal:** calling `OrielAccount.execute_payment(id: u64)` before `execute_after` refuses with **`QueueNotReady (#114)`**.
- **Guardian Veto (Permissionless submission with ML-DSA-44 signature):**
  - Entrypoint: `OrielAccount.cancel_payment(id: u64, signature: BytesN<2420>)`
  - Canonical message signed by ML-DSA-44 (`build_cancel_message` XDR `ScVal::Vec`):
    ```
    (Symbol("ORIEL_CANCEL_V0"), network_id: BytesN<32>, account: Address, id: u64, recipient: Address, amount: i128, execute_after: u64).to_xdr()
    ```
  - Refuses with **`GuardianRefused (#113)`** if no guardian, not pending, or past `execute_after`; panics in host `ml_dsa_44_verify` if signature is invalid.
- **Execute After Delay:** `OrielAccount.execute_payment(id: u64) -> i128` (permissionless once `ledger.timestamp >= execute_after`).
- **Live Proof (`deployments/testnet-tier1-receipts.json`):**
  - `SetGuardian`: `5a2696df...b048` (ledger `6349561`)
  - `QueuePayment`: `3dfc10c4...cb47` (ledger `6349562`, `queueId = 1`)
  - Early execute refused: `Error(Contract, #114)`
  - Live ML-DSA-44 `cancel_payment`: `b89cf3bc...d67a` (ledger `6349563`, status `Cancelled`).

### 3.3 Free Surplus Withdrawal (`F14` — `OwnerCall::WithdrawFree`)
- **Entrypoint:** `OrielAccount.owner_call(OwnerCall::WithdrawFree(asset: Address, amount: i128)) -> i128`
- **Rule:** Allows moving shares strictly above `pledged` (`balance - amount >= pledged`) to `owner` even while a loan lien is active; moving 1 stroop more refuses with **`LienExceedsBalance (#104)`** (or **`CollateralFrozen (#117)`** if holder/account revoked).
- **Live Proof (`deployments/testnet-tier1-receipts.json`):** `77ec2e9e...d093` (ledger `6349567`, moved exact `300,000 ORSH` free surplus to Carol while `1,200,000 ORSH` lien stayed locked).
