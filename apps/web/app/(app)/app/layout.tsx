import type { ReactNode } from "react";
import { AppFrame } from "../../../src/components/layout/AppFrame";
import { Providers } from "../../../src/components/layout/Providers";
import { resolveArtManifest } from "../../../src/lib/art-resolve";
import { AppSessionProvider } from "../../../src/lib/data/app-state";
import { buildServerFixtureSnapshot } from "../../../src/lib/data/server-snapshot";
import { WalletProvider } from "../../../src/lib/data/wallet-context";

export default async function AppGroupLayout({ children }: { children: ReactNode }) {
  const [manifest, initialSnapshot] = await Promise.all([
    Promise.resolve(resolveArtManifest()),
    buildServerFixtureSnapshot(),
  ]);

  return (
    <Providers>
      <AppSessionProvider initialSnapshot={initialSnapshot}>
        <WalletProvider>
          <AppFrame manifest={manifest}>{children}</AppFrame>
        </WalletProvider>
      </AppSessionProvider>
    </Providers>
  );
}
