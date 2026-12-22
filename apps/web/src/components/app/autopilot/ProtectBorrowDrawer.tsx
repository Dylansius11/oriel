"use client";

import type { Autopilot } from "@oriel/sdk";
import { projectProtection } from "@oriel/sdk/autopilot";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  computeProtectPrefill,
  DEFAULT_PROTECT_WARNING_BPS,
  PROTECT_LIQUIDATION_BPS,
} from "../../../lib/data/autopilot/protect-logic";
import type { OwnerActionRequest } from "../../../lib/data/owner-call-machine";
import { formatNav, formatUsdc, parseUnits } from "../../../lib/format";
import { RegistrationFrame } from "../../engraving";
import { Button } from "../../ui/Button";
import { CloseIcon } from "../../ui/Icons";
import { ProtectArmingForm } from "./ProtectArmingForm";

export interface ProtectBorrowDrawerProps {
  open: boolean;
  onClose: () => void;
  onSkip: () => void;
  sharesRaw: bigint;
  projectedDebtRaw: bigint;
  navRaw: bigint;
  policy: Autopilot | null;
  policyLoading: boolean;
  policyError: boolean;
  onRetryPolicy: () => void;
  accountUsdcRaw: bigint | null;
  accountUsdcLoading: boolean;
  accountUsdcError: boolean;
  checkBalance: boolean;
  actionBusy: boolean;
  onSubmitArm: (
    request: Extract<OwnerActionRequest, { kind: "arm_protect" | "disarm_protect" }>,
  ) => void;
}

/**
 * Focused arming sheet opened from Borrow's optional "Arm Protect first" line.
 * Keeps Borrow's entered draw amount 100% intact and lets the user arm in one signature
 * or skip back to Borrow in one tap.
 */
