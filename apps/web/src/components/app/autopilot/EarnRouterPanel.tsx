"use client";

import type { EarnPositions, Strategy } from "@oriel/sdk/autopilot";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useAppSession } from "../../../lib/data/app-state";
import {
  fetchEarnPositions,
  fetchRankedStrategies,
  resolveEarnPreviewSnapshot,
} from "../../../lib/data/autopilot/earn-client";
import type { EarnLimitStep, EarnStrategyRow } from "../../../lib/data/autopilot/earn-logic";
import { useOwnerCallAction } from "../../../lib/data/hooks";
import { getPreparedStrategyWithdrawal } from "../../../lib/data/owner-call-machine";
import { useWallet } from "../../../lib/data/wallet-context";
import { OwnerCallSheet } from "../OwnerCallSheet";
import { EarnRouterView, type PendingLimitSequence } from "./EarnRouterView";

export interface EarnRouterPanelProps {
  accountAddress: string | null;
  hasOpenLoan: boolean;
  previewState: string | null;
  /** Protect armed with the Oriel helper. Null while the policy is unknown. */
  protectArmed: boolean | null;
}

/**
 * Connected Earn Router panel mounted under Protect inside the Vault Autopilot tab.
 * Uses @oriel/sdk/autopilot reads (getStrategies, getEarnPositions) and the shared
 * useOwnerCallAction + OwnerCallSheet review/sign/submit pipeline.
 * Previews are active strictly when ORIEL_PREVIEW_ENABLED is true.
 */
