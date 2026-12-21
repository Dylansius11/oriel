import type { Metadata } from "next";
import { PoolPanel } from "../../../../src/components/app/PoolPanel";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Earn",
  description:
    "Inspect live pool utilization, the 80% kink variable-rate curve, reserves, and USDC liquidity supply on Stellar testnet.",
};

export default function AppEarnPage() {
  const manifest = resolveArtManifest();
  return <PoolPanel manifest={manifest} />;
}
