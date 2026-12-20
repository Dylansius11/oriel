"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { formatBps, formatUnits, formatUsdc } from "../../lib/format";
import { WaxSeal } from "../engraving";
import { Art } from "../ui/Art";

export interface CreditCalibratorProps {
  manifest: ArtManifest;
  collateralUsd: bigint;
  parsedDraw: bigint;
  feeAmount: bigint;
  maxBorrow: bigint;
  ltvBps: number;
  navDropPct: number | null;
  sliderNumeric: number;
  sliderUpperUsdc: number;
  isOverLimit: boolean;
  snapAlert: boolean;
  orielAccountShort: string;
  onSliderChange: (nextVal: number) => void;
  onApplyMax: () => void;
}

/**
 * Bespoke Oriel Instrument #3: Visual Credit Sculpting & CAP-71 Blueprint Desk.
 * Replaces raw range forms on /app/borrow with:
 * 1. Live Stacked Collateral Anatomy Bar (Drawn USDC + 0.25% Fee + Opening Headroom + 85-100% Volatility Reserve)
 * 2. Custom Mechanical Vernier Slider with floating LTV/NAV callout riding above the brass thumb
 * 3. Visual CAP-71 Single-Signature Deed Card featuring authentic Signet Ring (A09) vignette
 */
export function CreditCalibrator({
  manifest,
  collateralUsd,
  parsedDraw,
  feeAmount,
  maxBorrow,
  ltvBps,
  navDropPct,
  sliderNumeric,
  sliderUpperUsdc,
  isOverLimit,
  snapAlert,
  orielAccountShort,
  onSliderChange,
  onApplyMax,
}: CreditCalibratorProps) {
  const totalColl = Math.max(1, Number(collateralUsd));
  const drawnPct = Math.min(100, (Number(parsedDraw) / totalColl) * 100);
  const feePct = Math.min(100 - drawnPct, (Number(feeAmount) / totalColl) * 100);
  const debtPct = drawnPct + feePct;
  const remainingOpeningPct = Math.max(0, 85 - debtPct);

  const sliderFillPct = Math.min(
    100,
    Math.max(0, (sliderNumeric / Math.max(1, sliderUpperUsdc)) * 100),
  );
  const tick85Left = (85 / 92) * 100;
  const tick87Left = (87 / 92) * 100;
  const tick90Left = (90 / 92) * 100;

  return (
    <div className="space-y-6">
      {/* 1. LIVE COLLATERAL ANATOMY BLUEPRINT BAR */}
      <div className="border border-hairline bg-paper p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
            COLLATERAL ANATOMY (1,200,000 ORSH = ${formatUnits(collateralUsd, { maxFractionDigits: 0 })})
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted tabular-nums">
            OPENING CAP 85.00% . LIQUIDATION 90.00%
          </span>
        </div>

        {/* Stacked Architectural Meter */}
        <div className="relative h-9 w-full border border-hairline bg-vellum flex overflow-visible">
          {/* Net Drawn USDC */}
          <div
            className={cn(
              "h-full transition-[width,background-color] duration-200 flex items-center justify-center overflow-hidden px-1.5",
              isOverLimit ? "bg-oxblood text-bone" : "bg-ink text-bone",
            )}
            style={{ width: `${drawnPct}%` }}
          >
            {drawnPct >= 18 && (
              <span className="font-mono text-[9.5px] uppercase tracking-[0.07em] truncate tabular-nums">
                DRAWN {drawnPct.toFixed(1)}%
              </span>
            )}
          </div>

          {/* 0.25% Origination Fee sliver */}
          {feePct > 0 && (
            <div
              title="0.25% Origination Fee"
              className="h-full bg-gilt-400 transition-[width] duration-200"
              style={{ width: `${Math.max(0.6, feePct)}%` }}
            />
          )}

          {/* Remaining headroom up to 85% */}
          {remainingOpeningPct > 0 && (
            <div
              className="h-full bg-paper-2/75 transition-[width] duration-200 flex items-center justify-center overflow-hidden"
              style={{ width: `${remainingOpeningPct}%` }}
            >
              {remainingOpeningPct >= 14 && (
                <span className="font-mono text-[9px] uppercase tracking-[0.07em] text-muted truncate">
                  HEADROOM
                </span>
              )}
            </div>
          )}

          {/* Locked Volatility Reserve Zone (85% to 100%) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 oriel-hatch-oxblood border-l-2 border-ink"
            style={{ left: "85%" }}
          />
          {/* 90% Liquidation pin */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-1.5 -bottom-1.5 w-[2px] bg-oxblood"
            style={{ left: "90%" }}
          />
        </div>

        {/* Legend Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink-2 tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 bg-ink" />
              <span>Net Drawn ({formatUsdc(parsedDraw, 0)})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 bg-gilt-400" />
              <span>0.25% Fee ({formatUsdc(feeAmount, 0)})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 border border-oxblood/50 oriel-hatch-oxblood" />
              <span>85%-100% Risk Reserve</span>
            </span>
          </div>
          <span className="font-medium text-ink">
            Max {formatUsdc(maxBorrow, 0)}
          </span>
        </div>
      </div>

      {/* 2. CUSTOM MECHANICAL VERNIER SLIDER WITH FLOATING LTV CALLOUT */}
      <div className="pt-5 space-y-3 overflow-x-clip">
        <div className="relative h-9 flex items-center">
          {/* Floating Live LTV + NAV Buffer Pill riding above mechanical thumb */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -top-5 -translate-x-1/2 px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] whitespace-nowrap tabular-nums transition-colors",
              isOverLimit
                ? "bg-oxblood text-bone"
                : snapAlert
                  ? "bg-ochre text-ochre-ink border border-ochre-text"
                  : "bg-ink text-bone",
            )}
            style={{ left: `${Math.min(76, Math.max(24, sliderFillPct))}%` }}
          >
            {formatBps(ltvBps)} LTV
            {navDropPct !== null ? (
              <span className="hidden sm:inline">{` . -${navDropPct.toFixed(1)}% NAV`}</span>
            ) : null}
          </div>

          {/* Engraved Track */}
          <div className="pointer-events-none absolute inset-x-0 h-2.5 border border-hairline bg-paper-2 overflow-visible">
            <div
              className={cn(
                "h-full transition-[width] duration-150",
                isOverLimit ? "bg-oxblood" : "bg-gilt-600",
              )}
              style={{ width: `${sliderFillPct}%` }}
            />
            {/* Hard brass stop pin at 85% */}
            <span
              aria-hidden="true"
              className="absolute -top-2 -bottom-2 w-[2px] bg-ink"
              style={{ left: `${tick85Left}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -bottom-1.5 w-[1.5px] bg-ochre-text"
              style={{ left: `${tick87Left}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute -top-2 -bottom-2 w-[2px] bg-oxblood"
              style={{ left: `${tick90Left}%` }}
            />
          </div>

          <input
            type="range"
            aria-label="Borrow amount slider"
            min={0}
            max={sliderUpperUsdc}
            step={5000}
            value={Math.min(sliderUpperUsdc, Math.max(0, sliderNumeric))}
            onChange={(e) => onSliderChange(Number(e.target.value))}
            className="oriel-vernier-range relative z-10 w-full"
          />
        </div>

        <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted tabular-nums">
          <span>0% LTV</span>
          <span className="flex items-center gap-3">
            <span className="font-medium text-ink">STOP 85%</span>
            <span className="text-ochre-text">WARN 87%</span>
            <span className="text-oxblood">LIQ 90%</span>
          </span>
        </div>

        {/* Inline OverMaxLtv / Snap Alert */}
        <div id="borrow-limit-note" className="min-h-[24px]">
          {isOverLimit ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-oxblood/45 bg-danger-fill/60 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <WaxSeal label="OverMaxLtv" code="#200" tone="oxblood" size="sm" />
                <span className="text-[13.5px] text-ink">
                  Opening debt cannot exceed 85.00% LTV ({formatBps(ltvBps)} requested).
                </span>
              </div>
              <button
                type="button"
                onClick={onApplyMax}
                className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood underline cursor-pointer"
              >
                Cap to 85%
              </button>
            </div>
          ) : snapAlert ? (
            <p className="font-mono text-[11px] text-ochre-text">
              Mechanical stop at 85.00% opening cap (OverMaxLtv #200). 87% warning and 90%
              foreclosure are reserved for NAV movement.
            </p>
          ) : null}
        </div>
      </div>

      {/* 3. VISUAL CAP-71 SINGLE-SIGNATURE DEED PREVIEW (WITH ANTIQUE SIGNET RING A09) */}
      <div className="border border-hairline bg-paper/85 p-4 sm:p-5">
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr_auto_1fr] items-center gap-4">
          {/* Authentic Signet Ring Art Vignette (uncropped object-contain) */}
          <div className="flex items-center gap-3 md:pr-2">
            <div className="relative size-16 shrink-0 rounded-full border border-hairline bg-vellum p-1.5 flex items-center justify-center shadow-[var(--shadow-layer)]">
              <div className="relative size-12">
                <Art id="A09" manifest={manifest} fill priority sizes="56px" />
              </div>
            </div>
            <div className="md:hidden">
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-gilt-600">
                CAP-71 SINGLE SIGNATURE
              </span>
              <span className="font-serif text-[18px] text-ink">Atomic Credit Deed</span>
            </div>
          </div>

          {/* Left Effect: Collateral Stays In Place */}
          <div className="border border-hairline bg-vellum p-3.5 space-y-1">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
              LOCKED IN YOUR VAULT ({orielAccountShort})
            </span>
            <span className="block font-mono text-[17px] font-medium text-ink tabular-nums">
              1,200,000 ORSH
            </span>
            <span className="block font-mono text-[10px] text-ok">
              0 shares moved to pool
            </span>
          </div>

          {/* Single-Sig Seal Connector */}
          <div className="hidden md:flex flex-col items-center gap-1 px-1">
            <span className="font-mono text-[9px] font-medium uppercase tracking-[0.09em] text-gilt-600">
              1 SIG
            </span>
            <span aria-hidden="true" className="h-px w-8 bg-ink/40" />
            <span className="font-mono text-[8.5px] uppercase tracking-[0.07em] text-muted">
              CAP-71
            </span>
          </div>

          {/* Right Effect: Instant USDC Disbursed */}
          <div className="border border-hairline bg-vellum p-3.5 space-y-1">
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
              DISBURSED TO YOUR WALLET
            </span>
            <span className="block font-mono text-[17px] font-medium text-ink tabular-nums">
              {formatUsdc(parsedDraw, 2)}
            </span>
            <span className="block font-mono text-[10px] text-ink-2">
              + {formatUsdc(feeAmount, 2)} origination fee
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
