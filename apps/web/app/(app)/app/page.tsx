import { AccountView } from "../../../src/components/app/AccountView";
import { resolveArtManifest } from "../../../src/lib/art-resolve";

export default function AppAccountPage() {
  const manifest = resolveArtManifest();
  return <AccountView manifest={manifest} />;
}
