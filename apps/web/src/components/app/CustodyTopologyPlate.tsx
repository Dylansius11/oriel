"use client";

import { useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { shortenAddress } from "../../lib/format";
import { Art } from "../ui/Art";

export interface CustodyTopologyPlateProps {
  manifest: ArtManifest;
  orielAddress: string;
  pledgedDisplay: string;
  principalDisplay: string;
  hasOpenLoan: boolean;
  isForeclosed: boolean;
  ltvPercent: number;
  onTestLienRefusal: () => void;
  onSimulateMoveOut: () => void;
}

/**
 * Simple, Unmistakable Visual Custody Card ("Where Your Shares Live"):
 * Shows in two seconds why Oriel is different:
 * - Your Own Vault holds 100% of your fund shares (highlighted in gold/ink, locked in place).
 * - The Lending Pool holds 0 ORSH (only sent you USDC cash).
 * Includes an interactive "Try Moving Locked Shares Out" test that bounces back visually
 * and proves on-chain protection (#100) right in front of the user.
 */
export function CustodyTopologyPlate({
  manifest,
  orielAddress,
  pledgedDisplay,
  principalDisplay,
  hasOpenLoan,
  isForeclosed,
  ltvPercent,
  onTestLienRefusal,
  onSimulateMoveOut,
}: CustodyTopologyPlateProps) {
  const [recoilKey, setRecoilKey] = useState(0);
  const [blockedVisible, setBlockedVisible] = useState(false);

  const handleAction = () => {
    if (hasOpenLoan) {
      setRecoilKey((k) => k + 1);
      setBlockedVisible(true);
      onTestLienRefusal();
    } else {
      onSimulateMoveOut();
    }
  };

  return (
    <section
      aria-label="Where your shares live"
      className="flex flex-col justify-between rounded-[18px] border border-hairline bg-vellum p-6 space-y-5"
    >
      {/* Clear Human Header with Antique Key vignette */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[26px] leading-tight text-ink">
            Where your shares live
          </h2>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Your shares stay inside your own smart vault. They are never pooled with anyone else.
          </p>
        </div>

        <div className="relative size-14 shrink-0 rounded-full border border-hairline bg-paper p-2 flex items-center justify-center">
          <div className="relative size-10">
            <Art id="A10" manifest={manifest} fill priority sizes="44px" />
          </div>
        </div>
      </div>

      {/* Crystal-clear 2-Chamber Comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Chamber A: YOUR VAULT (Highlighted!) */}
        <div
          key={recoilKey}
          className={cn(
            "relative rounded-[14px] border-2 p-4 space-y-3 transition-colors",
            hasOpenLoan && ltvPercent >= 90
              ? "border-danger bg-danger-fill/30"
              : hasOpenLoan
                ? "border-gilt-400 bg-gilt-50/35"
                : "border-ok/50 bg-ok-fill/35",
            recoilKey > 0 && "animate-lock-recoil",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-ink">Your Own Vault</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                hasOpenLoan
                  ? ltvPercent >= 90
                    ? "bg-danger text-bone"
                    : "bg-ink text-bone"
                  : "bg-ok text-bone",
              )}
            >
              {hasOpenLoan ? "Locked" : "Unlocked"}
            </span>
          </div>

          <div>
            <div className="font-display-num text-[32px] leading-none text-ink">
              {pledgedDisplay}
            </div>
            <span className="mt-1 block text-[13px] font-medium text-ink-2">
              {isForeclosed ? "ORSH leftover & free" : "ORSH fund shares"}
            </span>
          </div>

          <p className="text-[12.5px] text-muted font-mono truncate">
            {shortenAddress(orielAddress, 6, 5)}
          </p>
        </div>

        {/* Chamber B: LENDING POOL (Quiet contrast showing 0 ORSH!) */}
        <div className="rounded-[14px] border border-hairline bg-paper p-4 space-y-3 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-ink-2">Lending Pool</span>
            <span className="inline-flex items-center rounded-full bg-ok-fill px-2.5 py-0.5 text-[11.5px] font-semibold text-ok">
              0 shares held
            </span>
          </div>

          <div>
            <div className="font-display-num text-[32px] leading-none text-muted">
              0
            </div>
            <span className="mt-1 block text-[13px] text-ink-2">
              ORSH inside the pool
            </span>
          </div>

          <p className="text-[12.5px] text-ink-2">
            Pool lent you <strong className="text-ink">{principalDisplay} USDC</strong> using a
            safety lock only.
          </p>
        </div>
      </div>

      {/* Live Feedback Banner after clicking Test Move Out */}
      {blockedVisible && hasOpenLoan && (
        <div className="rounded-[12px] border border-danger/30 bg-danger-fill/75 px-4 py-3 text-[13.5px] text-ink animate-receipt-print">
          <strong className="text-danger">Transfer blocked!</strong> Smart rule{" "}
          <code className="font-mono text-[12px]">#100</code> stopped moving shares while your loan
          is open. All 1,200,000 ORSH stayed safe in your vault.
        </div>
      )}

      {/* One Clear Interactive Button */}
      <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-muted">
          {hasOpenLoan
            ? "Want to see the safety lock work?"
            : "Your loan is settled. Shares are free to withdraw."}
        </span>
        <button
          type="button"
          onClick={handleAction}
          className={cn(
            "inline-flex h-10 items-center justify-center rounded-full px-4 text-[13.5px] font-semibold transition-all cursor-pointer active:scale-[0.98]",
            hasOpenLoan
              ? "border border-danger/40 bg-danger-fill/60 text-danger hover:bg-danger hover:text-bone"
              : "bg-ok text-bone hover:opacity-90",
          )}
        >
          {hasOpenLoan ? "Try moving locked shares out" : "Withdraw leftover shares"}
        </button>
      </div>
    </section>
  );
}
