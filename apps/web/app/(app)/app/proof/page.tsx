import type { Metadata } from "next";
import { ProofTables } from "../../../../src/components/app/ProofTables";
import { ContractChecks } from "../../../../src/components/app/safeguards/ContractChecks";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Proof",
  description:
    "Try Oriel's on-chain rules and verify every claim on Stellar testnet: contract IDs, demo beat receipts, and the real vs. simulated boundary.",
};

export default function AppProofPage() {
  const manifest = resolveArtManifest();
  return (
    <div className="space-y-10">
      <ContractChecks manifest={manifest} />
      <ProofTables manifest={manifest} />
    </div>
  );
}
