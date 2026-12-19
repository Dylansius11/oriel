import { Suspense, type ReactNode } from "react";
import { AppFrame } from "../../../src/components/layout/AppFrame";
import { resolveArtManifest } from "../../../src/lib/art-resolve";
import { WalletProvider } from "../../../src/lib/data/wallet-context";

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  const manifest = resolveArtManifest();

  return (
    <WalletProvider>
      <Suspense fallback={null}>
        <AppFrame manifest={manifest}>{children}</AppFrame>
      </Suspense>
    </WalletProvider>
  );
}
