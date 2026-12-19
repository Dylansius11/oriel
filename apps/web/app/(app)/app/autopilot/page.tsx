import { AutopilotFrame } from "../../../../src/components/app/AutopilotFrame";
import { resolveArtManifest } from "../../../../src/lib/art-resolve";

export default function AppAutopilotPage() {
  const manifest = resolveArtManifest();
  return <AutopilotFrame manifest={manifest} />;
}
