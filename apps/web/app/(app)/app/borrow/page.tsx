import { BorrowForm } from "../../../../src/components/app/BorrowForm";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export default function AppBorrowPage() {
  const manifest = resolveArtManifest();
  return <BorrowForm manifest={manifest} />;
}
