"use client";

import { FIXTURE_CONTRACTS, FIXTURE_NETWORK, FIXTURE_RECEIPTS, REAL_VS_SIMULATED } from "../../content/fixtures";
import { useFixtureManifest } from "../../lib/data/hooks";
import { contractExplorerUrl, txExplorerUrl } from "../../lib/explorer";
import { shortenHash } from "../../lib/format";
import { AddressPill } from "../ui/AddressPill";
import { Card } from "../ui/Card";
import { ExternalLinkIcon } from "../ui/Icons";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { StatusBadge } from "../ui/StatusBadge";

/**
 * SC-08 Proof page: Every contract ID, every testnet receipt beat, and the honest Real vs Simulated table.
 */
export function ProofTables() {
  const manifest = useFixtureManifest();

  const assets = [
    {
      label: `${manifest.assets.fundShare.code} (Simulated fund share SAC)`,
      contractId: manifest.assets.fundShare.contractId,
      issuer: manifest.assets.fundShare.issuer,
      note: "AUTH_REQUIRED · AUTH_REVOCABLE · AUTH_CLAWBACK_ENABLED",
    },
    {
      label: `${manifest.assets.usdc.code} (Simulated testnet USDC SAC)`,
      contractId: manifest.assets.usdc.contractId,
      issuer: manifest.assets.usdc.issuer,
      note: "Issued for 2,000,000 USDC demo pool liquidity",
    },
    {
      label: `${manifest.assets.lookalike.code} (Lookalike scam test token)`,
      contractId: manifest.assets.lookalike.contractId,
      issuer: manifest.assets.lookalike.issuer,
      note: "Same ticker, different issuer -> refused with UnknownIssuer (#300)",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Lead header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Judge verification dossier · Stellar Testnet Protocol {manifest.protocol}
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            Every claim, with its receipt
          </h2>
          <p className="mt-2 font-ledger text-[12px] text-muted">
            Commit {FIXTURE_NETWORK.gitCommit.slice(0, 10)} · Revision{" "}
            {FIXTURE_NETWORK.bindingRevision} · Deployed ledger #{FIXTURE_NETWORK.deploymentLedger}
          </p>
        </div>

        <StatusBadge status="active" label="12 testnet beats recorded" />
      </div>

      {/* Section 1: Deployed Contracts */}
      <section id="contracts" aria-labelledby="contracts-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="contracts-heading" className="font-editorial text-[26px] font-light text-ink">
            Deployed Soroban contracts
          </h3>
          <span className="font-ledger text-[12px] text-muted">
            Source: deployments/testnet.json
          </span>
        </div>

        <Card padded="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-hairline bg-paper/75 font-roman text-[10px] tracking-[0.18em] text-muted">
                  <th className="px-5 py-3 font-medium">Contract</th>
                  <th className="px-5 py-3 font-medium">Contract ID</th>
                  <th className="px-5 py-3 font-medium">Ledger</th>
                  <th className="px-5 py-3 font-medium">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {FIXTURE_CONTRACTS.map((c) => (
                  <tr key={c.key}>
                    <td className="px-5 py-4 font-medium text-ink">
                      {c.name}
                      <span className="block font-ledger text-[11px] font-normal text-muted">
                        WASM {c.wasmHash.slice(0, 12)}...
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <AddressPill
                        address={c.contractId}
                        explorerHref={contractExplorerUrl(c.contractId)}
                        head={8}
                        tail={6}
                      />
                    </td>
                    <td className="px-5 py-4 font-ledger text-ink-2">#{c.deployedLedger}</td>
                    <td className="px-5 py-4 text-[13px] text-ink-2 max-w-[38ch]">{c.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Token SAC contracts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {assets.map((asset) => (
            <Card key={asset.contractId} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-ink">{asset.label}</span>
                <SimulatedBadge />
              </div>
              <AddressPill
                address={asset.contractId}
                label="SAC"
                explorerHref={contractExplorerUrl(asset.contractId)}
              />
              <p className="text-[12px] text-muted">{asset.note}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Section 2: Recorded Testnet Receipts */}
      <section id="receipts" aria-labelledby="receipts-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="receipts-heading" className="font-editorial text-[26px] font-light text-ink">
            Demo story receipts (B01 to B10)
          </h3>
          <span className="font-ledger text-[12px] text-muted">
            Source: deployments/testnet-demo-receipts.json
          </span>
        </div>

        <Card padded="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-hairline bg-paper/75 font-roman text-[10px] tracking-[0.18em] text-muted">
                  <th className="px-5 py-3 font-medium">Beat</th>
                  <th className="px-5 py-3 font-medium">Event & summary</th>
                  <th className="px-5 py-3 font-medium">Outcome</th>
                  <th className="px-5 py-3 font-medium">Ledger</th>
                  <th className="px-5 py-3 font-medium text-right">Transaction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {FIXTURE_RECEIPTS.map((beat) => (
                  <tr key={beat.beatId}>
                    <td className="px-5 py-4 font-roman text-[11px] tracking-[0.18em] text-gilt-600 align-top">
                      {beat.beatId}
                      <span className="mt-1 block font-ledger text-[10px] text-muted">
                        {beat.screen} · {beat.feature}
                      </span>
                    </td>
                    <td className="px-5 py-4 align-top">
                      <p className="font-medium text-ink">{beat.label}</p>
                      <p className="mt-0.5 text-[13px] text-ink-2 max-w-[48ch]">{beat.summary}</p>
                    </td>
                    <td className="px-5 py-4 align-top">
                      <StatusBadge
                        status={beat.outcome === "REFUSED" ? "refused" : "active"}
                        label={
                          beat.outcome === "REFUSED"
                            ? `${beat.refusalName} (#${beat.refusalCode})`
                            : "Success"
                        }
                      />
                    </td>
                    <td className="px-5 py-4 font-ledger text-[13px] text-ink-2 align-top">
                      {beat.ledger ? `#${beat.ledger}` : "Simulation"}
                    </td>
                    <td className="px-5 py-4 font-ledger text-[12px] text-right align-top">
                      {beat.txHash ? (
                        <a
                          href={txExplorerUrl(beat.txHash)}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-cobalt hover:underline"
                        >
                          {shortenHash(beat.txHash, 7, 5)} <ExternalLinkIcon size={12} />
                        </a>
                      ) : (
                        <span className="text-muted">No hash (by design)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      {/* Section 3: Real vs Simulated table */}
      <section id="boundaries" aria-labelledby="boundaries-heading" className="space-y-4">
        <div>
          <h3 id="boundaries-heading" className="font-editorial text-[26px] font-light text-ink">
            Real vs simulated (honesty table)
          </h3>
          <p className="mt-1 text-[14px] text-ink-2">
            Identical in this UI, the README and docs/prd.md section 13.1. Testnet only. Not
            audited.
          </p>
        </div>

        <Card padded="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-hairline bg-paper/75 font-roman text-[10px] tracking-[0.18em] text-muted">
                  <th className="px-5 py-3 font-medium">Component</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {REAL_VS_SIMULATED.map((row) => (
                  <tr key={row.item}>
                    <td className="px-5 py-3.5 font-medium text-ink">{row.item}</td>
                    <td className="px-5 py-3.5">
                      {row.status === "Real on testnet" ? (
                        <StatusBadge status="active" label="Real on testnet" />
                      ) : (
                        <SimulatedBadge label="Simulated & labelled" />
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-[13px] text-ink-2">{row.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </div>
  );
}
