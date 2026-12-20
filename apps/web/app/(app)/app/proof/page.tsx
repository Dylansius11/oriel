import type { Metadata } from "next";
import { ProofTables } from "../../../../src/components/app/ProofTables";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Proof",
  description:
    "Verify every Oriel claim on Stellar testnet: contract IDs, all 12 demo beat receipts, and the real vs. simulated boundary.",
};

export default function AppProofPage() {
  const manifest = resolveArtManifest();
  return <ProofTables manifest={manifest} />;
}
