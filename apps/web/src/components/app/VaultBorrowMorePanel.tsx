"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/cn";
import { computeBorrowMoreProjection } from "../../lib/data/wave1-logic";
import { formatBps, formatNav, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { Button } from "../ui/Button";

export interface VaultBorrowMorePanelProps {
  isLiveMode: boolean;
  debtRaw: bigint;
  sharesRaw: bigint;
  /** Real anchored NAV (never scrubbed preview NAV). */
  anchoredNavRaw: bigint;
  isScrubbing: boolean;
  isNavStale: boolean;
  poolAvailableCash: bigint;
  loading: boolean;
  actionBusy: boolean;
  initialAmount?: string;
  onProjectionChange: (projection: { projectedLtv: number | null; overMaxLtv: boolean }) => void;
  onSubmitBorrowMore: (input: {
    amountInput: string;
    parsedAmount: bigint;
    projectedLtvBps: number;
  }) => void;
}

/**
 * Owns Vault "Borrow more" input, real-NAV headroom & LTV projection,
 * and pre-sign guards (OverMaxLtv #303, PoolCashLow #304, NavStale #302).
 */
export function VaultBorrowMorePanel({
  isLiveMode,
  debtRaw,
  sharesRaw,
  anchoredNavRaw,
  isScrubbing,
  isNavStale,
  poolAvailableCash,
  loading,
  actionBusy,
  initialAmount = "",
  onProjectionChange,
  onSubmitBorrowMore,
}: VaultBorrowMorePanelProps) {
  const [borrowMoreAmount, setBorrowMoreAmount] = useState(initialAmount);

  useEffect(() => {
    if (initialAmount) {
      setBorrowMoreAmount(initialAmount);
    }
  }, [initialAmount]);

  const parsedAmount = useMemo(() => parseUnits(borrowMoreAmount, 7) ?? 0n, [borrowMoreAmount]);

  const projection = useMemo(
    () =>
      computeBorrowMoreProjection({
        currentDebt: debtRaw,
        pledgedShares: sharesRaw,
        navPrice: anchoredNavRaw,
        additionalDraw: parsedAmount,
        availableCash: poolAvailableCash,
      }),
    [anchoredNavRaw, debtRaw, parsedAmount, poolAvailableCash, sharesRaw],
  );

  const projectedLtvNum = parsedAmount > 0n ? projection.projectedLtvBps / 100 : null;

  useEffect(() => {
    onProjectionChange({
      projectedLtv: projectedLtvNum,
      overMaxLtv: projection.overMaxLtv,
    });
  }, [onProjectionChange, projectedLtvNum, projection.overMaxLtv]);

  const canSubmit =
    parsedAmount > 0n &&
    !projection.overMaxLtv &&
    !projection.overPoolCash &&
    !isNavStale &&
    !loading;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-muted tabular-nums">
        <span>
          Headroom{" "}
          <strong className="text-ink">{formatUsdc(projection.maxAdditionalDraw, 2)}</strong>
        </span>
        <div className="flex items-center gap-1">
          {[
            {
              label: "25%",
              val: formatUnits(projection.maxAdditionalDraw / 4n, {
                maxFractionDigits: 2,
              }).replaceAll(",", ""),
            },
            {
              label: "50%",
              val: formatUnits(projection.maxAdditionalDraw / 2n, {
                maxFractionDigits: 2,
              }).replaceAll(",", ""),
            },
            {
              label: "Max",
              val: formatUnits(projection.maxAdditionalDraw, {
                maxFractionDigits: 2,
              }).replaceAll(",", ""),
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={projection.maxAdditionalDraw <= 0n}
              onClick={() => setBorrowMoreAmount(preset.val)}
              className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-0.5 text-[10.5px] text-ink hover:border-ink disabled:opacity-40 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={cn(
          "flex items-center gap-2 rounded-[var(--r-xs)] border bg-paper px-3 py-2 transition-colors",
          projection.overMaxLtv || projection.overPoolCash
            ? "border-oxblood"
            : "border-hairline focus-within:border-ink",
        )}
      >
        <span className="font-display-num text-[22px] text-muted">$</span>
        <input
          id="borrow-more-input"
          type="text"
          inputMode="decimal"
          aria-label="Additional borrow USDC amount"
          placeholder="0"
          value={borrowMoreAmount}
          onChange={(e) => setBorrowMoreAmount(e.target.value)}
          className="w-full min-w-0 bg-transparent font-display-num text-[28px] leading-none text-ink focus:outline-none"
        />
        <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted shrink-0">
          {isLiveMode ? "test USDC" : "USDC"}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2 border border-hairline bg-paper px-3 py-2 font-mono text-[11px] tabular-nums">
        <div>
          <dt className="text-[10px] uppercase tracking-[0.07em] text-muted">Projected LTV</dt>
          <dd
            className={cn(
              "font-medium",
              projection.overMaxLtv
                ? "text-oxblood"
                : projection.projectedLtvBps >= 8000
                  ? "text-ochre-text"
                  : "text-ink",
            )}
          >
            {formatBps(projection.projectedLtvBps)} / 85.00%
          </dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-[0.07em] text-muted">
            New debt (+0.25% fee)
          </dt>
          <dd className="font-medium text-ink">
            ${formatUnits(projection.projectedDebt, { maxFractionDigits: 2 })}
          </dd>
        </div>
      </dl>

      {isScrubbing && anchoredNavRaw > 0n && (
        <p className="font-mono text-[10.5px] text-muted tabular-nums">
          Limit and projected LTV use live NAV (${formatNav(anchoredNavRaw)}), not the price
          preview.
        </p>
      )}

      {projection.overMaxLtv && (
        <p
          role="alert"
          className="border border-oxblood/45 bg-danger-fill/60 px-3 py-2 font-mono text-[11px] text-ink tabular-nums"
        >
          <strong className="text-oxblood">OverMaxLtv (#303)</strong> · Projected{" "}
          {formatBps(projection.projectedLtvBps)} exceeds the 85.00% cap.
        </p>
      )}

      {projection.overPoolCash && !projection.overMaxLtv && (
        <p
          role="alert"
          className="border border-oxblood/45 bg-danger-fill/60 px-3 py-2 font-mono text-[11px] text-ink tabular-nums"
        >
          <strong className="text-oxblood">PoolCashLow (#304)</strong> · Pool has{" "}
          {formatUsdc(poolAvailableCash, 2)} free right now.
        </p>
      )}

      <Button
        variant="primary"
        size="md"
        loading={actionBusy}
        disabled={!canSubmit}
        disabledReason={
          isNavStale
            ? "NAV is stale (#302)."
            : projection.overMaxLtv
              ? "Exceeds 85% maximum LTV."
              : projection.overPoolCash
                ? "Exceeds available pool cash."
                : "Enter an amount above 0."
        }
        onClick={() => {
          if (!canSubmit) return;
          onSubmitBorrowMore({
            amountInput: borrowMoreAmount,
            parsedAmount,
            projectedLtvBps: projection.projectedLtvBps,
          });
        }}
        className="w-full"
      >
        Borrow {parsedAmount > 0n ? formatUsdc(parsedAmount, 2) : "more"}
      </Button>
    </div>
  );
}
