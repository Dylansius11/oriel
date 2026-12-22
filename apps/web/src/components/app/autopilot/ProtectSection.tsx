"use client";

import type { Autopilot } from "@oriel/sdk";
import type { AutopilotEvent } from "@oriel/sdk/autopilot";
import { useEffect, useMemo, useState } from "react";
import { useBorrowDraft } from "../../../lib/data/autopilot/protect-draft";
import { useAutopilotActivity } from "../../../lib/data/autopilot/protect-hooks";
import {
  computeProtectPrefill,
  DEFAULT_PROTECT_WARNING_BPS,
  USDC_UNIT,
} from "../../../lib/data/autopilot/protect-logic";
import type { OwnerActionRequest } from "../../../lib/data/owner-call-machine";
import { formatAmount7Plain, ORIEL_PREVIEW_ENABLED } from "../../../lib/data/wave1-logic";
import { computeMaxBorrow, parseUnits } from "../../../lib/format";
import { ProtectActivityList } from "./ProtectActivityList";
import { ProtectArmingForm } from "./ProtectArmingForm";
import { resolveProtectPreviewState } from "./ProtectPreview";
import { ProtectSimulator } from "./ProtectSimulator";

const ORIG_FEE_BPS = 25;

export interface ProtectSectionProps {
  isLiveMode: boolean;
  accountAddress: string | null;
  hasOpenLoan: boolean;
  sharesRaw: bigint;
  debtRaw: bigint;
  anchoredNavRaw: bigint;
  accountUsdcRaw: bigint | null;
  accountBalancesLoading: boolean;
  accountBalancesError: boolean;
  policy: Autopilot | null;
  policyLoading: boolean;
  policyError: boolean;
  onRetryPolicy: () => void;
  actionBusy: boolean;
  previewParam: string | null;
  onSubmitAction: (
    request: Extract<OwnerActionRequest, { kind: "arm_protect" | "disarm_protect" }>,
  ) => void;
}

/**
 * Vault Autopilot Part 1: Protect (automatic rescue repayments).
 * Combines the interactive ProtectSimulator, live ProtectArmingForm, and on-chain
 * ProtectActivityList with bidirectional buffer syncing.
 */
