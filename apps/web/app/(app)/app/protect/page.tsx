import type { Metadata } from "next";
import { ProtectScreen } from "../../../../src/components/app/ProtectScreen";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Protect",
  description:
    "Arm automatic repayment and a Guardian waiting period for your Oriel account on Stellar testnet.",
};

export default function AppProtectPage() {
  return <ProtectScreen manifest={resolveArtManifest()} />;
}
