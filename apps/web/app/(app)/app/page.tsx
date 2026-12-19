import type { Metadata } from "next";
import { VaultScreen } from "../../../src/components/app/VaultScreen";
import { resolveArtManifest } from "../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Vault",
  description:
    "Inspect your deterministic Oriel smart account, pledged fund shares, LTV astrolabe health instrument, ledger receipts, and on-chain refusal proofs.",
};

export default function VaultPage() {
  const manifest = resolveArtManifest();
  return <VaultScreen manifest={manifest} />;
}
