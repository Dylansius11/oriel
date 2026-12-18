# Stack evidence (observed live by the lead, 2026-12-18 UTC)

All rows [V] observed with the command shown on 2026-12-18. Use these exact numbers; do not re-quote memory versions.

## Network
| Item | Value | Command / source |
| --- | --- | --- |
| Testnet protocol | 30 | RPC `getVersionInfo`, `getNetwork`, `getLatestLedger` on https://soroban-testnet.stellar.org |
| Testnet RPC | stellar-rpc 30.0.1 (captive core stellar-core 30.0.0) | `getVersionInfo` |
| Testnet Horizon | horizon 30.0.0, core 30.1.0, protocol 30 | GET https://horizon-testnet.stellar.org/ |
| Testnet passphrase | `Test SDF Network ; September 2015` | `getNetwork` |
| Friendbot | https://friendbot.stellar.org/ | `getNetwork` |
| Mainnet protocol | 30 | GET https://horizon.stellar.org/ |

## Rust / contracts (crates.io API, GitHub releases API)
| Crate / tool | Latest stable | Notes |
| --- | --- | --- |
| soroban-sdk | 30.1.0 (updated 2026-12-18), rust_version 1.91.0, Apache-2.0 | event page listed 30.0.0 |
| stellar-cli (crate and GitHub release v30.1.0, 2026-12-15) | 30.1.0, rust_version 1.93.0 | event page listed 30.0.1 |
| stellar-xdr | 30.0.0 | |
| soroban-env-host | 30.0.1 | |
| OpenZeppelin stellar-accounts / stellar-tokens / stellar-access / stellar-contract-utils / stellar-macros | 0.8.0 (2026-10-20), MIT | **crates 0.8.0 depend on `soroban-sdk ^28.0.0`** (crates.io dependencies API) so they cannot share a workspace with soroban-sdk 30.x. OZ `main` Cargo.toml pins `soroban-sdk = "30.0.0"` (unreleased; main head `c7e9cc845c` 2026-12-17 "Smart Accounts: require a matched signer on every context after the first (#1025)") |
| Rust stable | 1.100.1 (2026-11-27) | GitHub rust-lang/rust releases |

## Node / frontend (npm registry, `npm view <pkg> version engines`)
| Package | Latest stable | Published | Engines / peers |
| --- | --- | --- | --- |
| next | 16.5.3 | 2026-12-17 | node >=20.9.0; peer react ^18.2 or ^19 |
| react / react-dom | 19.3.1 | 2026-10-14 | |
| typescript | 7.1.2 (native Go compiler) | 2026-12-17 | 6.0.3 is the last TS 6 |
| tailwindcss / @tailwindcss/postcss | 4.3.5 | 2026-11-06 | |
| motion | 15.0.3 | 2026-12-15 | peer react ^18 or ^19 |
| gsap / @gsap/react | 3.15.1 / 2.1.2 | 2026-11-04 | |
| three / @react-three/fiber | 0.187.0 / 9.8.2 | 2026-10-30 | r3f peer react >=19 <19.4 |
| @stellar/stellar-sdk | 17.5.0 | 2026-12-02 | node >=22.12.0; event page listed 17.4.0 |
| @stellar/freighter-api | 6.0.2 | 2026-12-17 | |
| @creit.tech/stellar-wallets-kit (npm) | 2.8.0 | 2026-10-28 | deps: stellar-sdk ^17.0.0, freighter-api 6.0.0, Albedo, xBull, Lobstr, Hot, Ledger, Trezor, WalletConnect, MetaMask Stellar snap. Same version on JSR as `@creit-tech/stellar-wallets-kit` 2.8.0 |
| smart-account-kit | 0.11.1 (2026-12-09), Apache-2.0, repo stellar/smart-account-kit | depends on stellar-sdk ^17.4.0; optional peer `@creit-tech/stellar-wallets-kit >=2.6.0 <3.0.0`; README: unaudited; targets OZ stellar-accounts v0.8.0 account build; supports Delegated(G-address), passkey and Ed25519 signers; relayer and indexer optional |
| pnpm | 12.30.1 | 2026-12-17 | node >=18 |
| vitest | 5.1.2 | 2026-11-25 | node ^22.12 or ^24 or >=26 |
| @playwright/test | 1.66.1 | 2026-12-17 | node >=20 |
| @modelcontextprotocol/sdk | 1.32.3 | 2026-12-17 | node >=18 |
| zod | 4.6.7 | 2026-10-12 | |
| @tanstack/react-query | 5.108.8 | | |
| @biomejs/biome | 2.6.11 | | |
| eslint / eslint-config-next | 10.17.0 / 16.5.3 | | |
| @types/node | 26.6.12 | | |
| Node.js | 26.15.1 LTS "Lithium" (Active LTS since 2026-10-28); 24.24.0 Krypton (maintenance); 22.24.0 Jod (maintenance until 2027-04-30) | nodejs.org/dist/index.json, nodejs/Release schedule.json | |

## TypeScript 7 and Next.js
- Next.js commit db12087 (2026-12-16, PR #103445): create-next-app uses TypeScript 7 with Biome or no linter, TypeScript 6 with ESLint, because typescript-eslint still needs the TS 6 compiler API. Verified `next build` passes with TS 7 on Node 22. https://github.com/vercel/next.js/commit/db12087659c0c7791d7a084958f5fed8d232002b

## Account primitives (official docs read 2026-12-18)
- CAP-71 delegated auth example (https://developers.stellar.org/docs/build/smart-contracts/example-contracts/delegate-auth): inside `__check_auth`, `env.custom_account().get_delegated_signers()` returns the delegates attached to the auth entry (unsanitized; must be checked against registered signers) and `env.custom_account().delegate_auth(&addr)` forwards the current authorization to that address; no separate auth entry needed. Both callable only inside `__check_auth`.
- Complex account example (https://developers.stellar.org/docs/build/smart-contracts/example-contracts/complex-account): `__check_auth(env, signature_payload, signatures, auth_context: Vec<Context>)` iterates every `Context::Contract` (contract, fn_name, args) to enforce per-token limits on `transfer`, `approve`, `burn`; tests use `env.try_invoke_contract_check_auth`.
- OpenZeppelin smart accounts (https://docs.openzeppelin.com/stellar-contracts/accounts/smart-account): context rules are "routing tables for authorization"; the **client selects** a rule per context via `context_rule_ids` in the `AuthPayload`; signers commit to an `AuthDigestPreimage` binding account, payload and selected rule ids; policies attach to rules and panic on failure. OZ examples include a smart account factory with deterministic addresses and Ed25519 / WebAuthn verifier contracts.

## Skills
- stellar/stellar-dev-skill: Apache-2.0, default branch main, head 92434af940354a671979c17f89471ee24432dfab (2026-12-16). Skills: agentic-payments, assets, cross-chain, dapp, data, smart-contracts, standards, zk-proofs. skills.stellar.org shows `npx skills add https://github.com/stellar/stellar-dev-skill`; community skills on that page are not reviewed by SDF.
- `skills` CLI on npm: 1.11.0 (vercel-labs/skills).
- OpenZeppelin/openzeppelin-skills: AGPL-3.0, head f82d2d95880076cac83b8d3ee1bfe48defec0aff (2026-11-11); includes setup-stellar-contracts, upgrade-stellar-contracts, develop-secure-contracts.
- Trail of Bits (hub vendor copy): trailofbits/skills commit c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5, CC-BY-SA-4.0, verdict yellow, patched (P2), 4 skills with sha256 in `<hub>/vendor/SOURCES.lock.json`.