export function ProtectSection({
  isLiveMode,
  accountAddress,
  hasOpenLoan,
  sharesRaw,
  debtRaw,
  anchoredNavRaw,
  accountUsdcRaw,
  accountBalancesLoading,
  accountBalancesError,
  policy,
  policyLoading,
  policyError,
  onRetryPolicy,
  actionBusy,
  previewParam,
  onSubmitAction,
}: ProtectSectionProps) {
  const preview = ORIEL_PREVIEW_ENABLED ? resolveProtectPreviewState(previewParam) : null;
  const borrowDraft = useBorrowDraft(accountAddress);
  const activityQuery = useAutopilotActivity(preview ? null : accountAddress, 15);

  const effectivePolicy = preview ? preview.policy : policy;
  const effectiveHasOpenLoan = preview ? preview.hasOpenLoan : hasOpenLoan;
  const effectiveAccountUsdc = preview ? preview.accountUsdc : accountUsdcRaw;
  const effectiveActivity = preview ? preview.activity : (activityQuery.data ?? null);

  const initialPrefill = useMemo(
    () => computeProtectPrefill(effectiveAccountUsdc),
    [effectiveAccountUsdc],
  );

  const [bufferInput, setBufferInput] = useState(
    () => preview?.initialBufferOverride ?? initialPrefill.bufferInput,
  );
  const [perCallInput, setPerCallInput] = useState(
    () => preview?.initialPerCallOverride ?? initialPrefill.perCallInput,
  );
  const [dailyCapInput, setDailyCapInput] = useState(
    () => preview?.initialDailyCapOverride ?? initialPrefill.dailyCapInput,
  );
  const [warningBps, setWarningBps] = useState(DEFAULT_PROTECT_WARNING_BPS);
  const [userEditedForm, setUserEditedForm] = useState(Boolean(preview?.initialBufferOverride));
  const [simBufferOverride, setSimBufferOverride] = useState<bigint | null>(null);

  const previewBufferOverride = preview?.initialBufferOverride;
  const previewPerCallOverride = preview?.initialPerCallOverride;
  const previewDailyCapOverride = preview?.initialDailyCapOverride;

  // Sync defaults once live policy or account USDC arrives (until the user edits the form)
  useEffect(() => {
    if (previewBufferOverride) {
      setBufferInput(previewBufferOverride);
      if (previewPerCallOverride) setPerCallInput(previewPerCallOverride);
      if (previewDailyCapOverride) setDailyCapInput(previewDailyCapOverride);
      return;
    }
    if (userEditedForm) return;
    if (effectivePolicy?.enabled) {
      setBufferInput(formatAmount7Plain(effectivePolicy.buffer));
      setPerCallInput(formatAmount7Plain(effectivePolicy.perCall));
      setDailyCapInput(formatAmount7Plain(effectivePolicy.dailyCap));
      setWarningBps(Math.max(effectivePolicy.warningBps, DEFAULT_PROTECT_WARNING_BPS));
      return;
    }
    const next = computeProtectPrefill(effectiveAccountUsdc);
    setBufferInput(next.bufferInput);
    setPerCallInput(next.perCallInput);
    setDailyCapInput(next.dailyCapInput);
  }, [
    effectiveAccountUsdc,
    effectivePolicy,
    previewBufferOverride,
    previewDailyCapOverride,
    previewPerCallOverride,
    userEditedForm,
  ]);

  const parsedFormBuffer = parseUnits(bufferInput, 7) ?? 0n;
  const parsedFormPerCall = parseUnits(perCallInput, 7) ?? 0n;
  const parsedFormDailyCap = parseUnits(dailyCapInput, 7) ?? 0n;

  // Simulator reads live armed policy (or user's preview chip), or live form inputs when unarmed
  const isArmed = Boolean(effectivePolicy?.enabled);
  const simBuffer =
    simBufferOverride !== null
      ? simBufferOverride
      : isArmed && effectivePolicy
        ? effectivePolicy.buffer
        : parsedFormBuffer;
  const simPerCall =
    simBufferOverride !== null
      ? simBufferOverride > 0n
        ? simBufferOverride / 2n || simBufferOverride
        : 0n
      : isArmed && effectivePolicy
        ? effectivePolicy.perCall
        : parsedFormPerCall > 0n
          ? parsedFormPerCall
          : simBuffer;
  const simDailyCap =
    simBufferOverride !== null
      ? simBufferOverride
      : isArmed && effectivePolicy
        ? effectivePolicy.dailyCap
        : parsedFormDailyCap > 0n
          ? parsedFormDailyCap
          : simBuffer;
  const simWarningBps =
    isArmed && effectivePolicy
      ? Math.max(effectivePolicy.warningBps, DEFAULT_PROTECT_WARNING_BPS)
      : warningBps;

  // When no open loan exists, project from Borrow draft if present, else a 75% LTV sample on real shares
  const simulatorPosition = useMemo(() => {
    const safeNav = anchoredNavRaw > 0n ? anchoredNavRaw : 10_000_000n;
    if (effectiveHasOpenLoan && debtRaw > 0n) {
      return {
        shares: sharesRaw,
        debt: debtRaw,
        isProjection: false,
        sourceLabel: undefined,
      };
    }

    if (borrowDraft) {
      try {
        const draftDebt = BigInt(borrowDraft.totalDebtRaw);
        const draftShares = BigInt(borrowDraft.pledgeSharesRaw);
        if (draftDebt > 0n && draftShares > 0n) {
          return {
            shares: sharesRaw > 0n ? sharesRaw : draftShares,
            debt: draftDebt,
            isProjection: true,
            sourceLabel: "Projection from Borrow",
          };
        }
      } catch {
        // Ignore malformed storage draft
      }
    }

    const effectiveShares = sharesRaw > 0n ? sharesRaw : 120_000n * USDC_UNIT;
    const sampleDraw = computeMaxBorrow(effectiveShares, safeNav, 7500, ORIG_FEE_BPS);
    const sampleFee = (sampleDraw * BigInt(ORIG_FEE_BPS) + 9_999n) / 10_000n;
    return {
      shares: effectiveShares,
      debt: sampleDraw + sampleFee,
      isProjection: true,
      sourceLabel: "Projection · 75% LTV example",
    };
  }, [anchoredNavRaw, borrowDraft, debtRaw, effectiveHasOpenLoan, sharesRaw]);

  const lastRescue = useMemo<Extract<AutopilotEvent, { kind: "rescue" }> | null>(() => {
    if (!effectiveActivity) return null;
    for (const ev of effectiveActivity.events) {
      if (ev.kind === "rescue") return ev;
    }
    return null;
  }, [effectiveActivity]);

  const handleSelectSimulatorBuffer = (nextBuffer: bigint) => {
    if (isArmed) {
      setSimBufferOverride(effectivePolicy && nextBuffer === effectivePolicy.buffer ? null : nextBuffer);
      return;
    }
    setUserEditedForm(true);
    setSimBufferOverride(null);
    const plain = formatAmount7Plain(nextBuffer);
    setBufferInput(plain);
    setDailyCapInput(plain);
    const half = nextBuffer / 2n;
    setPerCallInput(formatAmount7Plain(half > 0n ? half : nextBuffer));
  };

  const simulator = (
    <ProtectSimulator
      shares={simulatorPosition.shares}
      debt={simulatorPosition.debt}
      anchoredNav={anchoredNavRaw > 0n ? anchoredNavRaw : 10_000_000n}
      buffer={simBuffer}
      perCall={simPerCall}
      dailyCap={simDailyCap}
      warningBps={simWarningBps}
      isProjection={simulatorPosition.isProjection}
      projectionSourceLabel={simulatorPosition.sourceLabel}
      armedBuffer={isArmed && effectivePolicy ? effectivePolicy.buffer : null}
      onSelectBuffer={handleSelectSimulatorBuffer}
      initialNavOverride={preview?.initialNav ?? null}
    />
  );

  return (
    <section aria-label="Protect automatic rescue" className="space-y-5">
      {/* Clear Part 1 Header distinguishing Protect from Earn */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-1 border-b border-hairline">
        <div>
          <span className="font-mono-label text-gilt-600">Automatic repayment</span>
          <h2 className="mt-1 font-display text-[clamp(24px,2.4vw,30px)] leading-tight text-ink">
            Repays your loan before shares are taken
          </h2>
        </div>
        <span className="font-mono text-[11px] text-muted">
          The helper can only repay. It cannot take shares.
        </span>
      </div>

      {/* The price drop simulator teaches first; once armed, your own rule comes first. */}
      {!isArmed && simulator}

      {/* Arming Form / Armed Policy Ledger */}
      <ProtectArmingForm
        policy={effectivePolicy}
        policyLoading={!preview && isLiveMode && policyLoading}
        policyError={!preview && isLiveMode && policyError}
        onRetryPolicy={onRetryPolicy}
        hasOpenLoan={effectiveHasOpenLoan}
        accountUsdc={effectiveAccountUsdc}
        accountUsdcLoading={!preview && isLiveMode && accountBalancesLoading}
        accountUsdcError={!preview && isLiveMode && accountBalancesError}
        lastRescue={lastRescue}
        bufferInput={bufferInput}
        perCallInput={perCallInput}
        dailyCapInput={dailyCapInput}
        warningBps={warningBps}
        onChangeBufferInput={(v) => {
          setUserEditedForm(true);
          setSimBufferOverride(null);
          setBufferInput(v);
        }}
        onChangePerCallInput={(v) => {
          setUserEditedForm(true);
          setSimBufferOverride(null);
          setPerCallInput(v);
        }}
        onChangeDailyCapInput={(v) => {
          setUserEditedForm(true);
          setSimBufferOverride(null);
          setDailyCapInput(v);
        }}
        onChangeWarningBps={(bps) => {
          setUserEditedForm(true);
          setWarningBps(bps);
        }}
        checkBalance={Boolean(preview) || isLiveMode}
        actionBusy={actionBusy}
        onSubmitAction={onSubmitAction}
      />

      {isArmed && simulator}

      {/* On-chain Activity Feed (real events only) */}
      <ProtectActivityList
        activity={effectiveActivity}
        isLoading={!preview && isLiveMode && activityQuery.isLoading}
        isError={!preview && isLiveMode && activityQuery.isError}
        onRetry={() => void activityQuery.refetch()}
      />
    </section>
  );
}
