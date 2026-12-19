# Oriel: agent map

Self-custody finance protocol for tokenized fund shares: every asset stays yours.

Any agent working in this repository reads `CLAUDE.md` first. It holds the read order, ownership lanes, commit rules, skills and safety limits. This file only carries the hub settings and the shortest possible map.

## Hub settings

These lines are read by the `/hub` router (`hub-router/references/project-config.md`). Keep them outside any generated block.

mode: hack
max_agents: 3
generators: gpt-image

## Map

| Need | Go to |
| --- | --- |
| Operating rules, read order, lanes | `CLAUDE.md` |
| What we build and why | `docs/prd.md` |
| Event rules, deadline, submission package | `docs/HACKATHON.md` |
| Who does what next | `docs/BUILD-PLAN.md` |
| Decisions and blockers | `docs/OPEN-DECISIONS.md` |
| System design, contracts, setup | `docs/technical/` |
| Research evidence | `docs/research/FINDINGS.md` |

## Two lanes, one owner per path

- **Dylan** (product, frontend, wiring): `docs/prd.md`, `docs/HACKATHON.md`, `docs/research/`, `apps/web/`, `packages/sdk/`.
- **Bagas** (contracts, backend): `contracts/`, `scripts/`, `deployments/`, `packages/contracts-client/`, `docs/technical/SMART-CONTRACT.md`.
- Shared paths and the interface handshake between lanes are defined in `docs/BUILD-PLAN.md`.

Never commit secrets, private keys, `.env` files, `scratch/` or `.claude/skills/`. Testnet only. Never sign, spend, deploy, post or push without the owner's explicit approval.

## Partner updates (`UPDATES.md`)

When Dylan says "update", the lead regenerates root `UPDATES.md` (git-ignored, never committed) from `git log`, `docs/BUILD-PLAN.md` and `docs/OPEN-DECISIONS.md`. It ends with one WhatsApp-ready block for Bagas in casual Indonesian ("gw/lu"): `*bold*` headings, `•` bullets, no tables, no links to local files. Sections in order: ✅ Udah kelar, 🔨 Lagi dikerjain, 🙏 Butuh dari lu, ⚠️ Catatan, ➡️ Next. Facts only, with commit ids where useful.
