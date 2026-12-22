"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { useWallet } from "../../lib/data/wallet-context";
import { FeatureHero } from "./FeatureHero";
import { HowItWorks } from "./HowItWorks";
import { RouteSection } from "./safeguards/RouteSection";

const PAY_STEPS = [
  { title: "Make your Route", body: "A Route is a small payment box on Stellar that only your wallet controls." },
  { title: "Pick who gets paid", body: "Add each payee with the most they can ever receive and an end date." },
  { title: "Money in helps your loan", body: "A share of what comes in is kept aside to pay your loan down." },
] as const;

/** Route on its own screen. Remounts when the wallet changes so no state crosses accounts. */
export function PayScreen({ manifest }: { manifest: ArtManifest }) {
  const { session } = useWallet();

  return (
    <div className="space-y-5">
      <FeatureHero
        manifest={manifest}
        art="A02"
        anchor="edge"
        compact={Boolean(session)}
        name="Pay"
        title="Send money only where you said."
        lead="You choose who can be paid and how much. The contract refuses anyone you did not add and anything over the limit."
      />
      <HowItWorks steps={PAY_STEPS} />
      <RouteSection key={session?.owner ?? "no-wallet"} />
    </div>
  );
}
