import type { Metadata } from "next";
import { SafeguardsScreen } from "../../../../src/components/app/safeguards/SafeguardsScreen";

export const metadata: Metadata = {
  title: "Safeguards",
  description:
    "Try to break Oriel's on-chain rules on Stellar testnet: Touchstone price checks, 24-hour Clawback Clock, Guardian USDC delay, and recorded Route and Zenex proofs.",
};

export default function AppSafeguardsPage() {
  return <SafeguardsScreen />;
}
