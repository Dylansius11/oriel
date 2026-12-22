"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { useWallet } from "../../lib/data/wallet-context";
import { FeatureHero } from "./FeatureHero";
import { RouteSection } from "./safeguards/RouteSection";

const PAY_STEPS = ["Make your Route", "Pick who gets paid", "Money in helps your loan"] as const;

/** Route on its own screen. Remounts when the wallet changes so no state crosses accounts. */
export function PayScreen({ manifest }: { manifest: ArtManifest }) {
  const { session } = useWallet();

  return (
    <div className="space-y-5">
      <FeatureHero
        manifest={manifest}
        art="A02"
        anchor="edge"
        title="Send money only where you said."
        lead="You choose who can be paid and how much. The contract refuses anyone you did not add and anything over the limit."
        steps={session ? undefined : PAY_STEPS}
      />
      <RouteSection key={session?.owner ?? "no-wallet"} />
    </div>
  );
}
