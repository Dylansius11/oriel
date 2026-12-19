import type { Metadata } from "next";
import { BorrowForm } from "../../../../src/components/app/BorrowForm";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export const metadata: Metadata = {
  title: "Borrow",
  description:
    "Borrow USDC against tokenized fund shares in one CAP-71 signature while your shares remain in your own Oriel account.",
};

export default function AppBorrowPage() {
  const manifest = resolveArtManifest();
  return <BorrowForm manifest={manifest} />;
}
