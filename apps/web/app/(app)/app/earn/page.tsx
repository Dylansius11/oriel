import type { Metadata } from "next";
import { EarnStrategies } from "../../../../src/components/app/EarnStrategies";
import { PoolPanel } from "../../../../src/components/app/PoolPanel";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Earn",
  description:
    "Lend USDC to the pool or set strategy limits for idle USDC on Stellar testnet.",
};

export default function AppEarnPage() {
  const manifest = resolveArtManifest();
  return (
    <div className="space-y-6">
      <PoolPanel manifest={manifest} />
      <EarnStrategies />
    </div>
  );
}
