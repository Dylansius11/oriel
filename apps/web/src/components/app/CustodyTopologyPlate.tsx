"use client";

import { useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { shortenAddress } from "../../lib/format";
import { RegistrationFrame, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";

export interface CustodyTopologyPlateProps {
  manifest: ArtManifest;
  orielAddress: string;
  pledgedDisplay: string;
  loanAmountDisplay: string;
  loanAmountLabel?: string;
  hasOpenLoan: boolean;
  isForeclosed: boolean;
  ltvPercent: number;
  sharesLoading?: boolean;
  onTestLienRefusal: () => void;
  onSimulateMoveOut: () => void;
  onMoveInMore?: () => void;
  walletSharesHint?: string | null;
}

/**
 * Engraved Custody Ledger ("Account vs Pool"):
 * Shows self-custody directly by numbers and hairlines (zero icon-in-circle badges,
 * zero pill clutter). Clicking Move out while a lien is open triggers LienActive #100.
 */
export function CustodyTopologyPlate({
  orielAddress,
  pledgedDisplay,
  loanAmountDisplay,
  loanAmountLabel = "Debt",
  hasOpenLoan,
  isForeclosed,
  ltvPercent,
  sharesLoading = false,
  onTestLienRefusal,
  onSimulateMoveOut,
  onMoveInMore,
  walletSharesHint,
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
    <RegistrationFrame
      surface="vellum"
      className="flex flex-col justify-between gap-5"
      aria-label="Collateral custody"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <span className="font-mono-label text-muted">CUSTODY</span>
          <h2 className="mt-1 font-display text-[24px] leading-tight text-ink">
            Shares stay in your account
          </h2>
        </div>
        <span className="font-mono text-[11px] text-muted tabular-nums">
          {shortenAddress(orielAddress, 6, 4)}
        </span>
      </div>

      {/* Hairline-divided 2-column comparison (no nested rounded bubbles) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline">
        <div
          key={recoilKey}
          className={cn(
            "p-4 space-y-2.5 transition-colors duration-[var(--d-fast)]",
            hasOpenLoan && ltvPercent >= 90
              ? "bg-danger-fill/35"
              : hasOpenLoan
                ? "bg-paper"
                : "bg-ok-fill/25",
            recoilKey > 0 && "animate-lock-recoil",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink">
              Your Oriel account
            </span>
            <span
              className={cn(
                "font-mono text-[10.5px] font-medium uppercase tracking-[0.06em]",
                hasOpenLoan
                  ? ltvPercent >= 90
                    ? "text-danger"
                    : "text-gilt-600"
                  : "text-ok",
              )}
            >
              {hasOpenLoan ? "Lien active" : "Unlocked"}
            </span>
          </div>

          <div className="font-display-num text-[32px] leading-none text-ink">
            {sharesLoading ? (
              <span
                aria-hidden="true"
                className="inline-block h-8 w-36 rounded-[var(--r-xs)] bg-paper-2 border border-hairline/70 animate-pulse"
              />
            ) : (
              pledgedDisplay
            )}
          </div>
          <span className="block font-mono text-[11px] text-muted">
            {isForeclosed
              ? "test ORSH residual"
              : hasOpenLoan
                ? "test ORSH pledged"
                : "test ORSH unpledged"}
          </span>
        </div>

        <div className="p-4 space-y-2.5 bg-vellum">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
              Lending pool
            </span>
            <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-ok">
              0 shares held
            </span>
          </div>

          <div className="font-display-num text-[32px] leading-none text-muted">
            0
          </div>
          <span className="block font-mono text-[11px] text-muted tabular-nums">
            {loanAmountLabel} {loanAmountDisplay} USDC
          </span>
        </div>
      </div>

      {blockedVisible && hasOpenLoan && (
        <div className="border border-oxblood/40 bg-danger-fill/55 px-3.5 py-2.5 flex items-center justify-between gap-3 animate-receipt-print">
          <WaxSeal label="Refused" code="LienActive #100" tone="oxblood" size="sm" />
          <span className="font-mono text-[11px] text-ink tabular-nums">
            {pledgedDisplay} ORSH intact
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-hairline">
        <span className="font-mono text-[11px] text-muted">
          {walletSharesHint
            ? walletSharesHint
            : hasOpenLoan
              ? "Transfers blocked while lien is active"
              : "Lien cleared"}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {onMoveInMore && (
            <Button variant="secondary" size="sm" onClick={onMoveInMore}>
              Move shares in
            </Button>
          )}
          <Button
            variant={hasOpenLoan ? "secondary" : "primary"}
            size="sm"
            onClick={handleAction}
          >
            {hasOpenLoan ? "Try move out" : "Withdraw shares"}
          </Button>
        </div>
      </div>
    </RegistrationFrame>
  );
}
