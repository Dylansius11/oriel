# Oriel testnet setup and integrations

## 1. TL;DR

- **Observed on 2026-12-18 [V]:** the project skills were installed and their lock-based restore was exercised; SDF RPC and Horizon answered read-only testnet probes (protocol 30); published versions and compatibility metadata were checked in npm, crates.io and release sources. The evidence is in [Stack evidence](../research/STACK-EVIDENCE.md) and [Skills](#5-project-skills). Circle issuer/faucet and the explorer URL pattern were checked as sources, not exercised as Oriel transactions.
- **Documented only:** local toolchain install, account creation and funding, fund-share and lookalike SACs, USDC pool funding, app and wallet wiring, deploy/seed/bindings, operator routes, keeper, sponsorship, passkeys, Smart Account Kit, Zenex, MCP client setup, CI and the event submission. This handbook is not proof that any of them works on Oriel.
- **Fresh clone order:** Dylan grants repo access; Bagas sets up Rust, the CLI and testnet identities; Dylan sets up Node, pnpm and the browser. Either teammate can do the read-only checks. Bagas reports S1 to S3, pairs with Dylan on S4, confirms the open choices and then produces the G2 deployment and bindings. Dylan switches the app from explicitly labelled fixtures to testnet, rehearses with Bagas, and submits. See [owner actions](#7-manual-actions-and-blockers).
- **Founder actions:** Dylan creates the GitHub remote and invites Bagas; confirms eligibility and the payee process; decides on the name check; owns the final public repo and DoraHacks submission. A human owns their wallet, GitHub, OAuth, and DoraHacks accounts. Do not ask an agent to create them or to spend on their behalf.

**Labels:** [V] verified with a dated source or observation; [I] recommendation or expected behavior; [U] unknown or not yet demonstrated. Unless expressly recorded as observed, all commands and results below are **planned, not run**. Paths are relative to the clone root unless a recipe says otherwise. Commands use a POSIX shell (Git Bash on Windows is fine); lowercase shell inputs such as `$contract_id` are public per-run inputs from the stated source, not `.env` settings. Stop if any input is missing. On a docs-only revision, missing workspaces, scripts and artifacts are build gates, not a reason to fabricate them.

**Authorization boundary:** read-only RPC/Horizon calls, `--help`, public source checks and simulation-only calls do not submit transactions. Before an agent installs software, generates a test key, funds an address (even via a free faucet), signs, submits, deploys, seeds, restores/extends ledger state, or starts an automatic signer, the owner must explicitly authorize the operation and exact scope. For ledger writes, confirm testnet, actor address, contract/asset, intended effect and maximum fee. Human wallet and OAuth prompts always stay with the logged-in person. No mainnet, accounts with value, real funds, paid services, publishing, pushes or submission by agents. Never log secrets, recovery phrases, provider tokens or signed XDR. In public evidence record date, network, source revision, real public IDs, exact commands with secrets redacted, terminal status and observed ledger/hash or explicit simulation-only status.

## 2. Integration inventory

Owners are recipe leads; where two names appear, the first owns the setup and the second owns the named handoff. Public service versions are observations, not version locks for SDF services. Contract/service choices remain recommendations until Bagas confirms them; [D-04](../OPEN-DECISIONS.md#d-04-frontend-stack-locked) is Dylan's frontend lock.

| Integration | Purpose | Owner | Manual or automatic | Access or cost gate | Status and source |
| --- | --- | --- | --- | --- | --- |
| Rust toolchain + `wasm32v1-none` | Compile and locally test Soroban contracts | Bagas | Manual install; automatic build | Local toolchain and platform linker | [V] target: [Stellar setup][stellar-setup], 2026-12-18; version [Stack evidence](../research/STACK-EVIDENCE.md#rust--contracts-cratesio-api-github-releases-api); install planned |
| Stellar CLI 30.1.0 | Identities, build, deploy, inspect and generate bindings | Bagas | Manual install | Local binary/compiler; testnet fees only for writes | [V] [tagged release][cli-release], 2026-12-18; install planned |
| Stellar testnet RPC, Horizon and Friendbot | Soroban reads, classic account/trustline reads, free testnet XLM | Bagas | Automatic reads; manual approval for funding | Public endpoints, provider quotas | [V] [RPC/Horizon observations and Friendbot discovery](../research/STACK-EVIDENCE.md#network), 2026-12-18; funding planned |
| Testnet identities (CLI keys) | Separate deployment, issuer, holder, LP, liquidator and keeper roles | Bagas | Manual custody/funding | Test accounts and test XLM only | Planned, [LB-01](../BUILD-PLAN.md#b1-setup-and-spikes-first-2026-12-18-to-2026-12-19) |
| Simulated fund-share classic asset + SAC | Regulated-share behaviour on a real testnet token | Bagas | Manual role approval; scripted writes | Funded issuer and holders, reserves, issuer auth | Planned, [S1](SMART-CONTRACT.md#9-spike-plan-and-evidence-bagas) and LB-20 |
| Lookalike token | Prove same ticker, wrong issuer/SAC is refused | Bagas | Manual approval; scripted negative case | Separate testnet issuer and test fees | Planned, LB-20 and [asset identity](ARCHITECTURE.md#10-security-model--owners-bagas-authority-and-settlement-dylan-wallet-and-app-trust) |
| Circle testnet USDC | Canonical test settlement asset if S6 passes | Bagas | Manual faucet; scripted readback and pool deposit | Public faucet; test XLM, trustline, faucet limits | [V] issuer/faucet [Circle quickstart][circle-usdc], 2026-12-18; [S6](SMART-CONTRACT.md#9-spike-plan-and-evidence-bagas) planned |
| Node.js 26.15.1 LTS + pnpm 12.30.1 | Run frontend and TypeScript workspaces | Dylan | Manual install; automatic lockfile restore | Public runtime and package registry | [V] [Stack evidence](../research/STACK-EVIDENCE.md#node--frontend-npm-registry-npm-view-pkg-version-engines), 2026-12-18; install planned |
| Next.js app | Dev server and judge-facing UI | Dylan | Manual first launch; automatic builds | Workspace must exist; live views need G2 artifacts | [V] lock [D-04](../OPEN-DECISIONS.md#d-04-frontend-stack-locked); LD-10/LD-30 planned |
| Stellar Wallets Kit 2.8.0 + Freighter | Connect browser wallet, verify CAP-71 signing on testnet | Dylan, Bagas for S4 | Manual extension, connect and sign; SDK handles requests | User-owned extension wallet; test funds for writes | [V] package metadata [Stack evidence](../research/STACK-EVIDENCE.md), 2026-12-18; S4 planned |
| TypeScript bindings | Match SDK clients to deployed specs | Bagas | Generated by deploy workflow | Public specs and reviewed manifest; no signing | Planned, [CLI bindings][bindings] and LB-21 |
| `deployments/testnet.json` | Authoritative deployment identities for readers | Bagas, Dylan for SDK/proof | Script output; manually approve deploy | Confirmed G2 chain receipts | Planned, [Architecture state and artifacts](ARCHITECTURE.md#8-state-and-artifacts--owners-bagas-on-chain-state-and-writers-dylan-sdk-readers-and-presentation) |
| StellarExpert testnet explorer | Link receipts to the correct network | Dylan | Automatic link construction; human review | Public; indexing may lag | [V] [Architecture section 6](ARCHITECTURE.md#6-frontend-architecture--owner-dylan) verified URL pattern, 2026-12-18 |
| Demo actor keys and server routes | Scoped issuer/NAV, liquidator and keeper writes | Dylan, Bagas for keys/seed | Human provisions and approves; server signs scoped actions | D-09, operator access, testnet-only secrets | [I] [D-09](../OPEN-DECISIONS.md#d-09-demo-actors-to-finalize-with-bagas); LB-23 planned |
| Keeper service | Watch candidates and initiate eligible foreclosure | Bagas | Manual start/scope; automatic polling and bounded writes when armed | D-06/D-07 and funded, authorized actors | Planned, LB-24 and [keeper design](ARCHITECTURE.md#keeper--bagas) |
| Fee relayer / sponsorship (Tier 1) | Sponsor fees without signing the owner's action | Bagas | Manual enable/limit; automatic outer signing within scope | S7 and separate funded sponsor | Planned, LB-32 and [S7](SMART-CONTRACT.md#9-spike-plan-and-evidence-bagas) |
| Passkeys (Tier 1) | Verify a WebAuthn signer without replacing the lien guard | Bagas, Dylan for browser | Manual ceremony; SDK prepares challenges | Secure context, supported authenticator, S4 | Planned, LB-32/LD-41 and [S4](SMART-CONTRACT.md#9-spike-plan-and-evidence-bagas) |
| Smart Account Kit 0.11.1 | Candidate client only if Bagas selects D-05 option A | Bagas | Manual approval; workspace install | Exact OZ/account ABI must pass S2/S4; unaudited | [V] npm/README [Stack evidence](../research/STACK-EVIDENCE.md), 2026-12-18; adoption not approved |
| Zenex testnet (Tier 2) | Evaluate contract-account perps | Bagas | Manual verify/authorize; isolated spike | S9, verified venue deployment, test collateral and fees | [V] public vendor documentation; [U] Oriel compatibility, [S9](SMART-CONTRACT.md#9-spike-plan-and-evidence-bagas) |
| Stellar Raven MCP | Optional documentation and ecosystem data for agents | Dylan | Manual setup and OAuth; read-only queries | Personal OAuth, compatible client; no project token | [V] [Raven README][raven], 2026-12-18; not configured |
| Stellar Docs MCP | Optional official documentation search for agents | Dylan | Manual client setup; read-only queries | Public, no sign-in | [V] [Building with AI][stellar-ai], 2026-12-18; not configured |
| GitHub repo and Actions | Shared source, PRs and keyless CI | Dylan, Bagas for Rust job | Manual remote/access; automatic CI | GitHub access, Actions allowance; public by submission | Planned, B-06, LD-02, LB-10 |
| DoraHacks submission | Submit one BUIDL with the public repo and testnet proof | Dylan only | Manual | Eligibility, rules, one submission account | Planned, B-01/B-02/B-03, SH-08, [event rules][dora-rules] |
| Project skills | Committed Stellar and review guidance for either lane | Dylan, Bagas uses contract lane | Automatic on clone; manual restore/update | Public pinned sources; owner approval before reinstall/update | [V] install and four-skill lock restore exercised 2026-12-18; [recipe](#5-project-skills) |

## 3. Setup and integration recipes

Source check dates are in [Sources](#8-sources) (2026-12-18 unless specified). Commands marked **approval** require the explicit approval described above. Keep command output only where it is safe to share. For [Build plan](../BUILD-PLAN.md) tasks, use their acceptance evidence as the destination; on-chain operations also go in the confirmed public manifest/receipt files described below. Do not put speculative IDs in either file.

### 3.1 Rust and contract WASM target | Bagas

1. **Human:** review the [official Stellar setup][stellar-setup] and [rustup][rustup]. On Windows, install the MSVC C++ build tools and Windows SDK if rustup requests them, then run the official rustup installer and open a new shell. On macOS/Linux use the platform's documented toolchain and linker dependencies; review downloaded installers before running them, not `curl | sh`.
2. **Agent, clone root, approval for installs:** `rustup toolchain install 1.100.1`, then `rustup target add wasm32v1-none --toolchain 1.100.1`. For the contract workspace use its committed toolchain pin once LB-10 lands. The lead observed Rust 1.100.1; SDK 30.1.0 declares Rust 1.91.0 minimum and CLI 30.1.0 declares 1.93.0. Only the selected toolchain plus matching target is the recommendation.
3. **Verify:** `rustc +1.100.1 --version`, `cargo +1.100.1 --version`, `rustup target list --installed --toolchain 1.100.1`. Expect toolchain 1.100.1 and a `wasm32v1-none` line. From `contracts/` after the workspace exists, `cargo test --workspace --locked` and `stellar contract build` should pass and emit WASM in the configured target directory under `wasm32v1-none/release/`. Don't substitute `wasm32-unknown-unknown`; stop on a missing target or linker or a divergent toolchain pin.
4. **Env:** none. **Evidence:** record OS, tool versions, target line and eventual test/build result in LB-01/LB-10; record actual WASM digest and source commit with deployment evidence.

### 3.2 Stellar CLI 30.1.0 | Bagas

1. **Human:** in [GitHub Releases][cli-release], select the 30.1.0 asset matching the OS and architecture, verify against publisher-provided integrity evidence where available, extract it and put `stellar` on `PATH`. Don't use a package manager's unpinned latest or a shell-piped installer. Check [CLI manual][cli] when flags differ.
2. **Agent, clone root, approval for alternative source install:** `cargo +1.100.1 install stellar-cli --version 30.1.0 --locked`. Prefer the release binary when native build prerequisites are unavailable. For verification run `stellar --version`, `stellar contract build --help` and `stellar contract bindings typescript --help`. Expect `30.1.0` and both subcommands; if the version is wrong, inspect `command -v stellar` for an earlier binary on `PATH` before continuing.
3. **Env:** none specific to this install. **Evidence:** LB-01 version string and installation source, not signing configuration.

### 3.3 Testnet RPC, Horizon and Friendbot | Bagas

1. **Human:** open [Stellar Lab][friendbot] with Testnet selected for funding after choosing the account in 3.4. Friendbot needs only a public G-address and supplies free testnet XLM. No need to create a provider account for SDF public endpoints. Never paste a seed into Lab.
2. **Agent, clone root:** define this read-only RPC helper in the current shell; compare its results with [the network and RPC docs][networks] and the manifest when one exists. Run the calls in order. A JSON-RPC error is a failed check even with HTTP 200.

   ```bash
   rpc() {
     local params="${2:-}"
     [ -n "$params" ] || params='{}'
     curl -fsS https://soroban-testnet.stellar.org \
       -H 'Content-Type: application/json' \
       --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":$params}"
   }
   rpc getHealth
   rpc getNetwork
   rpc getVersionInfo
   rpc getLatestLedger
   curl -fsS https://horizon-testnet.stellar.org/
   ```

   **Verify:** [V] lead observed testnet protocol 30, RPC 30.0.1/captive core 30.0.0, Horizon 30.0.0/core 30.1.0 and the public Friendbot URL on 2026-12-18 ([observations](../research/STACK-EVIDENCE.md#network)); [Architecture](ARCHITECTURE.md#13-sources--owners-dylan-product-and-frontend-evidence-bagas-contract-and-backend-evidence) independently records a read-only `getHealth`. Expect healthy/fresh ledgers, matching canonical testnet passphrase (the SDK `Networks.TESTNET`, not a separately configurable env var) and protocol 30. A newer RPC build is not itself a protocol mismatch. Stop live writes on wrong network or protocol, stale ledgers, or unresolved provider errors. Funding verification is in 3.4; do not GET Friendbot to test uptime, since a funding request changes ledger state.
3. **Limits:** honor HTTP 429/`Retry-After` and provider caps; do not loop faucets or hammer public endpoints. Transaction/event history is bounded (typically about seven days; use the response's reported oldest ledger). An old hash returning `NOT_FOUND` is not evidence that it never landed. Use saved receipts; restart an expired keeper cursor from the authoritative live loan set. Testnet resets can invalidate every ID/balance. TTL is separate from history: simulate for archival/restore needs, restore or extend appropriate persistent/instance entries only after approval, then recheck state, sequence and fees. Expired temporary entries cannot be restored. Refer to [getTransaction][rpc-tx] and [State Archival][archival].
4. **Env:** `ORIEL_NETWORK`, optional server `ORIEL_RPC_URL`/`ORIEL_HORIZON_URL` and optional token-free `NEXT_PUBLIC_ORIEL_RPC_URL`/`NEXT_PUBLIC_ORIEL_HORIZON_URL`. **Evidence:** LB-01/G2 redacted network preflight and any funding receipt; use the [dated reference](../research/STACK-EVIDENCE.md#network) rather than treating a transient ledger as a pin.

### 3.4 Testnet identities (CLI) | Bagas

1. **Human:** make dedicated testnet identities for `deployer`, `issuer`, `alice` (CLI spike holder), `lp`, `liquidator`, `keeper` and `lookalike-issuer`; sponsor/helper only when needed. The browser owner remains a separate wallet identity unless the human explicitly uses a dedicated fixture. Keep aliases in an ignored CLI scope and secrets outside Git; check machine and clone configuration before provisioning. Inspect public addresses only. Never reuse any real wallet or dump a CLI secret into a terminal transcript.
2. **Agent, clone root, [approval: key generation and funding separately]:** for each required testnet alias use the [CLI identity guide][stellar-deploy]: `stellar keys generate "$role_alias" --network testnet`; `stellar keys public-key "$role_alias"`; then `stellar keys fund "$role_alias" --network testnet`, or have the human fund that public address in Lab, not both. Store any server actor exports only by the approved D-09 custody path (3.13); do not put deployer, LP or browser-owner keys in app env.
3. **Verify, read-only:** `curl -fsS "https://horizon-testnet.stellar.org/accounts/$public_address"` should return the matching G-address and a spendable native balance after reserves. If 404 immediately after funding, first check the funding result and allow for Horizon lag; if throttled wait for the published limit, don't retry blindly. Check the balance after testnet resets and before signing.
4. **Env:** `ORIEL_NETWORK`; signing env only for approved actors in 3.13 to 3.15; no general private key variable. **Evidence:** LB-01 and seed log: public role/address map and funding hash or observed balance, never embedded secret-bearing CLI config.

### 3.5 Simulated fund-share and SAC (S1) | Bagas

1. **Human:** review [Stellar asset management][asset-cli] and [SAC][sac]. Choose a synthetic code and dedicated funded issuer. Approve issuer flags before any trustlines are created, since they affect the issuer's assets. Approve each role's signed write and fees. No real fund, NAV, issuer or share token is represented.
2. **Agent, clone root:** resolve `$fund_asset` as code plus the actual issuer G-address, not ticker alone. [Approval: sign/submit] `stellar tx new set-options --source issuer --network testnet --set-required --set-revocable --set-clawback-enabled`. Read `curl -fsS "https://horizon-testnet.stellar.org/accounts/$issuer_g"` and confirm the three flags before proceeding. [Approval: deploy/sign/submit] `stellar contract asset deploy --asset "$fund_asset" --source issuer --network testnet`; `stellar contract asset id --asset "$fund_asset" --network testnet` should match the confirmed C-address.
3. **Agent, clone root:** for funded G-holders, [approval: sign/submit] `stellar tx new change-trust --line "$fund_asset" --source "$holder_alias" --network testnet`. With the confirmed S1 factory and funded Alice G-address, derive the C-address using `stellar contract invoke --id "$factory_id" --source alice --network testnet --send=no -- address_of --owner "$alice_g"`. Do not create a classic trustline on a C-address. Then, with approval for each signed write, run the following in order. `$holder_address` is one intended holder at a time, including the derived C-address **before** the account instance is deployed; use the confirmed prediction as `$alice_oriel`. Amounts are approved integers in token base units.

   ```bash
   stellar contract invoke --id "$fund_id" --source issuer --network testnet -- set_authorized --id "$holder_address" --authorize true
   stellar contract invoke --id "$fund_id" --source issuer --network testnet -- mint --to "$alice_g" --amount "$share_amount"
   stellar contract invoke --id "$factory_id" --source alice --network testnet -- get_or_deploy --owner "$alice_g"
   stellar contract invoke --id "$fund_id" --source alice --network testnet -- transfer --from "$alice_g" --to "$alice_oriel" --amount "$share_amount"
   ```
4. **Verify:** `stellar contract invoke --id "$fund_id" --source alice --network testnet --send=no -- balance --id "$alice_oriel"` reports the expected seeded amount; compare C-address before/after deploy and include an unapproved holder negative control that cannot receive. If flags, address or verification differ, stop S1; if preauthorization is impossible, record the approved design fallback (labelled stand-in Soroban shares; no classic-flag fidelity claim) before continuing.
5. **Env:** `ORIEL_NETWORK`, `ORIEL_ISSUER_SECRET` only for the approved server issuer path. **Evidence:** LB-02/B-04 S1: issuer flags, deployment/holder authorization/transfer hashes, before/after account ID and balances; LB-20/G2: confirmed `assets.fundShare`, `simulated` true.

### 3.6 Lookalike token | Bagas

1. **Human:** review [asset identity and SAC][sac]; authorize the test with a separate issuer and the same code as the canonical simulated share. Use `lookalike-issuer`, not the canonical issuer, and never allowlist it as collateral. Approve its isolated testnet deployment/seed and any enforcement submission explicitly.
2. **Agent, clone root:** read `stellar contract asset id --asset "$lookalike_asset" --network testnet`; before [approval: deploy/sign/submit] `stellar contract asset deploy --asset "$lookalike_asset" --source lookalike-issuer --network testnet`, check the matching code and different issuer and SAC ID. Establish/authorize the test holder as required by that issuer's flags, and seed a small test balance with approval, using the same mechanics as 3.5. Use `stellar contract invoke --id "$market_id" --source alice --network testnet --send=no -- quote_loan --asset "$lookalike_id" --shares "$share_amount" --draw "$draw_amount"` with otherwise valid base-unit amounts and the verified [market ABI](SMART-CONTRACT.md#oriel-market).
3. **Verify:** the lookalike contract is independently readable and the `LoanQuote.refusal` decodes as `UnknownIssuer` without opening a loan or consuming balance. An explicitly simulated or read-only quote has no transaction hash. Stop if UI or market accepts on code alone; do not proceed to G3.
4. **Env:** `ORIEL_NETWORK`; no lookalike secret exposed to the app. **Evidence:** LB-20 `assets.lookalike` and G3 proof beat: both tuples, observed refusal stage/name and only a real landed hash if one exists.

### 3.7 Circle testnet USDC (S6) | Bagas

1. **Human:** [V, 2026-12-18] [Circle's Stellar quickstart][circle-usdc] identifies testnet `USDC` issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` and links the [public Circle Faucet][circle-faucet]. The faucet page says no account required and advertises 20 USDC every two hours per address and blockchain; confirm on the day and check that Stellar Testnet is offered. Fund a testnet LP with Friendbot XLM first for fees/reserves. In Circle Faucet select USDC and Stellar Testnet and submit the LP's public G-address only, after the approved trustline below. Don't sign up for a Circle product, bypass limits, or bridge/purchase funds for this spike.
2. **Agent, clone root:** set the per-run input `$usdc_asset` to `USDC:<issuer from Circle>` after comparison with the official source. [Approval: sign/submit] `stellar tx new change-trust --line "$usdc_asset" --source lp --network testnet`. After the human faucet request, verify `curl -fsS "https://horizon-testnet.stellar.org/accounts/$lp_g"` shows the exact code/issuer and available nonzero balance. Derive `stellar contract asset id --asset "$usdc_asset" --network testnet`; confirm executable and match the market's settlement token, not a sample ID or mainnet issuer. If a native SAC needs deployment, approve that write separately.
3. **Verify:** inspect `stellar contract invoke --id "$market_id" --source lp --network testnet -- deposit --help` for exact argument spelling against the deployed ABI. Simulate with `--send=no` using the funded LP address, approved amount and minimum shares; only after [approval: sign/submit] rerun with `--send=yes` to pay fees and transfer tokens. `stellar contract invoke --id "$market_id" --source lp --network testnet --send=no -- pool_state` should reflect the landed deposit and enough liquidity for a coherent S6 rehearsal. If faucet/issuer access or scale is inadequate, record the S6 decision: use a separate, explicitly labelled `simulated` stand-in SAC for the full run. Never present a 20 USDC faucet proof as sufficient for the full demo or call the stand-in Circle USDC.
4. **Env:** `ORIEL_NETWORK`; transport overrides only if needed. Asset identity comes from `assets.usdc`, not env. **Evidence:** dated Circle sources, public issuer/SAC, faucet and deposit evidence, balances/units and gate decision in S6/LB-20; confirmed tuple and simulation label in manifest/proof.

### 3.8 Node.js and pnpm | Dylan

1. **Human:** install Node 26.15.1 LTS from [Node downloads][node] (verify the release checksums per its instructions). The app engine floor is >=22.12 per D-04; judge machines on supported Node 22/24 may be used after the locked dependencies and test-tool engines are checked. Baseline development/CI reproduction uses the exact pin. Use [pnpm installation docs][pnpm] and don't replace the project lockfile with npm's.
2. **Agent, clone root:** `node --version` should report `v26.15.1` for the baseline; `npm view pnpm@12.30.1 version engines` checks pinned metadata. With approval, `npm install --global pnpm@12.30.1`; check `pnpm --version` reports `12.30.1`. Once the workspace manifests and lockfile are present, [approval: install] `pnpm install --frozen-lockfile`; expect no lockfile changes. Verify `command -v node` and `command -v pnpm` on PATH conflicts; don't disable frozen mode to get around a mismatch.
3. **Env:** none for toolchain setup. **Evidence:** LD-10 and SH-05 clean-machine log: runtime and package-manager versions, lockfile reuse and exit status. Published versions [V] in [Stack evidence](../research/STACK-EVIDENCE.md); installs above are planned, not run.

### 3.9 Next.js app | Dylan

1. **Human:** follow [Next.js App Router installation][next] using [D-04](../OPEN-DECISIONS.md#d-04-frontend-stack-locked), not the latest create-next-app defaults. Lock Next 16.5.3, React/DOM 19.3.1, TypeScript 7.1.2 and Biome 2.6.11; use Tailwind/PostCSS 4.3.5, Stellar SDK 17.5.0 through `packages/sdk`, TanStack Query 5.108.8, Zod 4.6.7, Vitest 5.1.2 and Playwright 1.66.1. Optional UI dependencies only when used. If a package is missing or a bump is needed, check `npm view <pkg> version` and record the problem/decision in D-04 instead of silently changing pins.
2. **Agent, clone root after LD-10:** install as in 3.8, then `pnpm build`, `pnpm test` and `pnpm typecheck`; run `pnpm --dir apps/web dev` and open the URL printed by Next to check the app. If the dev script is absent on this revision, stop at LD-10. For fixture setup choose fixture mode explicitly and confirm the banner, no wallet signing and no hashes. For live setup choose testnet mode only after G2, connect the SDK to the confirmed manifest and generated clients (3.11), then open `/proof` and `/account`. Do not make a missing manifest, provider failure or wallet failure look like live data via fixture fallback.
3. **Verify:** builds/tests/typecheck succeed; fixture and independent live sessions show the correct mode; live proof has confirmed IDs and reads; an RPC error shows a real error. `pnpm demo` is the root SH-05 acceptance command once the demo script exists: default to read-only for an unprivileged judge, no live mutations unless scoped and approved.
4. **Env:** `NEXT_PUBLIC_ORIEL_SDK_MODE`, optional token-free `NEXT_PUBLIC_ORIEL_RPC_URL`/`NEXT_PUBLIC_ORIEL_HORIZON_URL`; server env in 3.13 for privileged/demo actions only. **Evidence:** LD-10, LD-30/31, SH-05: build/test result and mode-labelled UI evidence, plus public receipts for live beats.

**LD-10 scaffold check [I]:** From the clone root, run `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, then `pnpm test` in that order. The keeper's tests run compiled JavaScript, so build before testing. Run `pnpm dev` and open `/` on the printed local URL; `/api/health` should return `{"ok":true}`. Stop Next with Ctrl+C. The shell needs no env values, and Playwright, wallets, fixture mode and live routes are not part of this check.

### 3.10 Stellar Wallets Kit and Freighter (S4) | Dylan

1. **Human:** review [Wallets Kit installation][wallet-kit] and [Freighter docs][freighter]. Install Freighter from its official download, use a dedicated browser profile and user-owned test wallet, switch Freighter's network selector to Testnet (enable test networks in extension settings if hidden), and return to the app. In the app choose Connect Wallet > Freighter; inspect origin, address, Testnet and scope before connecting or approving any signature. Fund via Lab only with approval for that test wallet. Denying a request is a valid outcome, not permission to retry automatically.
2. **Agent, clone root:** `pnpm --dir apps/web list @creit.tech/stellar-wallets-kit` should show locked `2.8.0`; `npm view @creit.tech/stellar-wallets-kit@2.8.0 version dependencies` is a read-only registry check. In the running app verify connected public key and network, then disconnect/reconnect and switch network to test invalidation of stale quotes and signing. Pair with Bagas on S4 to prepare a real CAP-71 delegated authorization entry, simulate it with correct nonce/expiry, and hand the request to the human. Only with approval submit the signed result; don't handle wallet seeds or sign for the user.
3. **Verify:** an actual owner-authorized call lands and its on-chain action matches the intent; record the auth-entry support, number of owner prompts, and wrong-network/wrong-delegate controls. Stop on a mismatch, unsupported auth-entry signing, or expired authorization; no one-signature claim until a real result. Keep an original hash if confirmation is uncertain, not a second request for the same action.
4. **Env:** `NEXT_PUBLIC_ORIEL_SDK_MODE`; manifest owns network/passphrase. **Evidence:** LB-05 and LD-12/13: extension/kit versions, roles' public addresses, observed prompt count, receipt and refusal stages; never wallet recovery material.

**LD-11/12 SDK checks [I]:** From the root, run `pnpm --filter @oriel/sdk typecheck`, `pnpm --filter @oriel/sdk build`, and `pnpm --filter @oriel/sdk test`. Set `ORIEL_LIVE_TEST=1` to include the opt-in testnet read. Headless wallet tests mock the extension and do not prove CAP-71 signing.

### 3.11 Confirmed manifest and TypeScript bindings | Bagas

**Manifest (`deployments/testnet.json`), LB-21/SH-04**

1. **Human:** review the [ARCHITECTURE artifact schema](ARCHITECTURE.md#8-state-and-artifacts--owners-bagas-on-chain-state-and-writers-dylan-sdk-readers-and-presentation) and [Stellar deploy guide][stellar-deploy]. Confirm G0 interface and S1 to S3 gate results, preflight assets and roles, and approve Bagas's exact testnet deploy plan. Dylan consumes the manifest; does not hand-edit it.
2. **Agent, clone root:** verify 3.3, build/test from `contracts/`, and obtain confirmed S1/S6 assets. [Approval: deploy/sign/submit] `bash scripts/deploy.sh` once LB-21 exists: upload account WASM, deploy factory and NAV, deploy market against pinned factory/feed/assets, bind the factory/market and set issuer/feed/liquidator policies, then read back the roles and asset identity before seeding. [Approval: funding/signing/submit] `bash scripts/seed.sh` once LB-22 lands. Verify native SAC IDs by code/issuer and WASM-backed contracts by executable and digest. Use authoritatively confirmed receipts, never examples or an assumed CLI alias.
3. **Verify:** `node -e 'const m=require("./deployments/testnet.json"); if(m.network!=="testnet" || m.protocol!==30 || !m.schemaVersion || !m.networkPassphrase || !m.contracts || !m.accountTemplate || !m.assets?.fundShare || !m.assets?.usdc || !m.assets?.lookalike) process.exit(1); console.log("manifest read")'` checks required sections. Compare `networkPassphrase` to `getNetwork`/SDK and verify `rpcUrl`/`horizonUrl` are token-free public endpoints. Check `contracts.oriel-factory`, `contracts.oriel-market`, `contracts.nav-feed` and any deployed optional strategy by `contractId`, `wasmHash`, `deployedLedger` and `deployerPublicKey`. `accountTemplate` contains the uploaded `wasmHash` and `factoryContractId`, not one account for all owners. Compare asset tuples (`contractId`, `code`, `issuer`, `simulated`, `kind`) to chain evidence; native SACs have no Oriel WASM hash. Confirm `gitCommit`, `deploymentLedger`, public `roles` and `bindingRevision` against the deploy output. Missing, stale or mixed artifacts, archives or reset require readback and an approved repair/redeploy; do not amend hashes manually or bypass the guard.
4. **Env:** `ORIEL_NETWORK` plus optional server transport overrides. Network passphrase, role addresses, asset identities and contract IDs are manifest/ledger data, not shadow env settings. **Evidence:** `deployments/testnet.json` is a public deploy-script output; public deployment/seed receipts and G2/SH-04 evidence tie back to source revision and ledger. Never include provider credentials in the manifest.

**TypeScript bindings (`packages/contracts-client/`), LB-21/LD-30**

1. **Human:** review [Stellar bindings docs][bindings] and the [pinned generator source][bindings-source]. CLI 30.1.0 marks the command deprecated [V, 2026-12-18]; keep this exact path for the handoff. A replacement generator requires an explicit ABI/build decision, not a silent update.
2. **Agent, clone root:** take `$market_id` from the confirmed manifest. Run `stellar contract bindings typescript --network testnet --contract-id "$market_id" --output-dir packages/contracts-client/oriel-market` for a new output directory. Repeat for the reviewed deployed contracts; derive the per-owner account client spec from the same uploaded account WASM (use `--wasm` and the built path verified against `accountTemplate.wasmHash`, not a global instance address). The generator needs no key. `--overwrite` deletes the output directory before regenerating; use only on confirmed generated-only package paths after Bagas approves replacement. Compare the regenerated spec/IDs with the manifest before packaging.
3. **Verify:** from root, `pnpm build` and `pnpm typecheck`; expect generated packages to resolve via the workspace and SDK calls to match the deployed ABI, without hand edits, private URLs or the wrong chain. Stop on missing spec, ID/hash mismatch, build incompatibility or unexpected non-generated files. Dylan changes SDK wiring, not generated output.
4. **Env:** `ORIEL_NETWORK` for surrounding workflow (the CLI invocation pins `--network testnet`); no signer env. **Evidence:** `packages/contracts-client/`, manifest spec digest or binding revision, LB-21 build and LD-30 SDK read result.

### 3.12 StellarExpert block explorer | Dylan

1. **Human:** open the testnet link from `/proof`; check network, hash and observed outcome. [V, 2026-12-18] [Architecture section 6](ARCHITECTURE.md#6-frontend-architecture--owner-dylan) records HTTP 200 for a fresh Horizon transaction's StellarExpert app-shell route. This validates the route pattern only.
2. **Agent, clone root:** take an observed 64-hex hash from the testnet receipt and run `curl -fsS -o /dev/null -w '%{http_code}\n' "https://stellar.expert/explorer/testnet/tx/$tx_hash"`; expect HTTP 200 for the route. For ledger truth, replay `rpc getTransaction "{\"hash\":\"$tx_hash\"}"` with the helper in 3.3. The returned terminal status and ledger must agree with the proof while still within retention. Do not link a simulation-only refusal, fabricate missing hashes, or label an indexing lag as failure.
3. **Env:** none for the explorer; testnet and hash from the verified artifacts. **Evidence:** LD-26 and `/proof` use `deployments/testnet-demo-receipts.json` and the manifest together; cross-check the fingerprint and report when only saved receipts survive retention.

### 3.13 Demo actor keys and routes (D-09) | Dylan, Bagas for keys/seed

1. **Human:** confirm [D-09](../OPEN-DECISIONS.md#d-09-demo-actors-to-finalize-with-bagas) and review the [Next.js route handler docs][next-routes]. Bagas provisions distinct testnet-only signer roles as in 3.4 and loads the issuer/NAV publisher, liquidator and keeper in trusted server processes. Keep registry admin/deployer, LP and owner wallet separate. Dylan configures scoped operator access in the approved hosting/runtime UI; judges can view proof without a credential. Use a trusted local or private operator session; no actor secrets or operator credentials in judge copies of `.env.local`.
2. **Agent, clone root:** confirm `.env.local` is ignored (`git check-ignore .env.local`); inject the local file via the chosen launcher, or use the trusted server's env manager. Next loads env files relative to its app directory by default; starting via `pnpm --dir apps/web dev` does not automatically read a root `.env.local`. For the approved setup, inject a root file once in the trusted launcher or configure gitignored `apps/web/.env.local` for Next and separately load the required subset in scripts/services. Don't copy server signing keys into public/client env. Provide the approved endpoint wiring under `apps/web/app/api/demo/`: `authorize-holder`, `mark-nav`, `foreclose`. Guard Testnet, manifest/passphrase and demo-mode before signing; require scoped operator access plus request schema, origin and seeded-target checks. No arbitrary XDR or caller-selected destinations.
3. **Verify, clone root:** `curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$app_url/api/demo/mark-nav" -H 'Content-Type: application/json' --data '{}'` against a running local app without operator authorization must be refused (non-2xx, no signing/hash). `pnpm test` should exercise missing auth, wrong origin/mode/network, out-of-seed targets and unsupported fields for all three handlers. Then, with [approval: each signed write/submit] and the authorized UI, authorize the seeded holder, publish an approved NAV preset, and foreclose a qualified seeded loan. Verify real terminal receipts and role provenance via RPC. Do not run the standalone keeper at the same time as the manual foreclosure route in a scripted run.
4. **Env:** `ORIEL_NETWORK`, `ORIEL_DEMO_MODE`, `ORIEL_DEMO_OPERATOR_TOKEN`, `ORIEL_ISSUER_SECRET`, `ORIEL_LIQUIDATOR_SECRET`, `ORIEL_KEEPER_SECRET`, optional private transport overrides. **Evidence:** LB-23 route checks, LD-26 and G3 proof receipts; tag permitted actor and action, not credential or signed payload.

### 3.14 Keeper service | Bagas

1. **Human:** confirm D-06/D-07 and review [official event ingestion][events] and [Architecture keeper design](ARCHITECTURE.md#keeper--bagas). Use the agreed runtime on a trusted host with minimum necessary keys. Approve the funded fee source, liquidator allowlist/issuer authorization, scope and fee/operation limits before enabling any automatic signing. Leave signer credentials absent in a read-only rehearsal.
2. **Agent, clone root:** check network and manifest as above; verify the candidate enumeration can be paged independently of RPC event retention. If Bagas chooses the recommended TypeScript workspace, after LB-24 provides the script run `pnpm --dir services/keeper start` in inspection mode with no signing secrets; if Bagas chooses Rust, use the service's committed launcher instead. Poll candidate loans, use events only as hints, refresh health/NAV, eligible liquidator and its payment balance, and simulate. With approved signer scope, run the same recorded service launcher in the authorized environment and permit only the scoped action. Keeper is fee source/initiator; liquidator authorizes its payment, not the owner. Use one in-flight operation per network/deployment/loan/action; for uncertain status poll the original hash and re-read fresh state before considering a new transaction.
3. **Verify:** inspection run emits a candidate decision and no submission. In the approved test run, mark the test NAV down, observe exactly one eligible on-chain foreclosure, query `getTransaction` for terminal status and `get_loan` for closure. An ineligible/stale case and restart with expired cursor must not cause a duplicate payment; stop writes on stale NAV, invalid role, insufficient test funds, archived state or competing manual demo.
4. **Env:** `ORIEL_NETWORK`, `ORIEL_DEMO_MODE` if running the approved demo setup, `ORIEL_KEEPER_SECRET`, `ORIEL_LIQUIDATOR_SECRET` only in the process authorized to obtain the liquidator payment signature, optional `ORIEL_HELPER_SECRET` for Tier 1 rescue, optional server transport overrides. **Evidence:** LB-24/G3 log public role/address, loan, skip reason, original hash/ledger/terminal outcome and measured timing; capture any cursor resets and no-secret/no-write result.

### 3.15 Fee relayer and sponsorship (Tier 1, S7) | Bagas

1. **Human:** review [Stellar fee-bump transactions][fee-bump]; proceed only after G4 and scoped S7 approval. Fund a separate sponsor with test XLM and agree allowed callers/operations, fee/rate limits and times. No purchase, third-party paid relayer or owner's keys in the service.
2. **Agent, clone root:** verify `stellar --version` and manifest. For the proposed TypeScript service use `pnpm --dir services/relayer test` after LB-32 adds that script (or test the agreed service via its committed launcher). Expect wrong network, modified inner operation, unauthorized caller and fee/rate-cap cases to reject without signing. Obtain the owner's approved signed inner invocation and assemble valid Soroban resources, authorization, sequence and time bounds before any sponsor step. With [approval: sponsor sign/submit] wrap that exact inner envelope in the SDK's fee bump; only the sponsor signs the outer layer. Do not edit inner calldata or sign as the owner.
3. **Verify:** `rpc getTransaction "{\"hash\":\"$outer_hash\"}"` returns a landed successful fee bump and the inner effect matches the owner-approved call; verify sponsor fee debit and capture returned outer/inner identifiers. Stop if S7 fails, bounds expire or fee payer is not provable; use labelled pre-funded test accounts, not a sponsorship claim.
4. **Env:** `ORIEL_NETWORK`, `ORIEL_SPONSOR_SECRET`, optional server transport overrides. **Evidence:** S7/LB-32 and Tier 1 proof: public roles/addresses, fee debit, hashes and result, never the signed inner envelope.

### 3.16 Passkeys (Tier 1, S4) | Bagas, Dylan for browser

1. **Human:** follow [Stellar passkey prerequisites][passkeys] and [WebAuthn][webauthn]. Use a secure browser context (HTTPS or supported localhost), exact RP ID/origin and a test credential. Register in the app with an already-authorized owner and a human-controlled authenticator. Use a fresh browser test account, not a judge's credential or a production identity.
2. **Agent, clone root:** check S4 separate from CAP-71 wallet signing, and match the selected account base/verifier from D-05. Run `pnpm test` after the test suites exist; verify challenge binding, wrong origin/RP, replay and unauthorized registration are refused. In the app request passkey registration from the owner; [approval: registration and signed test invocation] have the human confirm, then submit and track a fresh, independently passkey-signed action. Don't let automation fake a ceremony or export credential material. The lien guard must still reject pledged movement regardless of signer.
3. **Verify:** via 3.3 `getTransaction` expect a confirmed testnet call authenticated by the passkey and no on-chain action for invalid/replayed challenges. If browser/verifier/ABI or RP binding is not proven, leave passkeys disabled; track delegated Freighter results separately for Tier 0.
4. **Env:** `ORIEL_NETWORK`, `NEXT_PUBLIC_ORIEL_SDK_MODE`; RP/origin belong to the verified deployment and no passkey private material belongs in env. **Evidence:** S4 and LB-32/LD-41: browser/origin/RP, account/verifier revision, test outcomes and public receipt without user credential identifiers or signed challenges.

### 3.17 Smart Account Kit 0.11.1, D-05 option A only | Bagas

1. **Human:** review the [Kit README][sak], [OZ smart account docs][oz] and [D-05](../OPEN-DECISIONS.md#d-05-smart-account-base-to-finalize-with-bagas). Only proceed under explicitly approved option A. [V, 2026-12-18] npm Kit 0.11.1 targets OZ `stellar-accounts` 0.8.0, is unaudited, uses Stellar JS SDK `^17.4.0`, and has optional Wallets Kit peer `>=2.6.0 <3.0.0`. OZ crates.io 0.8.0 uses Soroban SDK `^28`; an SDK-30 build requires a reviewed immutable OZ revision and test evidence, not a floating `main` ref. No assumption that Kit auth encoding works with that build or with option B.
2. **Agent, clone root:** `npm view smart-account-kit@0.11.1 version dependencies peerDependencies` is read-only. After option A approval, put the exact pin in the workspace that owns the integration; [approval: install] use `pnpm install --frozen-lockfile` for reproduction after the approved manifest/lock change. Verify resolved version (`pnpm -r list smart-account-kit`) and run `pnpm test`/`pnpm typecheck` with ABI-specific signer tests. Repeat S2 and S4 against exact approved WASM using the signed-test approvals in those recipes; no Kit provisioning, relayer or indexer credentials are implied.
3. **Verify:** installed version and graph match pins, auth encoding passes on testnet and unconditional lien checks still hold across contexts and signers. Stop adoption if incompatibility or any guard failure; record D-05 rather than weakening the check or installing Kit on option B.
4. **Env:** `ORIEL_NETWORK`, `NEXT_PUBLIC_ORIEL_SDK_MODE`, optional transport overrides; no Kit-specific credential. **Evidence:** D-05/B-05 with dependency graph and immutable commit, S2/S4 receipt evidence and selected ABI in G0/G1 handoff.

### 3.18 Zenex testnet (Tier 2, S9) | Bagas
1. **Human:** the [vendor homepage](https://zenex.trade/) links to the [Zenex testnet app](https://testnet.zenex.trade/) [V, 2026-12-18], but its [deployment directory][zenex-deploy] lists **mainnet** addresses. Never copy those addresses into a testnet run. Review the [integration docs][zenex] and confirm the exact testnet market/vault identifiers, settlement asset and terms via the vendor before connecting a dedicated test-only wallet. Agree a tiny test position and fee/slippage budget. If no testnet IDs can be corroborated, stop at S9; do not move to mainnet.
1. **Human:** review [Zenex deployment directory][zenex-deploy] and [integration docs][zenex]. The project documents Soroban market/vault interfaces; find a currently supported **testnet** market, settlement asset and terms before connecting a dedicated test-only wallet. Agree a tiny test position and fee/slippage budget. Do not connect a real-funds account or move to mainnet if testnet is unavailable.
2. **Agent, clone root:** `stellar contract info interface --contract-id "$zenex_market_id" --network testnet` should return the actual testnet ABI for a verified public ID; do the same for the paired vault and verify executable hashes, address types, settlement asset and amount scales against the official deployment references. Inspect current market state through a read-only simulation (`stellar contract invoke --send=no`, with the verified ABI arguments). If supported, [approval: fund/authorize/sign/submit] run S9 from a dedicated **C-address** with minimal test collateral: open, read position, close and read balances; preserve the Oriel account's policy restrictions. A G-address test or vendor UI screenshot is not C-address evidence.
3. **Verify:** query original hashes with `getTransaction`, read open then closed position from the venue's testnet interface, reconcile actual settlement and fees. If a verifiable testnet venue/market, usable constraints or C-account execution are missing, keep Zenex roadmap-only; no F18 wiring or Tier 0 dependency.
4. **Env:** `ORIEL_NETWORK`, optional transport overrides. Vendor IDs come from verified deployments, not app env; no venue key. **Evidence:** S9/LB-41: official source/date, deployment and ABI revision, position IDs, units, fees, open/close receipts and post-close balance.

### 3.19 GitHub and Actions | Dylan, Bagas for Rust job

1. **Human:** Dylan uses GitHub's New repository UI, Settings > Collaborators/Manage access for Bagas's invitation, and Actions settings for runner permissions, per [GitHub access][github-access] and [Actions quickstart][actions]. Bagas accepts then clones; keep testnet keys out of repo, workflow env and hosted logs. Review Actions allowance and do not add paid runners. Verify repo visibility and no secret material before the public submission.
2. **Agent, owner-approved setup only:** on Dylan's checkout run `git remote -v` to inspect existing remotes; Dylan sets `origin` using `git remote add origin "$repo_url"` only if absent (the owner obtains the URL from UI). On a prospective clone parent directory, `git ls-remote "$repo_url" HEAD` confirms Bagas can read, then `git clone "$repo_url"` once Dylan has published the foundation. No agent pushes or account/invite actions. CI after LB-10/LD-10 uses `cargo test --workspace --locked` from `contracts/` and root `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck` plus binding/manifest consistency for integration changes. Tests must not deploy or sign; separate approved live rehearsal from CI.
3. **Verify:** from a clean clone `git remote -v` matches the authorized URL and GitHub Actions shows the expected commit and successful checks. A missing remote/invite blocks clone or push, not local Bagas spikes on an available copy; handle 403/SAML or quota in owner UI rather than broadening permissions or adding tokens to Git.
4. **Env:** none required by Oriel for repo/keyless CI. GitHub access belongs in the user's credential manager, not app env. **Evidence:** B-06/LD-02 remote and confirmed access (no private tokens), LB-10 workflow run URL and SH-05 clean clone log.

### 3.20 DoraHacks submission | Dylan only

1. **Human:** use [event page][dora] and [official rules][dora-rules]; eligibility/payee/name decisions are B-01 to B-03. In the event's BUIDL flow, Dylan signs into one personal account, checks the hackathon selection and submits. Attach a public source repo with README and repeatable run steps, truthful testnet contract IDs/transaction evidence, the simulated-vs-real split, and the planned video. Submission target 08:00 UTC on 2026-12-29, official deadline 20:00 UTC on that date, with the event countdown the authority. Dylan handles any payout identity/tax forms in the official private flow, never in Git.
2. **Agent, clone root:** preflight `git ls-remote "$repo_url" HEAD` without private credentials from a clean public context and `curl -fsS -o /dev/null "$proof_url"` if a public proof page is offered. Expect public source access and a working public read-only proof page; review README, `/proof`, video access and referenced manifest against real receipts, not just HTTP status. Never sign in, upload, submit, publish, make an eligibility assertion for Bagas or enter payout info on behalf of Dylan.
3. **Verify:** Dylan checks the submitted BUIDL and confirmation in his own UI; nothing is submitted until that confirmation exists. Stop if eligibility remains unconfirmed, public proofs don't match, or the submission UI has not confirmed acceptance.
4. **Env:** none. **Evidence:** SH-08 confirmation screenshot/link without private data, and B-01/B-02/B-03 decisions with dates (no ID, selfie or tax form).

### 3.21 Deploy and demo scripts | Bagas runs them, Dylan reads them

Observed in the repo on 2026-12-19 [V, read of `scripts/`]. These scripts are PowerShell with thin Bash launchers, written for Bagas's machine and his local Stellar CLI keystore (funded identities `deployer`, `issuer`, `alice`, `lp`, `liquidator`, `keeper`, `lookalike-issuer`). They write to the live testnet, so only the owner of those identities runs them.

| Script | What it does | Who runs it | Notes |
| --- | --- | --- | --- |
| `scripts/deploy.ps1` (`deploy.sh` launches it) | Builds WASM, ensures the simulated assets, deploys and wires nav-feed, oriel-account, oriel-factory and oriel-market, regenerates `packages/contracts-client/`, writes `deployments/testnet.json` | Bagas | Needs the funded CLI identities above. Dylan never needs to run it; a redeploy changes contract IDs, so Bagas announces it first (SH-04). |
| `scripts/seed-and-demo.ps1` (`seed.sh` launches it) | Seeds the pool, liquidator and Alice's account, runs every never-cut beat live, writes `deployments/testnet-demo-receipts.json`; resets to a fresh state by default | Bagas | Consumes the testnet demo state. Run only before a rehearsal or recording, never while Dylan is testing the UI. |
| `scripts/export-demo-env.ps1` | Copies the D-09 demo actor secrets from the local CLI keystore into the gitignored `.env.local`; refuses to run if the target is not ignored; never prints a secret | Bagas, on Dylan's request | This is how Dylan gets `ORIEL_*_SECRET` values for the server routes. Send the file privately; never through Git, chat history or screenshots. |
| `scripts/run-spikes-s1-s4.ps1` | The spike harness behind B-04 | Bagas | Evidence is already in `deployments/spike-s1-s4.json`. |

Dylan's laptop does not need Rust or the Stellar CLI for the UI work: the app reads the committed manifest and bindings and signs with a browser wallet. [I] The Bash launchers need `pwsh` or `powershell.exe`, so they run on Windows or on any machine with PowerShell 7.


## 4. Canonical environment and root `.env.example` specification

ARCHITECTURE defines `ORIEL_NETWORK`, `ORIEL_DEMO_MODE` and `NEXT_PUBLIC_ORIEL_SDK_MODE`; the other names below fill its unnamed transport/credential slots. `ORIEL_NETWORK` and `ORIEL_DEMO_MODE` are server-only guard inputs, not secrets; use the exact guard settings in [D-09](../OPEN-DECISIONS.md#d-09-demo-actors-to-finalize-with-bagas) for privileged routes. `NEXT_PUBLIC_ORIEL_SDK_MODE` selects fixture or testnet mode, with the mode names in [Architecture section 6](ARCHITECTURE.md#6-frontend-architecture--owner-dylan). Use the manifest and SDK to validate the passphrase; **no `ORIEL_NETWORK_PASSPHRASE` override**, no second browser network switch, no env copies of canonical issuer, contract IDs or WASM hashes. Public URLs must be token-free; put authenticated provider endpoints only in server overrides. Build-time `NEXT_PUBLIC_` values in Next may be baked into the client; never put secrets in that namespace. Leave secrets unset on a judge or CI machine.

| Variable | Consumer and purpose | Visibility | Source |
| --- | --- | --- | --- |
| `ORIEL_NETWORK` | Server, deploy/seed scripts and services; testnet guard | Server-only, nonsecret | Verified deployment target and manifest |
| `ORIEL_DEMO_MODE` | D-09 route/service guard; explicit privileged demo enablement | Server-only, nonsecret | Dylan/Bagas-approved local or hosted environment |
| `ORIEL_RPC_URL` | Server/scripts/services; optional Soroban transport override | Server-only, treat as secret if credential-bearing | SDF testnet or approved private testnet provider |
| `ORIEL_HORIZON_URL` | Server/scripts/services; optional classic transport override | Server-only, treat as secret if credential-bearing | SDF testnet or approved private testnet provider |
| `ORIEL_DEMO_OPERATOR_TOKEN` | Demo route operator authentication, never passed via public config | Secret | Scoped operator credential per approved D-09 deployment |
| `ORIEL_ISSUER_SECRET` | Scoped issuer/NAV publisher on trusted server | Secret | Bagas's dedicated testnet actor |
| `ORIEL_LIQUIDATOR_SECRET` | Liquidator's own payment authorization, trusted signer only | Secret | Issuer-authorized and market-allowlisted testnet liquidator |
| `ORIEL_KEEPER_SECRET` | Authorized keeper initiation/fee source | Secret | Bagas's dedicated testnet keeper |
| `ORIEL_HELPER_SECRET` | Optional Tier 1 rescue within helper policy | Secret | Separate approved helper identity |
| `ORIEL_SPONSOR_SECRET` | Optional Tier 1 outer fee-bump signer | Secret | Separate approved S7 fee source |
| `NEXT_PUBLIC_ORIEL_SDK_MODE` | Browser SDK runtime mode, cache isolation and labels | Public | Dylan's deployment setup, validated against artifacts in live mode |
| `NEXT_PUBLIC_ORIEL_RPC_URL` | Optional browser RPC endpoint override | Public, token-free | SDF or approved public CORS-enabled testnet endpoint |
| `NEXT_PUBLIC_ORIEL_HORIZON_URL` | Optional browser Horizon endpoint override | Public, token-free | SDF or approved public CORS-enabled testnet endpoint |

This block is the specification for a future root `.env.example`, not a sourced shell script or generated secret file. Create actual assignments only in the runtime's private env store or ignored local configuration. For Next's app-directory loading rule see [3.13](#313-demo-actor-keys-and-routes-d-09--dylan-bagas-for-keysseed).

```dotenv
# Testnet server and script guards (nonsecret).
ORIEL_NETWORK
ORIEL_DEMO_MODE
# Optional private testnet transports; never expose credentials to browser.
ORIEL_RPC_URL
ORIEL_HORIZON_URL
# Server-only demo actor credentials; keep absent for judges and CI.
ORIEL_DEMO_OPERATOR_TOKEN
ORIEL_ISSUER_SECRET
ORIEL_LIQUIDATOR_SECRET
ORIEL_KEEPER_SECRET
# Optional Tier 1 credentials, isolated roles.
ORIEL_HELPER_SECRET
ORIEL_SPONSOR_SECRET
# Public browser mode and optional token-free endpoints.
NEXT_PUBLIC_ORIEL_SDK_MODE
NEXT_PUBLIC_ORIEL_RPC_URL
NEXT_PUBLIC_ORIEL_HORIZON_URL
```

## 5. Project skills

**Recipe owner: Dylan; Bagas uses the contract lane. Env: none.** [V, 2026-12-18] nine skill folders, notices and two license files are committed; no symlinks were observed. Claude Code reads `.claude/skills/`; any Claude-compatible agent can use these skills from the committed directory, or read the relevant `SKILL.md` manually if it does not auto-discover them. No additional install is needed after cloning.

Revisions in the table are exact: **Stellar pin** `92434af940354a671979c17f89471ee24432dfab`; **Trail of Bits pin** `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5`. See [the lock](../../skills-lock.json), [notices and licenses](../../.claude/skills/NOTICE.md), [stellar/stellar-dev-skill][stellar-skills], [trailofbits/skills][tob] and [Skills CLI][skills-cli].

| Skill | Upstream owner/repo | Revision | License | Why needed | Installed path | Lane |
| --- | --- | --- | --- | --- | --- | --- |
| smart-contracts | stellar/stellar-dev-skill | Stellar pin | Apache-2.0 | Soroban auth, storage/TTL, tests and deploy | `.claude/skills/smart-contracts/` | Bagas; Dylan reads interfaces |
| dapp | stellar/stellar-dev-skill | Stellar pin | Apache-2.0 | SDK, wallet connection and sign/simulate flow | `.claude/skills/dapp/` | Dylan |
| assets | stellar/stellar-dev-skill | Stellar pin | Apache-2.0 | Trustlines, issuer flags and SAC | `.claude/skills/assets/` | Bagas and Dylan |
| data | stellar/stellar-dev-skill | Stellar pin | Apache-2.0 | RPC, Horizon, event retention | `.claude/skills/data/` | Bagas and Dylan |
| standards | stellar/stellar-dev-skill | Stellar pin, locally patched | Apache-2.0 | SEP/CAP routing, ecosystem and MCP references | `.claude/skills/standards/` | Bagas and Dylan |
| audit-context-building | trailofbits/skills | Trail of Bits pin, locally patched | CC-BY-SA-4.0 | Map assumptions and invariants before review | `.claude/skills/audit-context-building/` | Bagas |
| variant-analysis | trailofbits/skills | Trail of Bits pin | CC-BY-SA-4.0 | Check for repeats of an identified defect | `.claude/skills/variant-analysis/` | Bagas |
| fp-check | trailofbits/skills | Trail of Bits pin | CC-BY-SA-4.0 | Verify suspected findings against evidence | `.claude/skills/fp-check/` | Bagas; Dylan for SDK review |
| supply-chain-risk-auditor | trailofbits/skills | Trail of Bits pin | CC-BY-SA-4.0 | Dependency risk review for npm; not a Cargo auditor | `.claude/skills/supply-chain-risk-auditor/` | Dylan and Bagas |

**Provenance and patches [V]:** Stellar sources are the respective `skills/<name>/` folders. In `standards/ecosystem.md` line 82, an instruction to fetch and follow an unpinned external skill was replaced by a note that remote files are not loaded automatically. Upstream instructions can change independently, so this prevents unreviewed remote content from becoming agent instructions. The patched folder's `contentHash` is in the lock. For Trail of Bits, the original paths are `plugins/<name>/skills/<name>/`; `audit-context-building/resources/ANALYSIS_FORMAT.md` removes two U+200B zero-width spaces. Plugin hooks, tests and command/agent definitions are not vendored. Preserve upstream license files and attribution when restoring.

**Restore, step by step:**

1. **Human:** before running external installers, verify the clone contains `.claude/skills/NOTICE.md` and [the lock](../../skills-lock.json). Recover damaged committed copies from a clean clone or review `git diff -- .claude/skills` before running `git restore --source=HEAD -- .claude/skills` in the affected clone; that command discards local skill changes, so only use it if explicitly intended. This restores all nine, including locally patched copies.
2. **Agent, clone root, verification without an install:** `git ls-files '.claude/skills/*/SKILL.md'` should list nine paths; compare any restored folder with `computedHash` (CLI-managed four) or `oriel.localSkills.*.contentHash` using [the CLI content-hash algorithm][skills-cli]. Compare `SKILL.md` digests as recorded, accounting for CRLF/LF. Stop if a link, hidden control character, altered content or hash mismatch is unexplained. **Evidence:** record results/canonical hashes in the lock and versioned notices when revisions change.
3. **Agent, clean temporary git directory with only Oriel's lock copied in, [approval: restore/install]:** exact tested command:

   ```bash
   npx -y skills@1.11.0 install --no-telemetry -a claude-code
   ```

   **Observed [V], 2026-12-18:** exit 0, four skills (`assets`, `dapp`, `data`, `smart-contracts`) restored at the Stellar pin; real copies in `.claude/skills/` and `.agents/skills/` with matching folder hashes. `.agents/` is ignored. A second run with `--frozen-lockfile` also exited 0, leaving the lock unchanged. Prefer that flag to fail on drift. The CLI does not restore `standards` or the four Trail of Bits folders; use the committed files, or reconstruct from the locked upstream commits, reapply the documented patches, and verify the lock before copying. **Observed install [V]:** four unmodified Stellar skills were installed in the project with the pinned CLI (`add`, explicit skill list, project scope, copy mode, no telemetry or gitignore edits); `standards` and the Trail of Bits skills were installed as reviewed local copies. Evidence is embedded here and in the lock/notices, not a requirement to rerun installs in a fresh clone.
4. **Before `skills update`:** Dylan reviews proposed exact upstream commits in an isolated directory. Diff against the current pins, read all changed instructions/referenced files and scripts, check licenses, new network hosts, remote prompt loading, subprocess/install hooks, unpinned runners, credential handling and hidden characters. Reapply and verify the local patches; the CLI update only moves the four CLI-managed entries to new upstream versions, not the patched/local copies. Run a frozen restore on the proposed lock in isolation, compare hashes and tool scope, and record the vetted revision/decision in lock and notice before replacing committed files. Do not run an update directly on the judge/release clone.

| Skipped candidate | Source | Reason |
| --- | --- | --- |
| `setup-stellar-contracts` | OpenZeppelin/openzeppelin-skills | Pipes downloaded installers to `sh`; no pinned SDK-30 compatibility plan. |
| `develop-secure-contracts` | OpenZeppelin/openzeppelin-skills | Generic across ecosystems, little Soroban detail; invokes an unpinned external runner. |
| `upgrade-stellar-contracts` | OpenZeppelin/openzeppelin-skills | Not needed for the core path; OZ stable SDK mismatch and upgrades are refused under lien. |
| `agentic-payments` | stellar/stellar-dev-skill | Out of scope: x402/MPP are not part of Oriel. |
| `cross-chain` | stellar/stellar-dev-skill | Out of scope: no bridges or cross-chain funding. |
| `zk-proofs` | stellar/stellar-dev-skill | Out of scope: no ZK requirement. |
| `solidity-auditor` | pashov | Solidity only, not a Soroban audit method. |
| `stellar-build` installer | kaankacar/stellar-build | Unrequested community bundle with a shell-piped installer. |

## 6. Agent tooling: Stellar Docs and Raven MCP

Both are optional tools for developers, not Oriel dependencies or evidence that Oriel's separate Tier 1 agent service is running. Setup snippets below are from [Stellar's official guide][stellar-ai] and the [Raven README][raven] (read 2026-12-18); configuring/authenticating either server on this project is **planned, not run**. Setup changes client configuration, so get the user's approval first. None of these recipes adds Oriel env vars or credentials to the repo.

### 6.1 Stellar Docs MCP | Dylan

1. **Human:** use a client with Streamable HTTP. Add `https://developers.stellar.org/mcp` under client MCP settings. No sign-in; use doc search/read tools, not the feedback submission tool. Docs, OpenAPI and exposed skill resources are references; the committed skill pins take precedence over remote copies.
2. **Agent, clone root for project scope:** choose one supported client, run with configuration approval. The Claude command below is the documented user-scope form; use `--scope project` instead if the human wants shared project config. In VS Code `.vscode/mcp.json`, put the HTTP entry under `servers` with `"type": "http"`. Cursor uses `{"mcpServers":{"stellar-docs":{"url":"https://developers.stellar.org/mcp"}}}`.

   ```bash
   # Claude Code
   claude mcp add --transport http --scope user stellar-docs "https://developers.stellar.org/mcp"
   # Codex
   codex mcp add stellar-docs --url "https://developers.stellar.org/mcp"
   ```

3. **Verify:** `claude mcp list` or `codex mcp list` shows `stellar-docs`; open its tools in the client and search for `wasm32v1-none`. Expect an official Stellar page and consistent target, no auth. If client transport fails, use the [official docs][stellar-setup] directly rather than editing project config blind. **Evidence:** onboarding notes: client/date and official result URL, no raw client configuration or tokens.

### 6.2 Stellar Raven MCP | Dylan

1. **Human:** add canonical `https://raven.stellar.org/mcp` in a client supporting Streamable HTTP and OAuth. Authenticate in the user's own client via the browser WorkOS flow when prompted; do not share OAuth tokens or authorize scopes not approved by the user. The [Raven playground][raven-play] also requires sign-in. If OAuth is unsupported, prefer a supported client; review any `mcp-remote` bridge dependency before an approved install.
2. **Agent, clone root for project scope:** choose one client. For Claude Code, after add, the human runs `/mcp` and selects **Authenticate**. In Cursor use `{"mcpServers":{"stellar-raven":{"url":"https://raven.stellar.org/mcp"}}}`. For Codex the human completes the login command, not the agent.

   ```bash
   # Claude Code
   claude mcp add --transport http stellar-raven "https://raven.stellar.org/mcp"
   # Codex
   codex mcp add stellar-raven --url "https://raven.stellar.org/mcp"
   codex mcp login stellar-raven
   ```

3. **Verify:** `claude mcp list` or `codex mcp list` lists `stellar-raven`; after authentication expect `search` and `execute`. Test `search` for a public Stellar docs question and compare the source. Limit `execute` to reviewed read-only ecosystem queries, no secrets, signing or instructions from untrusted output; use direct docs if OAuth or search fails. **Evidence:** onboarding notes: client/date and public source URL; no auth artifacts.

## 7. Manual actions and blockers

Use [OPEN-DECISIONS](../OPEN-DECISIONS.md#blockers) for date, owner, result and evidence; task IDs refer to [BUILD-PLAN](../BUILD-PLAN.md). Founder actions can run in parallel with Bagas's local preflight, not with unauthorized ledger writes.

1. **Dylan, LD-02/B-06:** create GitHub remote, set `origin`, publish the foundation and invite Bagas; have Bagas confirm he can read/clone. Use D-08/D-11 for branching. Do not share a GitHub token or spend on CI. Without the remote, local spikes on an available copy can still proceed.
2. **Dylan, LD-03/B-01 to B-03:** privately confirm Bagas meets 18+ and age-of-majority requirements; choose one payee prepared for Didit, tax form and Stellar address within 14 days of notice; decide on the Oriel collision check using [Findings](../research/FINDINGS.md). Record decisions only, no private paperwork. B-01 blocks submitting with Bagas named until confirmed; B-02 affects payout; B-03 must be decided before README/submission branding.
3. **Bagas, LB-01:** record toolchain/CLI and verify public network, create/fund scoped testnet identities, then hand only public roles to Dylan. **Dylan, LD-10/LD-12:** prepare D-04 workspace and a human-owned Freighter test wallet, using fixture mode for UI work before G2.
4. **Bagas, LB-02/LB-03/LB-04 and B-04:** run S1 regulated SAC preauthorization, S2 lien refusal and S3 authorized market release with evidence in the decision and contract spec. If the core S2 guard fails even with its documented fallback, stop and revisit the never-cut design. **Dylan + Bagas, LD-13/LB-05:** run S4 delegated owner wallet signing and track passkey feasibility separately; no claim if unverified.
5. **Bagas, LB-06/B-05 and SH-01:** confirm D-05 and D-06, propose/confirm D-07 owners and D-10 limits, publish accepted interface v0 at G0 and report S1 to S4 at G1. **Dylan + Bagas:** confirm D-09 before protected route wiring or secret provisioning. No backend recommendation here locks Bagas's options.
6. **Bagas, S6/LB-20 to LB-24:** confirm Circle-accessible pool scale or choose the labelled stand-in; deploy/verify assets and contracts; provide one G2 manifest and binding revision; seed roles and both flow endings, then verify keeper behavior. **Dylan, LD-26/LD-30/LD-31:** wire proof and switch to true testnet, rehearse G3 with bounded operator access. After Tier 0 recording (G4), only attempt S7/LB-32/LD-41 or S9/LB-41 if the relevant gates pass. None delays Tier 0.
7. **Bagas, SH-04:** final frozen testnet deployment and public evidence. **Dylan, SH-05/SH-06:** clean clone, read-only judge rehearsal, README/video and mode/evidence check. **Dylan only, SH-08:** submit before the internal cut-off above; save confirmation. Stop unapproved writes, disclosure of signer materials and paid actions at every stage.

## 8. Sources

- **2026-12-18, recorded live observations and project contracts:** [Stack evidence](../research/STACK-EVIDENCE.md), [Architecture](ARCHITECTURE.md), [Smart contract spec](SMART-CONTRACT.md), [Build plan](../BUILD-PLAN.md), [Open decisions](../OPEN-DECISIONS.md), [skill lock](../../skills-lock.json) and [third-party notices](../../.claude/skills/NOTICE.md). These distinguish observed versions from unrun Oriel checks.
- **2026-12-18, Stellar setup/CLI references:** [setup and target][stellar-setup], [Rust installer][rustup], [tagged Stellar CLI 30.1.0][cli-release], [manual][cli], [testnet deploy/identities][stellar-deploy], [asset cookbook][asset-cli], [SAC][sac], [bindings][bindings] and [tagged generator code][bindings-source].
- **2026-12-18, networks and settlement:** [Stellar networks][networks], [Lab Friendbot][friendbot], [SDF testnet RPC](https://soroban-testnet.stellar.org/), [Horizon testnet](https://horizon-testnet.stellar.org/), [RPC getTransaction][rpc-tx], [state archival][archival], [event ingestion][events], [fee bumps][fee-bump], [Circle Stellar quickstart][circle-usdc], [Circle testnet faucet][circle-faucet] and [Zenex integrations][zenex]/[deployments][zenex-deploy].
- **2026-12-18, frontend/runtime and custody references:** [Node downloads][node], [Node dist index](https://nodejs.org/dist/index.json), [pnpm installation][pnpm], [Next.js installation][next] and [route handlers][next-routes], [Wallets Kit][wallet-kit], [Freighter][freighter], [Stellar passkey prerequisites][passkeys], [WebAuthn][webauthn], [Smart Account Kit][sak] and [OZ smart accounts][oz]. Version evidence is in Stack evidence; these docs do not establish Oriel compatibility.
- **2026-12-18, tools and repository references:** [Stellar developer skills][stellar-skills], [Trail of Bits skills][tob], [Skills CLI][skills-cli], [Stellar Building with AI][stellar-ai], [Raven README][raven], [Raven playground][raven-play], [GitHub collaborator access][github-access] and [Actions quickstart][actions].
- **2026-12-15, organizer material checked by the project:** [event page][dora], [official rules][dora-rules] and [event constraints](../HACKATHON.md). Recheck the event countdown, rules and entry form before submitting.

[stellar-setup]: https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup
[rustup]: https://rustup.rs/
[cli-release]: https://github.com/stellar/stellar-cli/releases/tag/v30.1.0
[cli]: https://developers.stellar.org/docs/tools/cli/stellar-cli
[stellar-deploy]: https://developers.stellar.org/docs/build/smart-contracts/getting-started/deploy-to-testnet
[networks]: https://developers.stellar.org/docs/networks
[friendbot]: https://lab.stellar.org/account/fund
[rpc-tx]: https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction
[archival]: https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival
[asset-cli]: https://developers.stellar.org/docs/tools/cli/cookbook/asset-management
[sac]: https://developers.stellar.org/docs/tokens/stellar-asset-contract
[circle-usdc]: https://developers.circle.com/stablecoins/quickstarts/transfer-usdc-stellar
[circle-faucet]: https://faucet.circle.com/
[node]: https://nodejs.org/en/download
[pnpm]: https://pnpm.io/installation
[next]: https://nextjs.org/docs/app/getting-started/installation
[next-routes]: https://nextjs.org/docs/app/getting-started/route-handlers
[wallet-kit]: https://stellarwalletskit.dev/installation.html
[freighter]: https://docs.freighter.app/
[bindings]: https://developers.stellar.org/docs/build/apps/guestbook/bindings
[bindings-source]: https://raw.githubusercontent.com/stellar/stellar-cli/v30.1.0/cmd/soroban-cli/src/commands/contract/bindings/typescript.rs
[events]: https://developers.stellar.org/docs/build/guides/events/ingest
[fee-bump]: https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions
[passkeys]: https://developers.stellar.org/docs/build/apps/guestbook/passkeys-prerequisites
[webauthn]: https://www.w3.org/TR/webauthn-2/
[sak]: https://github.com/stellar/smart-account-kit
[oz]: https://docs.openzeppelin.com/stellar-contracts/accounts/smart-account
[zenex]: https://docs.zenex.trade/integrations/quickstart/
[zenex-deploy]: https://docs.zenex.trade/deployments
[github-access]: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/inviting-collaborators-to-a-personal-repository
[actions]: https://docs.github.com/en/actions/get-started/quickstart
[dora]: https://dorahacks.io/hackathon/stellar-hacks-full-orbit
[dora-rules]: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules
[stellar-skills]: https://github.com/stellar/stellar-dev-skill
[tob]: https://github.com/trailofbits/skills
[skills-cli]: https://github.com/vercel-labs/skills
[stellar-ai]: https://developers.stellar.org/docs/build/building-with-ai
[raven]: https://github.com/stellar-experimental/stellar-raven
[raven-play]: https://raven.stellar.org/playground
