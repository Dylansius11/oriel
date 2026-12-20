"use client";

import { useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { shortenAddress } from "../../lib/format";
import { WaxSeal } from "../engraving";
import { Art } from "../ui/Art";
import { Odometer } from "../ui/Odometer";

export interface CustodyTopologyPlateProps {
  manifest: ArtManifest;
  orielAddress: string;
  fundIssuerShort: string;
  pledgedDisplay: string;
  collateralUsdDisplay: string;
  principalDisplay: string;
  hasOpenLoan: boolean;
  isForeclosed: boolean;
  ltvPercent: number;
  onTestLienRefusal: () => void;
  onSimulateMoveOut: () => void;
}

/**
 * Bespoke Oriel Instrument #1: Interactive 3-Chamber Self-Custody Topology Plate.
 * Visually proves the entire Oriel architecture in two seconds:
 * [Chamber 1: Your Signer Wallet + Antique Key A10]
 *    -- CAP-71 1-Sig -->
 * [Chamber 2: Your Oriel Smart Account + Animated Engraved Lien Ring + plate-vault A17]
 *    <-- USDC Credit Flow / X 0 ORSH TO POOL Barrier -->
 * [Chamber 3: Variable-Rate Lending Pool]
 *
 * Includes a live tactile "Test Move Out (#100)" wall trigger that fires a physical
 * recoil animation against the locked Lien Ring and stamps LIENACTIVE #100 REFUSED.
 */
export function CustodyTopologyPlate({
  manifest,
  orielAddress,
  fundIssuerShort,
  pledgedDisplay,
  collateralUsdDisplay,
  principalDisplay,
  hasOpenLoan,
  isForeclosed,
  ltvPercent,
  onTestLienRefusal,
  onSimulateMoveOut,
}: CustodyTopologyPlateProps) {
  const [recoilKey, setRecoilKey] = useState(0);
  const [blockedStampVisible, setBlockedStampVisible] = useState(false);

  const ringStroke = !hasOpenLoan
    ? "var(--ok)"
    : ltvPercent >= 90
      ? "var(--oxblood)"
      : ltvPercent >= 87
        ? "var(--ochre-text)"
        : "var(--gilt-600)";

  const ringToneText = !hasOpenLoan
    ? "text-ok"
    : ltvPercent >= 90
      ? "text-oxblood"
      : ltvPercent >= 87
        ? "text-ochre-text"
        : "text-gilt-600";

  const handleGateAction = () => {
    if (hasOpenLoan) {
      setRecoilKey((k) => k + 1);
      setBlockedStampVisible(true);
      onTestLienRefusal();
    } else {
      onSimulateMoveOut();
    }
  };

  return (
    <div className="relative overflow-hidden border-b border-hairline bg-vellum">
      {/* Subtle architectural plate-vault oil inlay spanning the backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden lg:block absolute inset-0 opacity-[0.11]"
        style={{
          maskImage:
            "radial-gradient(ellipse 68% 85% at 50% 48%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 60%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 68% 85% at 50% 48%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 60%, transparent 100%)",
        }}
      >
        <Art id="A17" manifest={manifest} fill sizes="65vw" />
      </div>

      {/* Top schematic ledger header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-hairline/80 bg-paper/70 px-5 lg:px-7 py-3">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
            SELF-CUSTODY TOPOLOGY
          </span>
          <span aria-hidden="true" className="text-hairline">|</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
            0 SHARES EVER LEAVE YOUR ACCOUNT
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
            ISSUER PINNED {fundIssuerShort}
          </span>
        </div>
      </div>

      {/* 3-Chamber Interactive Architectural Stage (3-col horizontal on 2xl+, balanced hero+2-col on md..xl, stacked on mobile) */}
      <div className="relative z-10 px-5 lg:px-7 py-5 lg:py-6">
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-[minmax(195px,1fr)_auto_minmax(340px,1.6fr)_auto_minmax(195px,1fr)] items-stretch gap-3.5 2xl:gap-0">
          {/* CHAMBER 1: OWNER SIGNER WALLET */}
          <div className="order-2 2xl:order-1 flex flex-col justify-between border border-hairline bg-paper/92 p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline/80">
              <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-muted">
                01 . YOUR WALLET
              </span>
              <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-ok">
                OWNER KEY
              </span>
            </div>

            <div className="my-3.5 flex items-center gap-3.5">
              <div className="relative size-14 shrink-0 rounded-full border border-hairline bg-vellum p-1.5 flex items-center justify-center shadow-[var(--shadow-layer)]">
                <div className="relative size-11">
                  <Art id="A10" manifest={manifest} fill priority sizes="48px" />
                </div>
              </div>
              <div className="min-w-0">
                <p className="font-serif text-[18px] leading-tight text-ink">
                  Sole Key Authority
                </p>
                <p className="mt-1 font-mono text-[10px] text-ink-2 leading-snug">
                  1 CAP-71 signature authorizes lien in place.
                </p>
              </div>
            </div>

            <div className="border-t border-hairline/80 pt-2.5 flex items-center justify-between gap-2 font-mono text-[9px] text-muted uppercase tracking-[0.07em]">
              <span>FREIGHTER SIGNER</span>
              <span className="text-ink">NON-CUSTODIAL</span>
            </div>
          </div>

          {/* CONDUIT 1 -> 2 (2xl horizontal connector) */}
          <div className="hidden 2xl:flex 2xl:order-2 flex-col items-center justify-center px-2.5">
            <div className="flex flex-col items-center gap-1.5 w-[72px]">
              <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-muted text-center">
                CAP-71 AUTH
              </span>
              <svg viewBox="0 0 72 16" className="w-full h-4 overflow-visible" aria-hidden="true">
                <line
                  x1="2"
                  y1="8"
                  x2="64"
                  y2="8"
                  stroke="var(--ink)"
                  strokeOpacity="0.45"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                  className="animate-conduit-flow"
                />
                <path
                  d="M60 4L68 8L60 12"
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-gilt-600">
                1 SIG
              </span>
            </div>
          </div>

          {/* CHAMBER 2 (CENTER HERO): YOUR ORIEL SMART ACCOUNT + ANIMATED LIEN RING */}
          <div
            key={recoilKey}
            className={cn(
              "order-1 md:col-span-2 2xl:col-span-1 2xl:order-3 relative flex flex-col justify-between border bg-vellum/96 p-5 shadow-[var(--shadow-layer)] transition-colors duration-300 min-w-0",
              hasOpenLoan && ltvPercent >= 90
                ? "border-oxblood"
                : hasOpenLoan && ltvPercent >= 87
                  ? "border-ochre-text"
                  : "border-ink/45",
              recoilKey > 0 && "animate-lock-recoil",
            )}
          >
            {/* Corner registration hairlines */}
            <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-1.5 size-2 border-t border-l border-gilt-600/60" />
            <span aria-hidden="true" className="pointer-events-none absolute top-1.5 right-1.5 size-2 border-t border-r border-gilt-600/60" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 size-2 border-b border-l border-gilt-600/60" />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 size-2 border-b border-r border-gilt-600/60" />

            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
              <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-ink">
                02 . YOUR ORIEL SMART ACCOUNT
              </span>
              <span className="font-mono text-[10px] text-ink-2 tabular-nums">
                {shortenAddress(orielAddress, 6, 5)}
              </span>
            </div>

            {/* Central Engraved Astronomical Lien Ring enclosing the ORSH holdings */}
            <div className="relative my-4 flex flex-col sm:flex-row items-center gap-4">
              {/* Engraved Concentric SVG Lien Ring */}
              <div className="relative size-[112px] shrink-0 flex items-center justify-center">
                <svg
                  viewBox="0 0 140 140"
                  className="absolute inset-0 size-full overflow-visible"
                  aria-hidden="true"
                >
                  {/* Impact flash halo when Test Move Out #100 is clicked */}
                  {recoilKey > 0 && (
                    <circle
                      cx="70"
                      cy="70"
                      r="56"
                      fill="none"
                      stroke="var(--oxblood)"
                      strokeWidth="3"
                      className="animate-ring-flash"
                    />
                  )}

                  {/* Outer slow-orbiting engraved filigree ring */}
                  <g className={hasOpenLoan ? "animate-oriel-orbit" : undefined}>
                    <circle
                      cx="70"
                      cy="70"
                      r="62"
                      fill="none"
                      stroke={ringStroke}
                      strokeWidth="1"
                      strokeOpacity="0.45"
                      strokeDasharray={hasOpenLoan ? "5 4" : "2 6"}
                    />
                    {Array.from({ length: 12 }, (_, idx) => {
                      const deg = idx * 30;
                      const rad = (deg * Math.PI) / 180;
                      const x1 = 70 + 57 * Math.cos(rad);
                      const y1 = 70 + 57 * Math.sin(rad);
                      const x2 = 70 + 65 * Math.cos(rad);
                      const y2 = 70 + 65 * Math.sin(rad);
                      return (
                        <line
                          key={deg}
                          x1={x1.toFixed(1)}
                          y1={y1.toFixed(1)}
                          x2={x2.toFixed(1)}
                          y2={y2.toFixed(1)}
                          stroke={ringStroke}
                          strokeOpacity="0.55"
                          strokeWidth="1"
                        />
                      );
                    })}
                  </g>

                  {/* Primary Lien Seal Ring (closed solid when locked, open broken arc when cleared) */}
                  <circle
                    cx="70"
                    cy="70"
                    r="50"
                    fill="var(--paper)"
                    fillOpacity="0.88"
                    stroke={ringStroke}
                    strokeWidth={hasOpenLoan ? "3" : "2"}
                    strokeDasharray={hasOpenLoan ? undefined : "18 10"}
                    className="transition-colors duration-300"
                  />
                </svg>

                <div className="relative z-10 flex flex-col items-center text-center px-2">
                  {/* Lock / Unlock engraved icon */}
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    className={cn("mb-1", ringToneText)}
                  >
                    <rect x="4.5" y="9" width="11" height="8" rx="1.5" />
                    {hasOpenLoan ? (
                      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" strokeLinecap="round" />
                    ) : (
                      <path d="M7 9V6.5a3 3 0 0 1 5.6-1.4" strokeLinecap="round" />
                    )}
                  </svg>
                  <span className={cn("font-mono text-[9px] font-medium uppercase tracking-[0.09em]", ringToneText)}>
                    {hasOpenLoan ? "LIEN SEALED" : "LIEN OPEN"}
                  </span>
                  <span className="font-mono text-[8.5px] text-muted mt-0.5">
                    __check_auth
                  </span>
                </div>
              </div>

              {/* Dominant Self-Custodied Share Numeral (strictly 1 H1 on Vault page) */}
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
                  {isForeclosed
                    ? "RESIDUAL SELF-CUSTODIED SHARES"
                    : "LOCKED IN PLACE (YOUR CUSTODY)"}
                </span>
                <h1 className="mt-1 flex flex-wrap items-baseline justify-center sm:justify-start gap-x-2">
                  <Odometer
                    value={pledgedDisplay}
                    triggerOnView={false}
                    className="font-display-num text-[clamp(30px,2.1vw,40px)] leading-none text-ink"
                  />
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                    ORSH
                  </span>
                </h1>
                <p className="mt-1.5 font-mono text-[11.5px] text-ink-2 tabular-nums">
                  {collateralUsdDisplay} NAV .{" "}
                  <span className="text-sim">Simulated fund share</span>
                </p>

                {/* Live tactile refusal stamp when triggered */}
                {blockedStampVisible && hasOpenLoan && (
                  <div className="mt-2.5 inline-flex items-center gap-2 border border-oxblood/45 bg-danger-fill/80 px-2.5 py-1 animate-receipt-print">
                    <WaxSeal label="LienActive" code="#100" tone="oxblood" size="sm" />
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-oxblood">
                      100k ORSH transfer bounced back
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Gate Footer right on the Vault Wall */}
            <div className="border-t border-hairline pt-3 flex flex-wrap items-center justify-between gap-2.5">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.07em] text-muted">
                {hasOpenLoan
                  ? "Transfers blocked until debt = 0"
                  : "Unrestricted . ready to withdraw"}
              </span>
              <button
                type="button"
                onClick={handleGateAction}
                className={cn(
                  "px-3 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] border transition-colors cursor-pointer active:scale-[0.98]",
                  hasOpenLoan
                    ? "border-oxblood/50 bg-danger-fill/55 text-oxblood hover:bg-oxblood hover:text-bone"
                    : "border-ok/50 bg-ok-fill/60 text-ok hover:bg-ok hover:text-bone",
                )}
              >
                {hasOpenLoan ? "Test Move Out (#100)" : "Withdraw residual ORSH"}
              </button>
            </div>
          </div>

          {/* DUAL CONDUIT 2 <-> 3 (2xl horizontal connector) */}
          <div className="hidden 2xl:flex 2xl:order-4 flex-col items-center justify-center gap-3 px-2.5">
            <div className="flex flex-col items-center gap-3 w-[90px]">
              {/* Top Conduit: USDC flows from Pool to Borrower */}
              <div className="w-full flex flex-col items-center gap-1">
                <span className="font-mono text-[8.5px] font-medium uppercase tracking-[0.07em] text-ok text-center">
                  USDC CREDIT
                </span>
                <svg viewBox="0 0 90 16" className="w-full h-4 overflow-visible" aria-hidden="true">
                  <path
                    d="M10 4L2 8L10 12"
                    fill="none"
                    stroke="var(--ok)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <line
                    x1="6"
                    y1="8"
                    x2="88"
                    y2="8"
                    stroke="var(--ok)"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                    className={hasOpenLoan ? "animate-conduit-flow" : undefined}
                  />
                </svg>
              </div>

              {/* Bottom Barrier: 0 ORSH EVER ENTER POOL */}
              <div className="w-full border border-oxblood/35 bg-danger-fill/45 px-1.5 py-1 text-center">
                <span className="block font-mono text-[8.5px] font-medium uppercase tracking-[0.06em] text-oxblood leading-tight">
                  X 0 ORSH
                </span>
                <span className="block font-mono text-[7.5px] uppercase tracking-[0.06em] text-ink-2">
                  NEVER POOLED
                </span>
              </div>
            </div>
          </div>

          {/* CHAMBER 3: VARIABLE-RATE LENDING POOL */}
          <div className="order-3 2xl:order-5 flex flex-col justify-between border border-hairline bg-paper/92 p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline/80">
              <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-muted">
                03 . LENDING POOL
              </span>
              <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-gilt-600">
                LIEN HOLDER
              </span>
            </div>

            <div className="my-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">
                  PRINCIPAL DISBURSED
                </span>
                <span className="2xl:hidden border border-oxblood/35 bg-danger-fill/45 px-1.5 py-0.5 font-mono text-[8.5px] font-medium text-oxblood">
                  X 0 ORSH TO POOL
                </span>
              </div>
              <div className="font-mono text-[22px] font-medium text-ink tabular-nums leading-none">
                {principalDisplay}
              </div>
              <p className="text-[12px] leading-snug text-ink-2">
                Holds an on-chain foreclosure right only. Never custodies borrower ORSH shares.
              </p>
            </div>

            <div className="border-t border-hairline/80 pt-2.5 flex items-center justify-between font-mono text-[9px] text-muted uppercase tracking-[0.07em]">
              <span>POOL CUSTODY</span>
              <span className="font-medium text-ok">0 ORSH HELD</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
