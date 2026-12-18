# Third-party skill notices

This folder holds third-party agent skills that Oriel's builders use. Each skill keeps its upstream license. Provenance, hashes and restore steps are in `skills-lock.json` at the repo root and in `docs/technical/INTEGRATIONS.md`. Nothing in this folder is Oriel product code.

## stellar/stellar-dev-skill (Apache-2.0)

- Source: https://github.com/stellar/stellar-dev-skill at commit 92434af940354a671979c17f89471ee24432dfab (committed 2026-12-16).
- Skills: `smart-contracts`, `dapp`, `assets`, `data`, `standards`.
- License text: `LICENSE.stellar-dev-skill.Apache-2.0.txt` (copied unchanged from the upstream repo root).
- Modification: `standards/ecosystem.md` line 82 was changed. Upstream told the agent to fetch a remote skill file from an unpinned branch of a third-party repository and follow its routing table. That instruction was replaced by a note that remote files are not loaded automatically. Every other file is byte-identical to the upstream commit.
- `smart-contracts`, `dapp`, `assets`, `data` are restorable with `npx skills@1.11.0 install` (they are unmodified). `standards` is modified, so it is restored by local copy only (see the lock file).

## trailofbits/skills (CC-BY-SA-4.0)

- Source: https://github.com/trailofbits/skills at commit c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5 (committed 2026-12-10), paths `plugins/<name>/skills/<name>`.
- Skills: `audit-context-building`, `variant-analysis`, `fp-check`, `supply-chain-risk-auditor`.
- License text: `LICENSE.trailofbits.CC-BY-SA-4.0.txt` (Attribution-ShareAlike 4.0 International). Attribution: Trail of Bits. Share-alike applies to these skill files and to adaptations of them.
- Modifications: `audit-context-building/resources/ANALYSIS_FORMAT.md` had two zero-width spaces (U+200B) removed (agent hub patch P2). The skill files are stored with CRLF line endings by the agent hub copy; their content equals upstream once line endings are normalized. Plugin hooks, tests, slash commands and subagent definitions that exist upstream were not imported.
- No upstream endorsement is implied.

## Not installed

The OpenZeppelin skills (AGPL-3.0-only) were reviewed and not installed. The reasons are recorded in `docs/technical/INTEGRATIONS.md`.
