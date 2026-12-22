"use client";

import type { Autopilot } from "@oriel/sdk";
import type { AutopilotEvent } from "@oriel/sdk/autopilot";
import { useState } from "react";
import { cn } from "../../../lib/cn";
import {
  DEFAULT_PROTECT_WARNING_BPS,
  formatActivityTimestamp,
  PROTECT_HELPER_ADDRESS,
  resolveProtectArmingMode,
  validateArmProtectInput,
} from "../../../lib/data/autopilot/protect-logic";
import type { OwnerActionRequest } from "../../../lib/data/owner-call-machine";
import { formatAmount7Plain } from "../../../lib/data/wave1-logic";
import { accountExplorerUrl, txExplorerUrl } from "../../../lib/explorer";
import { formatBps, formatUsdc, parseUnits, shortenAddress } from "../../../lib/format";
import { RegistrationFrame, WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";
import { useToast } from "../../ui/Toast";

export interface ProtectArmingFormProps {
  policy: Autopilot | null;
  policyLoading: boolean;
  policyError: boolean;
  onRetryPolicy: () => void;
  hasOpenLoan: boolean;
  accountUsdc: bigint | null;
  accountUsdcLoading: boolean;
  accountUsdcError: boolean;
  /** Latest real rescue event from getAutopilotActivity, or null if none in searched window */
  lastRescue: Extract<AutopilotEvent, { kind: "rescue" }> | null;
  /** Controlled draft fields (shared with ProtectSimulator so changing buffer updates both readings immediately) */
  bufferInput: string;
  perCallInput: string;
  dailyCapInput: string;
  warningBps: number;
  onChangeBufferInput: (val: string) => void;
  onChangePerCallInput: (val: string) => void;
  onChangeDailyCapInput: (val: string) => void;
  onChangeWarningBps: (bps: number) => void;
  /** True when live balance checks apply */
  checkBalance: boolean;
  actionBusy: boolean;
  /** Compact mode when rendered inside the Borrow flow sheet */
  compact?: boolean;
  onSubmitAction: (
    request: Extract<OwnerActionRequest, { kind: "arm_protect" | "disarm_protect" }>,
  ) => void;
}

const WARNING_OPTIONS = [8700, 8800, 8900] as const;

/**
 * Protect Arming & Status Ledger:
 * - No loan, enough USDC: form + "Arm Protect" (1 signature)
 * - No loan, too little USDC: exact missing USDC amount
 * - Loan open, not armed: explains arming must happen before borrowing, no dead button
 * - Armed (no loan): shows buffer left, limits, warning line, helper address, last rescue + Update/Disarm
 * - Armed (loan open): shows same live policy + locked notice until loan closes
 */
export function ProtectArmingForm({
  policy,
  policyLoading,
  policyError,
  onRetryPolicy,
  hasOpenLoan,
  accountUsdc,
  accountUsdcLoading,
  accountUsdcError,
  lastRescue,
  bufferInput,
  perCallInput,
  dailyCapInput,
  warningBps,
  onChangeBufferInput,
  onChangePerCallInput,
  onChangeDailyCapInput,
  onChangeWarningBps,
  checkBalance,
  actionBusy,
  compact = false,
  onSubmitAction,
}: ProtectArmingFormProps) {
  const [editingArmed, setEditingArmed] = useState(false);
  const [copiedHelper, setCopiedHelper] = useState(false);
  const { push } = useToast();

  const armingMode = resolveProtectArmingMode({ hasOpenLoan, policy });

  const validation = validateArmProtectInput({
    bufferInput,
    perCallInput,
    dailyCapInput,
    warningBps,
    accountUsdc,
    hasOpenLoan,
    checkBalance: checkBalance && !accountUsdcLoading && !accountUsdcError,
  });

  const parsedBuffer = parseUnits(bufferInput, 7) ?? 0n;
  const idleAfterBuffer =
    accountUsdc !== null && accountUsdc > parsedBuffer ? accountUsdc - parsedBuffer : 0n;

  const copyHelper = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedHelper(true);
      push({
        title: "Helper address copied",
        description: shortenAddress(address, 8, 6),
        tone: "info",
      });
      window.setTimeout(() => setCopiedHelper(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const applyAccountBalancePreset = (fractionNum: bigint, fractionDen: bigint) => {
    if (accountUsdc === null || accountUsdc <= 0n) return;
    const raw = (accountUsdc * fractionNum) / fractionDen;
    const plain = formatAmount7Plain(raw);
    onChangeBufferInput(plain);
    onChangeDailyCapInput(plain);
    const half = raw / 2n;
    onChangePerCallInput(formatAmount7Plain(half > 0n ? half : raw));
  };

  if (policyLoading) {
    return (
      <RegistrationFrame surface="vellum" className="space-y-4">
        <ValueSkeleton className="h-4 w-36" />
        <ValueSkeleton className="h-7 w-64" />
        <ValueSkeleton className="h-24 w-full" />
      </RegistrationFrame>
    );
  }

  if (policyError) {
    return (
      <ReadErrorStrip
        message="Could not read Protect settings from your Oriel account."
        onRetry={onRetryPolicy}
      />
    );
  }

  const renderFormFields = (submitLabel: string, showCancelEdit?: boolean) => (
    <div className="space-y-4">
      {/* Oriel Account USDC Balance Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[11px] tabular-nums">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-muted">
            Oriel account USDC:{" "}
            {accountUsdcLoading ? (
              <ValueSkeleton className="h-3.5 w-20" />
            ) : (
              <strong className="text-ink">{formatUsdc(accountUsdc ?? 0n, 2)}</strong>
            )}
          </span>
          {accountUsdc !== null && parsedBuffer > 0n && accountUsdc >= parsedBuffer && (
            <span className="text-muted">
              Idle left: <strong className="text-ok">{formatUsdc(idleAfterBuffer, 2)}</strong>
            </span>
          )}
        </div>

        {accountUsdc !== null && accountUsdc > 0n && (
          <div className="flex items-center gap-1">
            {[
              { label: "50%", num: 1n, den: 2n },
              { label: "75%", num: 3n, den: 4n },
              { label: "All", num: 1n, den: 1n },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyAccountBalancePreset(p.num, p.den)}
                className="rounded-[var(--r-xs)] border border-hairline bg-vellum px-2 py-0.5 font-mono text-[10.5px] text-ink hover:border-ink cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3 Numeric Limit Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <label
            htmlFor="protect-buffer-input"
            className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
          >
            Buffer (test USDC)
          </label>
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-[var(--r-xs)] border bg-paper px-3 py-2 transition-colors",
              !validation.canSubmit && validation.reason === "insufficient-usdc"
                ? "border-oxblood"
                : "border-hairline focus-within:border-ink",
            )}
          >
            <span className="font-display-num text-[20px] text-muted">$</span>
            <input
              id="protect-buffer-input"
              type="text"
              inputMode="decimal"
              value={bufferInput}
              onChange={(e) => onChangeBufferInput(e.target.value)}
              className="w-full min-w-0 bg-transparent font-mono text-[16px] font-medium text-ink tabular-nums focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="protect-per-call-input"
            className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
          >
            Limit per rescue
          </label>
          <div className="flex items-center gap-1.5 rounded-[var(--r-xs)] border border-hairline bg-paper px-3 py-2 focus-within:border-ink transition-colors">
            <span className="font-display-num text-[20px] text-muted">$</span>
            <input
              id="protect-per-call-input"
              type="text"
              inputMode="decimal"
              value={perCallInput}
              onChange={(e) => onChangePerCallInput(e.target.value)}
              className="w-full min-w-0 bg-transparent font-mono text-[16px] font-medium text-ink tabular-nums focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="protect-daily-cap-input"
            className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
          >
            Limit per day
          </label>
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-[var(--r-xs)] border bg-paper px-3 py-2 transition-colors",
              !validation.canSubmit && validation.reason === "daily-below-per-call"
                ? "border-oxblood"
                : "border-hairline focus-within:border-ink",
            )}
          >
            <span className="font-display-num text-[20px] text-muted">$</span>
            <input
              id="protect-daily-cap-input"
              type="text"
              inputMode="decimal"
              value={dailyCapInput}
              onChange={(e) => onChangeDailyCapInput(e.target.value)}
              className="w-full min-w-0 bg-transparent font-mono text-[16px] font-medium text-ink tabular-nums focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Warning LTV Selector + Helper Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
            Warning line
          </span>
          <div className="flex items-center gap-1">
            {WARNING_OPTIONS.map((bps) => {
              const selected = warningBps === bps;
              return (
                <button
                  key={bps}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeWarningBps(bps)}
                  className={cn(
                    "rounded-[var(--r-xs)] border px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors cursor-pointer",
                    selected
                      ? "border-ink bg-ink text-bone"
                      : "border-hairline bg-paper text-ink hover:border-ink",
                  )}
                >
                  {formatBps(bps)}
                </button>
              );
            })}
          </div>
        </div>

        <span className="font-mono text-[10.5px] text-muted tabular-nums">
          Helper {shortenAddress(PROTECT_HELPER_ADDRESS, 6, 4)} · repay only, 0 share withdraw
        </span>
      </div>

      {/* Validation / Shortfall Alert */}
      {!validation.canSubmit && (
        <div
          role="alert"
          className="border border-oxblood/45 bg-danger-fill/60 px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed text-ink tabular-nums"
        >
          <strong className="text-oxblood">
            {validation.reason === "insufficient-usdc"
              ? "Not enough test USDC in your Oriel account."
              : "Check Protect limits."}
          </strong>{" "}
          {validation.message}
        </div>
      )}

      {/* Honest rule description (never claims a bot is actively watching right now) */}
      <p className="text-[12.5px] leading-relaxed text-ink-2">
        Arming writes an on-chain rule allowing helper{" "}
        <code className="font-mono text-[11.5px] text-ink">
          {shortenAddress(PROTECT_HELPER_ADDRESS, 6, 4)}
        </code>{" "}
        to repay your loan from this buffer at{" "}
        {formatBps(Math.max(warningBps, DEFAULT_PROTECT_WARNING_BPS))} LTV or above. One signature;
        settings lock once you borrow.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          size={compact ? "md" : "lg"}
          loading={actionBusy}
          disabled={!validation.canSubmit}
          disabledReason={!validation.canSubmit ? validation.message : undefined}
          onClick={() => {
            if (!validation.canSubmit) return;
            onSubmitAction(validation.request);
            setEditingArmed(false);
          }}
        >
          {submitLabel}
        </Button>
        {showCancelEdit && (
          <Button variant="secondary" size="md" onClick={() => setEditingArmed(false)}>
            Cancel
          </Button>
        )}
        <span className="font-mono text-[11px] text-muted">1 wallet signature</span>
      </div>
    </div>
  );

  /* =====================================================================
     STATE A: LOAN OPEN, NOT ARMED (No dead button)
     ===================================================================== */
  if (armingMode === "unarmed-locked") {
    return (
      <RegistrationFrame surface="vellum" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono-label text-muted">PROTECT RULE · NOT ARMED</span>
          <WaxSeal label="Locked while loan is open" code="AccountLocked" tone="ochre" size="sm" />
        </div>

        <h3 className="font-display text-[24px] leading-tight text-ink">
          Protect must be armed before borrowing.
        </h3>

        <p className="text-[14px] leading-relaxed text-ink-2 max-w-[62ch]">
          Your Oriel account locks Protect rules whenever a loan is open so the reserved buffer and
          repayment limits cannot be changed under an active lien. Once this loan is repaid and
          closed, you can arm Protect before opening your next loan.
        </p>

        <div className="border-t border-hairline pt-3 font-mono text-[11px] text-muted">
          The simulator above still lets you test how much buffer you would want for your next loan.
        </div>
      </RegistrationFrame>
    );
  }

  /* =====================================================================
     STATE B: ARMED (Either locked by open loan OR editable when idle)
     ===================================================================== */
  if ((armingMode === "armed-editable" || armingMode === "armed-locked") && policy) {
    const isLocked = armingMode === "armed-locked";
    const dailyLeft =
      policy.dailyCap > policy.daySpent ? policy.dailyCap - policy.daySpent : 0n;

    return (
      <RegistrationFrame surface="vellum" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <WaxSeal label="Protect armed" tone="ok" size="sm" />
            {isLocked && <WaxSeal label="Locked during loan" tone="ochre" size="sm" />}
          </div>

          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted tabular-nums">
            <span>Helper</span>
            <a
              href={accountExplorerUrl(policy.helper)}
              target="_blank"
              rel="noreferrer noopener"
              className="text-ink hover:text-gilt-600 transition-colors"
            >
              {shortenAddress(policy.helper, 6, 4)}
            </a>
            <button
              type="button"
              onClick={() => void copyHelper(policy.helper)}
              aria-label="Copy helper address"
              className="text-muted hover:text-ink cursor-pointer"
            >
              {copiedHelper ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <h3 className="font-display text-[24px] leading-tight text-ink">
            Rule allows automatic rescue at{" "}
            {formatBps(Math.max(policy.warningBps, DEFAULT_PROTECT_WARNING_BPS))} LTV.
          </h3>
          <p className="text-[13.5px] leading-relaxed text-ink-2 max-w-[64ch]">
            Your Oriel account permits helper{" "}
            <code className="font-mono text-[12px] text-ink">
              {shortenAddress(policy.helper, 6, 4)}
            </code>{" "}
            to repay your loan from the reserved buffer within these limits. Zero permission to
            withdraw or transfer shares.
          </p>
        </div>

        {/* 4-Column Armed Policy Readout */}
        <dl className="grid grid-cols-2 lg:grid-cols-4 border border-hairline divide-y lg:divide-y-0 lg:divide-x divide-hairline bg-paper">
          <div className="p-3.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Buffer left
            </dt>
            <dd className="mt-1 font-mono text-[16px] font-medium text-ink tabular-nums">
              {formatUsdc(policy.buffer, 2)}
            </dd>
            <span className="block font-mono text-[10.5px] text-muted">reserved in account</span>
          </div>
          <div className="p-3.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Limit per rescue
            </dt>
            <dd className="mt-1 font-mono text-[16px] font-medium text-ink tabular-nums">
              {formatUsdc(policy.perCall, 2)}
            </dd>
            <span className="block font-mono text-[10.5px] text-muted">max single call</span>
          </div>
          <div className="p-3.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Daily limit
            </dt>
            <dd className="mt-1 font-mono text-[16px] font-medium text-ink tabular-nums">
              {formatUsdc(policy.dailyCap, 2)}
            </dd>
            <span className="block font-mono text-[10.5px] text-muted tabular-nums">
              {formatUsdc(dailyLeft, 2)} left today
            </span>
          </div>
          <div className="p-3.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Warning line
            </dt>
            <dd className="mt-1 font-mono text-[16px] font-medium text-gilt-600 tabular-nums">
              {formatBps(Math.max(policy.warningBps, DEFAULT_PROTECT_WARNING_BPS))}
            </dd>
            <span className="block font-mono text-[10.5px] text-muted">foreclosure 90.00%</span>
          </div>
        </dl>

        {/* Last Rescue Readout */}
        <div className="flex flex-wrap items-center justify-between gap-2 border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[11.5px] tabular-nums">
          <span className="text-muted">Last rescue</span>
          {lastRescue ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-ok font-medium">
                {formatUsdc(lastRescue.paid, 2)} repaid (Loan #{lastRescue.loanId})
              </span>
              <span className="text-muted">{formatActivityTimestamp(lastRescue.at)}</span>
              <a
                href={txExplorerUrl(lastRescue.txHash)}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-ink underline underline-offset-4 hover:text-gilt-600"
              >
                <span>Ledger {lastRescue.ledger}</span>
                <ArrowUpRightIcon size={11} />
              </a>
            </div>
          ) : (
            <span className="text-ink-2">No rescue recorded in searched window</span>
          )}
        </div>

        {/* Locked vs Editable footer */}
        {isLocked ? (
          <div className="border border-ochre-text/40 bg-warn-fill/45 px-4 py-3 text-[13px] leading-relaxed text-ink">
            <strong>Settings are locked until the loan closes.</strong> Your reserved buffer of{" "}
            <span className="font-mono tabular-nums">{formatUsdc(policy.buffer, 2)}</span> stays
            protected while this loan is open and cannot be edited or disarmed until full repayment.
          </div>
        ) : editingArmed ? (
          <div className="border-t border-hairline pt-4">
            {renderFormFields("Update Protect rule", true)}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setEditingArmed(true)}>
              Change limits
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={actionBusy}
              onClick={() => onSubmitAction({ kind: "disarm_protect" })}
            >
              Disarm Protect
            </Button>
          </div>
        )}
      </RegistrationFrame>
    );
  }

  /* =====================================================================
     STATE C: NO LOAN, NOT ARMED (Ready to arm in 1 signature)
     ===================================================================== */
  return (
    <RegistrationFrame surface="vellum" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono-label text-gilt-600">ARM PROTECT · BEFORE BORROWING</span>
        <WaxSeal label="Not armed" tone="ink" size="sm" />
      </div>

      {!compact && (
        <div className="space-y-1">
          <h3 className="font-display text-[24px] leading-tight text-ink">
            Reserve a USDC buffer for automatic rescue repayments.
          </h3>
          <p className="text-[13.5px] leading-relaxed text-ink-2 max-w-[62ch]">
            Set how much test USDC stays reserved in your Oriel account and the maximum the helper
            can repay per call and per day.
          </p>
        </div>
      )}

      {renderFormFields("Arm Protect")}
    </RegistrationFrame>
  );
}
