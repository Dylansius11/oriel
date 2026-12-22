"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/cn";
import type { OwnerActionRequest } from "../../lib/data/owner-call-machine";
import { resolveRepaySubmission } from "../../lib/data/wave1-logic";
import { computeLtvBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { Button } from "../ui/Button";
import { ValueSkeleton } from "../ui/LiveDataPrimitives";

export interface VaultRepayPanelProps {
  isLiveMode: boolean;
  loanId: string | null;
  debtRaw: bigint;
  sharesRaw: bigint;
  displayNavRaw: bigint;
  accountUsdcRaw: bigint | null;
  accountBalancesLoading: boolean;
  accountBalancesError: boolean;
  protectedBufferRaw: bigint;
  /** True when live balance checks should be enforced (also used by buffer-shortfall preview). */
  enforceBalanceCheck?: boolean;
  initialFullMode?: boolean;
  actionBusy: boolean;
  onProjectedLtvChange: (projectedLtv: number | null) => void;
  onSubmitRepay: (input: {
    mode: "full" | "partial";
    parsedAmount: bigint;
    projectedLtvBps: number;
    releasesLien: boolean;
    request: Extract<OwnerActionRequest, { kind: "repay_in_full" | "repay" }>;
  }) => void;
}

/**
 * Owns Vault repayment inputs (partial vs Full balance mode), Protect buffer
 * shortfall guard (ProtectedBalance #115), and projected LTV calculation.
 */
export function VaultRepayPanel({
  isLiveMode,
  loanId,
  debtRaw,
  sharesRaw,
  displayNavRaw,
  accountUsdcRaw,
  accountBalancesLoading,
  accountBalancesError,
  protectedBufferRaw,
  enforceBalanceCheck,
  initialFullMode = false,
  actionBusy,
  onProjectedLtvChange,
  onSubmitRepay,
}: VaultRepayPanelProps) {
  const [repayMode, setRepayMode] = useState<"partial" | "full">(
    initialFullMode ? "full" : "partial",
  );
  const [repayAmount, setRepayAmount] = useState(isLiveMode ? "" : "250000");
  const [repayTouched, setRepayTouched] = useState(false);

  useEffect(() => {
    if (initialFullMode) {
      setRepayMode("full");
    }
  }, [initialFullMode]);

  // Initialize live partial repay default once real debt arrives
  useEffect(() => {
    if (!isLiveMode || repayTouched || debtRaw <= 0n) return;
    setRepayAmount(
      formatUnits(debtRaw / 4n, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""),
    );
  }, [debtRaw, isLiveMode, repayTouched]);

  const checkBalance =
    enforceBalanceCheck ?? (isLiveMode && !accountBalancesLoading && !accountBalancesError);

  const repayPlan = useMemo(
    () =>
      resolveRepaySubmission({
        mode: repayMode,
        loanId: loanId ?? "1",
        debt: debtRaw,
        partialAmountInput: repayAmount,
        accountUsdc: accountUsdcRaw,
        protectedBuffer: protectedBufferRaw,
        checkBalance,
      }),
    [accountUsdcRaw, checkBalance, debtRaw, loanId, protectedBufferRaw, repayAmount, repayMode],
  );

  const repayParsed = useMemo(() => {
    if (repayMode === "full") return debtRaw;
    const raw = parseUnits(repayAmount, 7) ?? 0n;
    return raw > debtRaw ? debtRaw : raw;
  }, [repayAmount, debtRaw, repayMode]);

  const projectedDebt = debtRaw > repayParsed ? debtRaw - repayParsed : 0n;
  const projectedLtvBps = computeLtvBps(projectedDebt, sharesRaw, displayNavRaw);
  const projectedLtvNum = repayParsed > 0n ? projectedLtvBps / 100 : null;
  const releasesLien = repayMode === "full" || (projectedDebt === 0n && repayParsed > 0n);

  useEffect(() => {
    onProjectedLtvChange(projectedLtvNum);
  }, [onProjectedLtvChange, projectedLtvNum]);

  const showBalanceMeta = isLiveMode || enforceBalanceCheck;

  return (
    <div className="space-y-3">
      {/* Quick Presets + Full Mode Toggle */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-muted tabular-nums">
          Debt {formatUsdc(debtRaw, 2)}
        </span>
        <div className="flex items-center gap-1">
          {[
            {
              label: "25%",
              val: formatUnits(debtRaw / 4n, { maxFractionDigits: 2 }).replaceAll(",", ""),
            },
            {
              label: "50%",
              val: formatUnits(debtRaw / 2n, { maxFractionDigits: 2 }).replaceAll(",", ""),
            },
          ].map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setRepayMode("partial");
                setRepayTouched(true);
                setRepayAmount(p.val);
              }}
              className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-0.5 font-mono text-[10.5px] text-ink transition-colors hover:border-ink cursor-pointer"
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={repayMode === "full"}
            onClick={() => setRepayMode("full")}
            className={cn(
              "rounded-[var(--r-xs)] border px-2 py-0.5 font-mono text-[10.5px] transition-colors cursor-pointer",
              repayMode === "full"
                ? "border-ink bg-ink text-bone"
                : "border-hairline bg-paper text-ink hover:border-ink",
            )}
          >
            Full
          </button>
        </div>
      </div>

      {repayMode === "full" ? (
        <div className="rounded-[var(--r-xs)] border border-ink bg-paper px-3.5 py-3 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-[24px] leading-none text-ink">Full balance</span>
            <button
              type="button"
              onClick={() => setRepayMode("partial")}
              className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted underline underline-offset-4 hover:text-ink cursor-pointer"
            >
              Enter amount
            </button>
          </div>
          <p className="font-mono text-[11px] text-ink-2 tabular-nums">
            Live debt {formatUsdc(debtRaw, 2)} · quotes live payoff with 1% interest buffer so zero
            dust remains.
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-[var(--r-xs)] border border-hairline bg-paper px-3 py-2 focus-within:border-ink transition-colors">
          <span className="font-display-num text-[22px] text-muted">$</span>
          <input
            id="quick-repay-input"
            type="text"
            inputMode="decimal"
            aria-label="Repay USDC amount"
            placeholder="0"
            value={repayAmount}
            onChange={(e) => {
              setRepayMode("partial");
              setRepayTouched(true);
              setRepayAmount(e.target.value);
            }}
            className="w-full min-w-0 bg-transparent font-display-num text-[28px] leading-none text-ink focus:outline-none"
          />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted shrink-0">
            {isLiveMode ? "test USDC" : "USDC"}
          </span>
        </div>
      )}

      {/* Oriel account USDC balance + active Protect buffer */}
      {showBalanceMeta && (
        <div className="space-y-1 font-mono text-[11px] text-muted tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span>Oriel account USDC</span>
            {accountBalancesLoading ? (
              <ValueSkeleton className="h-3.5 w-20" />
            ) : (
              <span className="text-ink">{formatUsdc(accountUsdcRaw ?? 0n, 2)}</span>
            )}
          </div>
          {protectedBufferRaw > 0n && (
            <div className="flex items-center justify-between gap-2">
              <span>Reserved Protect buffer</span>
              <span className="text-ink">{formatUsdc(protectedBufferRaw, 2)}</span>
            </div>
          )}
        </div>
      )}

      {!repayPlan.canSubmit && repayPlan.reason === "insufficient-usdc" && (
        <div
          role="alert"
          className="border border-oxblood/45 bg-danger-fill/60 px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-ink tabular-nums"
        >
          <strong className="text-oxblood">
            {repayPlan.bufferCaused ? "ProtectedBalance (#115)." : "Insufficient test USDC."}
          </strong>{" "}
          {repayPlan.message}
        </div>
      )}

      <Button
        variant="primary"
        size="md"
        loading={actionBusy}
        disabled={!repayPlan.canSubmit}
        disabledReason={!repayPlan.canSubmit ? repayPlan.message : undefined}
        onClick={() => {
          if (!repayPlan.canSubmit) return;
          onSubmitRepay({
            mode: repayMode,
            parsedAmount: repayParsed,
            projectedLtvBps,
            releasesLien,
            request: repayPlan.request,
          });
        }}
        className="w-full"
      >
        {repayMode === "full"
          ? "Repay full balance & close"
          : `Repay ${formatUsdc(repayParsed, 2)}`}
      </Button>
    </div>
  );
}
