"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { formatBps, formatUnits, formatUsdc } from "../../lib/format";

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
  pledgedSharesLabel: string;
  onSliderChange: (nextVal: number) => void;
  onApplyMax: () => void;
}

/**
 * Engraved LTV Calibrator:
 * Hairline capacity bar with 85% opening cap mark, precision vernier slider,
 * and flat hairline custody/cash split (zero circular icon badges or nested rounded boxes).
 */
export function CreditCalibrator({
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
  pledgedSharesLabel,
  onSliderChange,
  onApplyMax,
}: CreditCalibratorProps) {
  const sliderStep = sliderUpperUsdc >= 500_000 ? 5000 : sliderUpperUsdc >= 50_000 ? 500 : 100;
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

  return (
    <div className="space-y-5">
      {/* 1. Hairline Collateral Capacity Bar */}
      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] tabular-nums">
          <span className="uppercase tracking-[0.08em] text-muted">
            Collateral ${formatUnits(collateralUsd, { maxFractionDigits: 0 })}
          </span>
          <span className="font-medium text-ink">
            {formatBps(ltvBps)} / 85.00% max
          </span>
        </div>

        <div className="relative h-6 w-full border border-hairline bg-paper flex overflow-hidden">
          <div
            className={cn(
              "h-full transition-[width,background-color] duration-[var(--d-fast)] flex items-center px-2",
              isOverLimit ? "bg-oxblood text-bone" : "bg-ink text-bone",
            )}
            style={{ width: `${drawnPct}%` }}
          >
            {drawnPct >= 22 && (
              <span className="font-mono text-[10.5px] truncate tabular-nums">
                {drawnPct.toFixed(0)}%
              </span>
            )}
          </div>

          {feePct > 0 && (
            <div
              title="0.25% origination fee"
              className="h-full bg-gilt-400 transition-[width] duration-[var(--d-fast)]"
              style={{ width: `${Math.max(0.8, feePct)}%` }}
            />
          )}

          {remainingOpeningPct > 0 && (
            <div
              className="h-full bg-ok/15 transition-[width] duration-[var(--d-fast)]"
              style={{ width: `${remainingOpeningPct}%` }}
            />
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 oriel-hatch-oxblood border-l border-ink"
            style={{ left: "85%" }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-muted tabular-nums">
          <div className="flex flex-wrap items-center gap-3.5">
            <span>Draw {formatUsdc(parsedDraw, 0)}</span>
            <span>Fee {formatUsdc(feeAmount, 0)}</span>
            <span>Buffer 15%</span>
          </div>
          <span className="text-ink font-medium">Cap {formatUsdc(maxBorrow, 0)}</span>
        </div>
      </div>

      {/* 2. Vernier Slider */}
      <div className="pt-4 space-y-2 overflow-x-clip">
        <div className="relative h-8 flex items-center">
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -top-5 -translate-x-1/2 rounded-[var(--r-xs)] px-2 py-0.5 font-mono text-[10.5px] font-medium whitespace-nowrap tabular-nums",
              isOverLimit
                ? "bg-oxblood text-bone"
                : snapAlert
                  ? "bg-ochre text-ochre-ink"
                  : "bg-ink text-bone",
            )}
            style={{ left: `${Math.min(80, Math.max(20, sliderFillPct))}%` }}
          >
            {formatBps(ltvBps)}
            {navDropPct !== null ? (
              <span className="hidden sm:inline">{` · -${navDropPct.toFixed(1)}% buffer`}</span>
            ) : null}
          </div>

          <div className="pointer-events-none absolute inset-x-0 h-[5px] bg-paper-2 overflow-visible">
            <div
              className={cn(
                "h-full transition-[width] duration-[var(--d-press)]",
                isOverLimit ? "bg-oxblood" : "bg-gilt-600",
              )}
              style={{ width: `${sliderFillPct}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -bottom-1.5 w-[1.5px] bg-ink"
              style={{ left: `${tick85Left}%` }}
            />
          </div>

          <input
            type="range"
            aria-label="Borrow amount in USDC"
            min={0}
            max={sliderUpperUsdc}
            step={sliderStep}
            value={Math.min(sliderUpperUsdc, Math.max(0, sliderNumeric))}
            onChange={(e) => onSliderChange(Number(e.target.value))}
            className="oriel-vernier-range relative z-10 w-full"
          />
        </div>

        <div className="flex items-center justify-between font-mono text-[10.5px] text-muted">
          <span>$0</span>
          <span className="text-ink font-medium">85% cap</span>
        </div>

        <div id="borrow-limit-note">
          {isOverLimit ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-oxblood/40 bg-danger-fill/65 px-3.5 py-2.5">
              <span className="font-mono text-[11.5px] text-ink tabular-nums">
                <strong className="text-oxblood">OverMaxLtv (#303)</strong> · {formatBps(ltvBps)} exceeds 85.00%
              </span>
              <button
                type="button"
                onClick={onApplyMax}
                className="rounded-[var(--r-xs)] bg-oxblood px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-bone hover:bg-oxblood-deep cursor-pointer"
              >
                Clamp 85%
              </button>
            </div>
          ) : snapAlert ? (
            <p className="font-mono text-[11px] text-ochre-text">
              Clamped to 85.00% opening cap.
            </p>
          ) : null}
        </div>
      </div>

      {/* 3. Flat Hairline Custody & Settlement Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-paper">
        <div className="p-3.5">
          <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
            Stays in account ({orielAccountShort})
          </span>
          <span className="mt-1 block font-mono text-[14px] font-medium text-ink tabular-nums">
            {pledgedSharesLabel}
          </span>
          <span className="mt-0.5 block font-mono text-[10.5px] text-ok">
            0 shares sent to pool
          </span>
        </div>

        <div className="p-3.5">
          <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
            Sent to account
          </span>
          <span className="mt-1 block font-mono text-[14px] font-medium text-ink tabular-nums">
            {formatUsdc(parsedDraw, 2)}
          </span>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
            1 wallet signature
          </span>
        </div>
      </div>
    </div>
  );
}