export function ProtectBorrowDrawer({
  open,
  onClose,
  onSkip,
  sharesRaw,
  projectedDebtRaw,
  navRaw,
  policy,
  policyLoading,
  policyError,
  onRetryPolicy,
  accountUsdcRaw,
  accountUsdcLoading,
  accountUsdcError,
  checkBalance,
  actionBusy,
  onSubmitArm,
}: ProtectBorrowDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prefill = useMemo(() => computeProtectPrefill(accountUsdcRaw), [accountUsdcRaw]);

  const [bufferInput, setBufferInput] = useState(prefill.bufferInput);
  const [perCallInput, setPerCallInput] = useState(prefill.perCallInput);
  const [dailyCapInput, setDailyCapInput] = useState(prefill.dailyCapInput);
  const [warningBps, setWarningBps] = useState(DEFAULT_PROTECT_WARNING_BPS);
  const [userEdited, setUserEdited] = useState(false);

  useEffect(() => {
    if (userEdited) return;
    setBufferInput(prefill.bufferInput);
    setPerCallInput(prefill.perCallInput);
    setDailyCapInput(prefill.dailyCapInput);
  }, [prefill, userEdited]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const parsedBuffer = parseUnits(bufferInput, 7) ?? 0n;
  const parsedPerCall = parseUnits(perCallInput, 7) ?? 0n;
  const parsedDailyCap = parseUnits(dailyCapInput, 7) ?? 0n;

  const miniProjection = useMemo(() => {
    if (sharesRaw <= 0n || projectedDebtRaw <= 0n || navRaw <= 0n) return null;
    return projectProtection({
      shares: sharesRaw,
      debt: projectedDebtRaw,
      nav: navRaw,
      warningBps,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
      buffer: parsedBuffer,
      perCall: parsedPerCall > 0n ? parsedPerCall : parsedBuffer,
      dailyCap: parsedDailyCap > 0n ? parsedDailyCap : parsedBuffer,
    });
  }, [navRaw, parsedBuffer, parsedDailyCap, parsedPerCall, projectedDebtRaw, sharesRaw, warningBps]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="borrow-protect-drawer-title"
      className="fixed inset-0 z-[58] flex items-end sm:items-center justify-center sm:p-5"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-basalt/55"
      />

      <div
        ref={dialogRef}
        className="relative z-10 w-full sm:max-w-[660px] max-h-[92dvh] overflow-y-auto oriel-scroll animate-receipt-print"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <RegistrationFrame
          surface="paper"
          padded={false}
          className="overflow-hidden shadow-[var(--shadow-overlay)]"
        >
          <div className="flex items-start justify-between gap-4 border-b border-hairline bg-vellum px-5 sm:px-6 py-4">
            <div className="space-y-1">
              <span className="font-mono-label text-gilt-600">
                OPTIONAL · BEFORE BORROWING
              </span>
              <h2
                id="borrow-protect-drawer-title"
                className="font-display text-[26px] leading-tight text-ink"
              >
                Arm Protect first
              </h2>
              <p className="text-[13px] text-ink-2">
                Protect cannot be armed after a loan opens. Your Borrow amount stays intact when you
                return.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Return to Borrow"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--r-xs)] border border-hairline bg-paper text-ink hover:border-ink cursor-pointer"
            >
              <CloseIcon size={14} />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            {/* Compact impact preview for the exact Borrow loan being configured */}
            {miniProjection && (
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-vellum">
                <div className="p-3.5">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    Without Protect (projected)
                  </span>
                  <span className="mt-1 block font-mono text-[15px] font-medium text-oxblood tabular-nums">
                    Foreclosed at{" "}
                    {miniProjection.liquidationNavWithout > 0n
                      ? `$${formatNav(miniProjection.liquidationNavWithout)}`
                      : "None"}
                  </span>
                  <span className="block font-mono text-[10.5px] text-muted tabular-nums">
                    Projected debt {formatUsdc(projectedDebtRaw, 2)}
                  </span>
                </div>
                <div className="p-3.5">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    With Protect ({formatUsdc(parsedBuffer, 0)} buffer)
                  </span>
                  <span className="mt-1 block font-mono text-[15px] font-medium text-ok tabular-nums">
                    {miniProjection.liquidationNavWith > 0n
                      ? `Foreclosed at $${formatNav(miniProjection.liquidationNavWith)}`
                      : "Cleared by buffer"}
                  </span>
                  <span className="block font-mono text-[10.5px] text-muted tabular-nums">
                    {miniProjection.rescueNav !== null
                      ? `First rescue at $${formatNav(miniProjection.rescueNav)}`
                      : "Set a buffer above $0"}
                  </span>
                </div>
              </div>
            )}

            <ProtectArmingForm
              policy={policy}
              policyLoading={policyLoading}
              policyError={policyError}
              onRetryPolicy={onRetryPolicy}
              hasOpenLoan={false}
              accountUsdc={accountUsdcRaw}
              accountUsdcLoading={accountUsdcLoading}
              accountUsdcError={accountUsdcError}
              lastRescue={null}
              bufferInput={bufferInput}
              perCallInput={perCallInput}
              dailyCapInput={dailyCapInput}
              warningBps={warningBps}
              onChangeBufferInput={(v) => {
                setUserEdited(true);
                setBufferInput(v);
              }}
              onChangePerCallInput={(v) => {
                setUserEdited(true);
                setPerCallInput(v);
              }}
              onChangeDailyCapInput={(v) => {
                setUserEdited(true);
                setDailyCapInput(v);
              }}
              onChangeWarningBps={(bps) => {
                setUserEdited(true);
                setWarningBps(bps);
              }}
              checkBalance={checkBalance}
              actionBusy={actionBusy}
              compact
              onSubmitAction={onSubmitArm}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-hairline">
              <Button variant="secondary" size="sm" onClick={onSkip}>
                Skip · return to Borrow
              </Button>
              <span className="font-mono text-[11px] text-muted">
                Entered borrow amount will not be cleared.
              </span>
            </div>
          </div>
        </RegistrationFrame>
      </div>
    </div>
  );
}
