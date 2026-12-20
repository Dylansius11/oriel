"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { formatBps, formatUnits, formatUsdc } from "../../lib/format";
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
 * Dead-Simple Visual Borrow Meter & 1-Signature Summary Card:
 * Shows your $1,200,000 fund shares filling up live as you choose how much USDC to borrow,
 * with a clean custom slider, plain-English 85% safety stop explanation, and authentic
 * Signet Ring (A09) confirmation card proving zero shares leave your vault.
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

  return (
    <div className="space-y-6">
      {/* 1. CLEAN VISUAL BORROW LIMIT BAR */}
      <div className="rounded-[14px] bg-paper p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-ink">
            How much of your ${formatUnits(collateralUsd, { maxFractionDigits: 0 })} shares you are using
          </span>
          <span className="text-[13px] font-semibold text-ink tabular-nums">
            {formatBps(ltvBps)} used (Max 85%)
          </span>
        </div>

        {/* Rounded Clear Stacked Bar */}
        <div className="relative h-8 w-full rounded-full bg-vellum border border-hairline flex overflow-hidden">
          <div
            className={cn(
              "h-full transition-[width,background-color] duration-200 flex items-center justify-center px-2",
              isOverLimit ? "bg-danger text-bone" : "bg-ink text-bone",
            )}
            style={{ width: `${drawnPct}%` }}
          >
            {drawnPct >= 20 && (
              <span className="text-[12px] font-semibold truncate tabular-nums">
                Borrowing {drawnPct.toFixed(0)}%
              </span>
            )}
          </div>

          {feePct > 0 && (
            <div
              title="0.25% One-Time Fee"
              className="h-full bg-gilt-400 transition-[width] duration-200"
              style={{ width: `${Math.max(0.8, feePct)}%` }}
            />
          )}

          {remainingOpeningPct > 0 && (
            <div
              className="h-full bg-ok/20 transition-[width] duration-200"
              style={{ width: `${remainingOpeningPct}%` }}
            />
          )}

          {/* Reserved 85%..100% safety zone */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 oriel-hatch-oxblood border-l-2 border-ink"
            style={{ left: "85%" }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-2 tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" />
              <span>Cash ({formatUsdc(parsedDraw, 0)})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-gilt-400" />
              <span>0.25% Fee ({formatUsdc(feeAmount, 0)})</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-danger/30 border border-danger/50" />
              <span>Safety buffer (15%)</span>
            </span>
          </div>
          <span className="font-semibold text-ink">Max {formatUsdc(maxBorrow, 0)}</span>
        </div>
      </div>

      {/* 2. TACTILE SLIDER WITH FRIENDLY FLOATING PILL */}
      <div className="pt-5 space-y-2.5 overflow-x-clip">
        <div className="relative h-9 flex items-center">
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -top-5 -translate-x-1/2 rounded-full px-3 py-0.5 text-[12px] font-semibold whitespace-nowrap tabular-nums",
              isOverLimit
                ? "bg-danger text-bone"
                : snapAlert
                  ? "bg-ochre text-ochre-ink"
                  : "bg-ink text-bone",
            )}
            style={{ left: `${Math.min(78, Math.max(22, sliderFillPct))}%` }}
          >
            {formatBps(ltvBps)}
            {navDropPct !== null ? (
              <span className="hidden sm:inline">{` . Safe to -${navDropPct.toFixed(1)}%`}</span>
            ) : null}
          </div>

          <div className="pointer-events-none absolute inset-x-0 h-3 rounded-full bg-paper-2 overflow-visible">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-150",
                isOverLimit ? "bg-danger" : "bg-gilt-600",
              )}
              style={{ width: `${sliderFillPct}%` }}
            />
            <span
              aria-hidden="true"
              className="absolute -top-1 -bottom-1 w-[2.5px] rounded-full bg-ink"
              style={{ left: `${tick85Left}%` }}
            />
          </div>

          <input
            type="range"
            aria-label="Choose how much USDC to borrow"
            min={0}
            max={sliderUpperUsdc}
            step={5000}
            value={Math.min(sliderUpperUsdc, Math.max(0, sliderNumeric))}
            onChange={(e) => onSliderChange(Number(e.target.value))}
            className="oriel-vernier-range relative z-10 w-full"
          />
        </div>

        <div className="flex items-center justify-between text-[12.5px] font-medium text-muted">
          <span>$0</span>
          <span className="text-ink font-semibold">85% Max Limit</span>
        </div>

        <div id="borrow-limit-note">
          {isOverLimit ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-danger/35 bg-danger-fill/70 px-4 py-3">
              <span className="text-[13.5px] font-medium text-ink">
                <strong className="text-danger">Too high (#200):</strong> You can borrow up to 85%
                of your shares ({formatBps(ltvBps)} requested).
              </span>
              <button
                type="button"
                onClick={onApplyMax}
                className="rounded-full bg-danger px-3.5 py-1 text-[12.5px] font-semibold text-bone hover:opacity-90 cursor-pointer"
              >
                Set to 85% Max
              </button>
            </div>
          ) : snapAlert ? (
            <p className="text-[13px] font-medium text-ochre-text">
              Stopped at 85% maximum so your loan always starts with a built-in safety cushion.
            </p>
          ) : null}
        </div>
      </div>

      {/* 3. VISUAL 1-SIGNATURE PROMISE CARD WITH ANTIQUE SIGNET RING (A09) */}
      <div className="rounded-[14px] border border-hairline bg-paper/75 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="relative size-16 shrink-0 rounded-full border border-hairline bg-vellum p-1.5 flex items-center justify-center">
          <div className="relative size-12">
            <Art id="A09" manifest={manifest} fill priority sizes="52px" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full">
          <div className="rounded-[10px] bg-vellum border border-hairline/80 p-3">
            <span className="block text-[12px] text-muted">Stays in your vault ({orielAccountShort})</span>
            <span className="mt-0.5 block text-[17px] font-semibold text-ink tabular-nums">
              1,200,000 ORSH
            </span>
            <span className="block text-[12px] font-medium text-ok">0 shares sent to pool</span>
          </div>

          <div className="rounded-[10px] bg-vellum border border-hairline/80 p-3">
            <span className="block text-[12px] text-muted">Cash sent to your wallet</span>
            <span className="mt-0.5 block text-[17px] font-semibold text-ink tabular-nums">
              {formatUsdc(parsedDraw, 2)}
            </span>
            <span className="block text-[12px] text-ink-2">1 wallet signature total</span>
          </div>
        </div>
      </div>
    </div>
  );
}
