import type { Metadata } from "next";
import { PayScreen } from "../../../../src/components/app/PayScreen";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Pay",
  description:
    "Your own Route on Stellar testnet: incoming USDC repays your loan, outgoing USDC reaches only payees you allowed.",
};

export default function AppPayPage() {
  return <PayScreen manifest={resolveArtManifest()} />;
}