export function EarnRouterPanel({
  accountAddress,
  hasOpenLoan,
  previewState,
  protectArmed,
}: EarnRouterPanelProps) {
  const { mode } = useAppSession();
  const { session, isFixtureSession, openModal } = useWallet();
  const queryClient = useQueryClient();

  const preview = resolveEarnPreviewSnapshot(previewState);
  const isLiveMode = mode === "testnet";
  const walletConnected =
    preview?.walletConnected ?? (Boolean(session) && !isFixtureSession && Boolean(accountAddress));
  const canExecuteLive =
    preview?.canExecuteLive ?? (isLiveMode && Boolean(session) && !isFixtureSession);
  const effectiveHasOpenLoan = preview?.hasOpenLoan ?? hasOpenLoan;

  const [postFullExitStrategy, setPostFullExitStrategy] = useState<string | null>(
    preview?.postFullExitStrategy ?? null,
  );
  const [pendingLimitSequence, setPendingLimitSequence] = useState<PendingLimitSequence | null>(
    null,
  );
  const activeSequenceRef = useRef<PendingLimitSequence | null>(null);

  const strategiesQuery = useQuery<Strategy[]>({
    queryKey: ["oriel", "autopilot", "strategies"],
    enabled: !preview,
    staleTime: 30_000,
    queryFn: fetchRankedStrategies,
  });

  const positionsQuery = useQuery<EarnPositions>({
    queryKey: ["oriel", "autopilot", "earn-positions", accountAddress ?? "none"],
    enabled: !preview && Boolean(accountAddress),
    staleTime: 10_000,
    queryFn: async () => {
      if (!accountAddress) {
        return { idleUsdc: 0n, positions: [] };
      }
      return fetchEarnPositions(accountAddress);
    },
  });

  const refreshEarn = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["oriel", "autopilot"] });
    await positionsQuery.refetch();
  }, [queryClient, positionsQuery]);

  const ownerCall = useOwnerCallAction({
    onLanded: async (landed) => {
      // 1. Advance multi-signature limit sequence if one is active
      if (landed.descriptor.kind === "set_earn_limit" && activeSequenceRef.current) {
        const current = activeSequenceRef.current;
        const remaining = current.remainingSteps.slice(1);
        if (remaining.length > 0) {
          const nextSeq: PendingLimitSequence = {
            completedCount: current.completedCount + 1,
            totalCount: current.totalCount,
            remainingSteps: remaining,
          };
          activeSequenceRef.current = nextSeq;
          setPendingLimitSequence(nextSeq);
        } else {
          activeSequenceRef.current = null;
          setPendingLimitSequence(null);
        }
      }

      // 2. If a full withdrawal ("withdraw all") landed, re-read getEarnPositions
      //    and track the strategy so any accrued remainder triggers "Collect remainder".
      const withdrawal = getPreparedStrategyWithdrawal(landed.prepared);
      if (landed.descriptor.kind === "strategy_withdraw" && withdrawal?.fullExit) {
        setPostFullExitStrategy(withdrawal.strategy);
      } else if (landed.descriptor.kind === "strategy_deposit") {
        setPostFullExitStrategy(null);
      }

      await refreshEarn();
    },
  });

  const runLimitStep = useCallback(
    async (step: EarnLimitStep) => {
      await ownerCall.simulate({
        kind: "set_earn_limit",
        strategy: step.strategy,
        strategyName: step.strategyName,
        cap: step.cap,
        totalCap: step.totalCap,
      });
    },
    [ownerCall],
  );

  const handleStartLimitPlan = useCallback(
    (steps: ReadonlyArray<EarnLimitStep>) => {
      if (steps.length === 0) return;
      if (!canExecuteLive) {
        openModal();
        return;
      }
      if (steps.length > 1) {
        const seq: PendingLimitSequence = {
          completedCount: 0,
          totalCount: steps.length,
          remainingSteps: steps,
        };
        activeSequenceRef.current = seq;
        setPendingLimitSequence(seq);
      } else {
        activeSequenceRef.current = null;
        setPendingLimitSequence(null);
      }
      void runLimitStep(steps[0]);
    },
    [canExecuteLive, openModal, runLimitStep],
  );

  const handleContinueLimitSequence = useCallback(() => {
    const seq = activeSequenceRef.current;
    if (!seq || seq.remainingSteps.length === 0) {
      setPendingLimitSequence(null);
      return;
    }
    void runLimitStep(seq.remainingSteps[0]);
  }, [runLimitStep]);

  const handleDismissLimitSequence = useCallback(() => {
    activeSequenceRef.current = null;
    setPendingLimitSequence(null);
  }, []);

  const handleDeposit = useCallback(
    (row: EarnStrategyRow, amount: bigint) => {
      if (!canExecuteLive) {
        openModal();
        return;
      }
      void ownerCall.simulate({
        kind: "strategy_deposit",
        strategy: row.address,
        strategyName: row.name,
        amount,
      });
    },
    [canExecuteLive, openModal, ownerCall],
  );

  const handleWithdrawPartial = useCallback(
    (row: EarnStrategyRow, amount: bigint) => {
      if (!canExecuteLive) {
        openModal();
        return;
      }
      void ownerCall.simulate({
        kind: "strategy_withdraw",
        strategy: row.address,
        strategyName: row.name,
        amount,
      });
    },
    [canExecuteLive, openModal, ownerCall],
  );

  const handleWithdrawAll = useCallback(
    (row: EarnStrategyRow) => {
      if (!canExecuteLive) {
        openModal();
        return;
      }
      void ownerCall.simulate({
        kind: "strategy_withdraw",
        strategy: row.address,
        strategyName: row.name,
        all: true,
      });
    },
    [canExecuteLive, openModal, ownerCall],
  );

  const strategies = preview ? preview.strategies : (strategiesQuery.data ?? []);
  const strategiesLoading = !preview && strategiesQuery.isPending;
  const strategiesError = preview
    ? preview.strategiesError
    : strategiesQuery.isError
      ? strategiesQuery.error instanceof Error
        ? strategiesQuery.error.message
        : "Could not load Earn strategies from testnet."
      : null;

  const earn = preview ? preview.earn : (positionsQuery.data ?? null);
  const positionsLoading = !preview && Boolean(accountAddress) && positionsQuery.isPending;
  const positionsError = preview
    ? preview.positionsError
    : accountAddress && positionsQuery.isError
      ? positionsQuery.error instanceof Error
        ? positionsQuery.error.message
        : "Could not read your Earn positions from testnet."
      : null;

  return (
    <>
      <EarnRouterView
        protectArmed={preview ? preview.protectArmed : protectArmed}
        walletConnected={walletConnected}
        canExecuteLive={canExecuteLive}
        hasOpenLoan={effectiveHasOpenLoan}
        strategies={strategies}
        strategiesLoading={strategiesLoading}
        strategiesError={strategiesError}
        earn={earn}
        positionsLoading={positionsLoading}
        positionsError={positionsError}
        postFullExitStrategy={preview?.postFullExitStrategy ?? postFullExitStrategy}
        pendingLimitSequence={pendingLimitSequence}
        initialRiskMode={preview?.initialRiskMode}
        initialLimitInput={preview?.initialLimitInput}
        onRetryReads={() => {
          void strategiesQuery.refetch();
          if (accountAddress) void positionsQuery.refetch();
        }}
        onConnectWallet={openModal}
        onStartLimitPlan={handleStartLimitPlan}
        onContinueLimitSequence={handleContinueLimitSequence}
        onDismissLimitSequence={handleDismissLimitSequence}
        onDeposit={handleDeposit}
        onWithdrawPartial={handleWithdrawPartial}
        onWithdrawAll={handleWithdrawAll}
      />

      <OwnerCallSheet
        state={ownerCall.state}
        onApprove={() => void ownerCall.approveAndSubmit()}
        onCancel={() => ownerCall.cancel()}
      />
    </>
  );
}
