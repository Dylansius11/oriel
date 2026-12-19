"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { type ConnectSheetState, useWallet } from "../../lib/data/wallet-context";
import { shortenAddress } from "../../lib/format";
import { OrielMark } from "../brand/OrielMark";
import { Button } from "../ui/Button";
import { TestnetChip } from "../ui/Chip";
import { ExternalLinkIcon, RefreshIcon, ShieldIcon, TriangleAlertIcon } from "../ui/Icons";
import { Sheet } from "../ui/Sheet";
import { StatusBadge } from "../ui/StatusBadge";

const INSTALL_URLS: Record<string, string> = {
  varial: "https://www.freighter.app/",
  xbull: "https://xbull.app/",
  albedo: "https://albedo.link/",
  lobstr: "https://lobstr.co/",
};

/**
 * Custom Oriel Connect Sheet (D-15):
 * Uses @oriel/sdk/wallet adapter dynamically on client only.
 * Freighter first with "Recommended" + "Signs Oriel actions" tags;
 * xBull, Albedo, Lobstr listed with honest view-only note.
 * Supports dev ?connect=idle|connecting|rejected|wrong-network query for state inspection.
 */
export function ConnectSheet() {
  const {
    wallets,
    loadingWallets,
    session,
    derivedOrielAddress,
    sheetOpen,
    sheetState,
    connectingId,
    errorMessage,
    openSheet,
    closeSheet,
    connectWallet,
    connectFixtureDemo,
    disconnectWallet,
    recheckNetwork,
    simulateSheetState,
  } = useWallet();

  const searchParams = useSearchParams();
  const devConnect = searchParams.get("connect") as ConnectSheetState | null;

  useEffect(() => {
    if (
      devConnect === "idle" ||
      devConnect === "connecting" ||
      devConnect === "rejected" ||
      devConnect === "wrong-network"
    ) {
      openSheet();
      simulateSheetState(devConnect);
    }
  }, [devConnect, openSheet, simulateSheetState]);

  return (
    <Sheet
      open={sheetOpen}
      onClose={closeSheet}
      title="Connect a Stellar wallet"
      subtitle="Oriel never holds your keys."
      headerExtra={
        <div className="mb-3 flex items-center gap-2.5">
          <OrielMark size={24} tone="ink" />
          <TestnetChip />
        </div>
      }
    >
      {/* Connected summary */}
      {session && sheetState === "connected" && (
        <div className="mb-6 rounded-[var(--r-md)] border border-ok/30 bg-ok-fill/40 p-4">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge status="active" label="Connected" />
            <span className="font-ledger text-[11px] text-ink-2">Stellar Testnet</span>
          </div>
          <p className="mt-3 font-ledger text-[13px] text-ink">
            Wallet: {shortenAddress(session.owner, 8, 6)}
          </p>
          {derivedOrielAddress && (
            <p className="mt-1 font-ledger text-[12px] text-ink-2">
              Oriel account: {shortenAddress(derivedOrielAddress, 8, 6)}
            </p>
          )}
          <div className="mt-4 flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={disconnectWallet}>
              Disconnect
            </Button>
          </div>
        </div>
      )}

      {/* Wrong network guard card */}
      {sheetState === "wrong-network" && (
        <div
          role="alert"
          className="mb-5 rounded-[var(--r-md)] border border-warn/45 bg-warn-fill/65 p-4 text-ink"
        >
          <div className="flex items-center gap-2 text-warn font-medium text-[14px]">
            <TriangleAlertIcon size={16} />
            <span>Switch Freighter to Testnet</span>
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
            Your wallet is currently on Stellar Mainnet. Oriel runs on Testnet Protocol 30 only.
            Open Freighter settings, switch network to Testnet, then re-check.
          </p>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={recheckNetwork}>
              <RefreshIcon size={14} /> Re-check network
            </Button>
            <Button variant="ghost" size="sm" onClick={connectFixtureDemo}>
              Use fixture wallet
            </Button>
          </div>
        </div>
      )}

      {/* Rejected inline message */}
      {sheetState === "rejected" && (
        <div
          role="alert"
          className="mb-5 rounded-[var(--r-md)] border border-danger/35 bg-danger-fill/55 p-4 text-ink"
        >
          <p className="text-[13px] font-medium text-danger">Connection declined</p>
          <p className="mt-1 text-[13px] text-ink-2">
            {errorMessage ?? "The wallet request was cancelled. You can retry whenever ready."}
          </p>
          <div className="mt-3">
            <Button variant="ghost" size="sm" onClick={() => simulateSheetState("idle")}>
              Try again
            </Button>
          </div>
        </div>
      )}

      {/* Wallet list */}
      <div className="space-y-3">
        {loadingWallets && wallets.length === 0 ? (
          <div className="rounded-[var(--r-md)] border border-hairline bg-paper p-4 text-[13px] text-muted">
            Detecting Stellar wallets...
          </div>
        ) : (
          wallets.map((wallet) => {
            const isFreighter = wallet.canSignAuthEntry;
            const displayName = wallet.id === "varial" ? "Freighter" : wallet.name;
            const isBusy = connectingId === wallet.id;
            const installUrl = INSTALL_URLS[wallet.id] ?? "https://www.freighter.app/";

            return (
              <div
                key={wallet.id}
                className={`rounded-[var(--r-md)] border p-4 transition-colors ${
                  isFreighter
                    ? "border-gilt-600/45 bg-paper shadow-[var(--shadow-card)]"
                    : "border-hairline bg-paper/60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-medium text-ink">{displayName}</span>
                      {isFreighter && (
                        <>
                          <span className="rounded-[var(--r-xs)] bg-ink px-2 py-0.5 font-ledger text-[10px] uppercase tracking-[0.08em] text-bone">
                            Recommended
                          </span>
                          <span className="rounded-[var(--r-xs)] border border-ok/30 bg-ok-fill px-2 py-0.5 text-[11px] font-medium text-ok">
                            Signs Oriel actions
                          </span>
                        </>
                      )}
                    </div>

                    <p className="mt-1.5 text-[13px] leading-snug text-ink-2">
                      {isFreighter
                        ? "Supports CAP-71 delegated authorization (signAuthEntry) for Oriel smart accounts."
                        : "Can connect and view. Cannot yet authorize Oriel account actions."}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {wallet.installed ? (
                      <Button
                        variant={isFreighter ? "primary" : "ghost"}
                        size="sm"
                        loading={isBusy}
                        onClick={() => connectWallet(wallet.id)}
                      >
                        {isBusy ? "Connecting" : "Connect"}
                      </Button>
                    ) : (
                      <Button
                        variant={isFreighter ? "primary" : "ghost"}
                        size="sm"
                        href={installUrl}
                        external
                      >
                        Install <ExternalLinkIcon size={13} />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Fixture preview shortcut for judges without Freighter */}
      <div className="mt-6 rounded-[var(--r-md)] border border-hairline bg-paper-2/60 p-4">
        <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
          <ShieldIcon size={15} className="text-gilt-600" />
          <span>Reviewing without a browser wallet?</span>
        </div>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
          Load Alice&apos;s recorded testnet session in labelled fixture mode to inspect every
          screen and receipt.
        </p>
        <div className="mt-3">
          <Button variant="ghost" size="sm" onClick={connectFixtureDemo} className="w-full">
            Continue with Alice (fixture mode)
          </Button>
        </div>
      </div>

      {/* Subtle footer note */}
      <p className="mt-5 text-[12px] leading-relaxed text-muted">
        Network: Stellar Testnet Protocol 30. Connecting grants read access to your G-address only;
        every write requires an explicit wallet signature.
      </p>
    </Sheet>
  );
}
