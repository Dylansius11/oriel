"use client";

import type { OnboardStatus, OnboardStep } from "@oriel/sdk/demo";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOwnerCallAction } from "../../lib/data/hooks";
import {
  formatGrantAmount,
  postOnboard,
  resolveMoveInState,
  resolveSignFailureNotice,
} from "../../lib/data/wave1-logic";
import { type MoveInLandedReceipt, MoveInScreen } from "./MoveInScreen";
import { OwnerCallSheet } from "./OwnerCallSheet";

export interface MoveInFlowProps {
  ownerAddress: string;
  orielAddress: string | null;
  accountDeployed: boolean;
  wrongNetwork: boolean;
  checking: boolean;
  onboardStatus: OnboardStatus | undefined;
  walletShares: bigint | null;
  walletUsdc: bigint | null;
  accountShares: bigint | null;
  accountUsdc: bigint | null;
  balancesLoading: boolean;
  balancesError: boolean;
  hasActiveLoan: boolean;
  addingMoreShares: boolean;
  onHoldReceiptChange: (holding: boolean) => void;
  onRecordReceipt?: (item: {
    title: string;
    detail: string;
    hash: string;
    ledger: number;
  }) => void;
  onRecheckNetwork: () => void;
  onRefreshReads: () => Promise<void>;
  onExitToVault: () => void;
}

/**
 * Owns Move in state, POST /api/onboard orchestration, rate-limit countdown,
 * wallet signing via the shared OwnerCallSheet, and landed receipt state.
 */
export function MoveInFlow({
  ownerAddress,
  orielAddress,
  accountDeployed,
  wrongNetwork,
  checking,
  onboardStatus,
  walletShares,
  walletUsdc,
  accountShares,
  accountUsdc,
  balancesLoading,
  balancesError,
  hasActiveLoan,
  addingMoreShares,
  onHoldReceiptChange,
  onRecordReceipt,
  onRecheckNetwork,
  onRefreshReads,
  onExitToVault,
}: MoveInFlowProps) {
  const [fundingInProgress, setFundingInProgress] = useState(false);
  const [fundingStageHint, setFundingStageHint] = useState<string | null>(null);
  const [onboardSteps, setOnboardSteps] = useState<ReadonlyArray<OnboardStep>>([]);
  const [onboardError, setOnboardError] = useState<string | null>(null);
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0);
  const [hasTriggeredPost, setHasTriggeredPost] = useState(false);
  const [signErrorNotice, setSignErrorNotice] = useState<string | null>(null);
  const [landedReceipt, setLandedReceipt] = useState<MoveInLandedReceipt | null>(null);
  const pendingMoveAmountRef = useRef<string>("");

  const handleRunOnboardPost = useCallback(
    async (stageHint?: string) => {
      setOnboardError(null);
      setSignErrorNotice(null);
      setHasTriggeredPost(true);
      setFundingInProgress(true);
      setFundingStageHint(
        stageHint ?? "Preparing your Oriel account and delivering test tokens on Stellar Testnet...",
      );
      try {
        const res = await postOnboard(ownerAddress);
        if (res.kind === "success") {
          setOnboardSteps(res.steps);
          setRateLimitSeconds(0);
          await onRefreshReads();
        } else if (res.kind === "rate-limited") {
          setRateLimitSeconds(res.retryAfterSeconds);
        } else {
          setOnboardError(res.message);
          await onRefreshReads();
        }
      } finally {
        setFundingInProgress(false);
        setFundingStageHint(null);
      }
    },
    [onRefreshReads, ownerAddress],
  );

  const ownerCall = useOwnerCallAction({
    onLanded: async (landed) => {
      onRecordReceipt?.({
        title: landed.descriptor.title,
        detail: landed.descriptor.summary,
        hash: landed.hash,
        ledger: landed.ledger,
      });

      if (landed.descriptor.kind === "add_test_assets") {
        const grant = onboardStatus?.enabled ? onboardStatus.grant : undefined;
        const deliveryMsg = grant
          ? `Trustlines confirmed. Delivering ${formatGrantAmount(grant.shares)} test ORSH, ${formatGrantAmount(grant.walletUsdc)} test USDC to your wallet, and ${formatGrantAmount(grant.accountUsdc)} test USDC to your Oriel account...`
          : "Trustlines confirmed. Authorizing wallet and delivering your test tokens...";
        void handleRunOnboardPost(deliveryMsg);
      } else if (landed.descriptor.kind === "move_in") {
        const moved =
          pendingMoveAmountRef.current || landed.descriptor.amounts[0]?.value || "test ORSH";
        const display = moved.includes("ORSH") ? `+${moved}` : `+${moved} test ORSH`;
        setLandedReceipt({
          amountDisplay: display,
          hash: landed.hash,
          ledger: landed.ledger,
        });
        onHoldReceiptChange(true);
      }
    },
  });

  // Countdown timer when rate-limited
  useEffect(() => {
    if (rateLimitSeconds <= 0) return;
    const id = window.setInterval(() => {
      setRateLimitSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [rateLimitSeconds]);

  // Surface inline sign failure notice: declined text only for wallet-rejected, otherwise state.message
  useEffect(() => {
    if (
      ownerCall.state.phase === "failed" &&
      ownerCall.state.stage === "sign" &&
      (ownerCall.state.descriptor.kind === "add_test_assets" ||
        ownerCall.state.descriptor.kind === "move_in")
    ) {
      setSignErrorNotice(resolveSignFailureNotice(ownerCall.state.reason, ownerCall.state.message));
    }
  }, [ownerCall.state]);

  // Auto-dismiss sheet after add_test_assets or move_in lands so Move in advances smoothly
  useEffect(() => {
    if (
      ownerCall.state.phase === "landed" &&
      (ownerCall.state.descriptor.kind === "add_test_assets" ||
        ownerCall.state.descriptor.kind === "move_in")
    ) {
      ownerCall.cancel();
    }
  }, [ownerCall]);

  const resolved = resolveMoveInState({
    wrongNetwork,
    checking,
    fundingInProgress,
    rateLimitSeconds,
    justLanded: Boolean(landedReceipt),
    explicitAddMore: addingMoreShares,
    onboardStatus,
    accountDeployed,
    walletShares,
    accountShares,
    hasActiveLoan,
    hasTriggeredPostThisSession: hasTriggeredPost,
  });

  const effectiveOrielAddr =
    orielAddress ?? (onboardStatus?.enabled ? onboardStatus.account : null);

  return (
    <>
      <MoveInScreen
        phase={resolved.phase}
        ownerAddress={ownerAddress}
        orielAddress={effectiveOrielAddr}
        accountDeployed={accountDeployed}
        walletShares={walletShares}
        walletUsdc={walletUsdc}
        accountShares={accountShares}
        accountUsdc={accountUsdc}
        balancesLoading={balancesLoading}
        balancesError={balancesError}
        grant={onboardStatus?.enabled ? onboardStatus.grant : undefined}
        resumed={resolved.resumed}
        skippedFundingBecauseWalletFunded={resolved.skippedFundingBecauseWalletFunded}
        serverSteps={onboardSteps}
        fundingStageHint={fundingStageHint}
        serverDisabledReason={
          onboardStatus && !onboardStatus.enabled ? onboardStatus.reason : null
        }
        rateLimitSeconds={rateLimitSeconds}
        walletRejectedNotice={signErrorNotice}
        onboardError={onboardError}
        landedReceipt={landedReceipt}
        addingMoreMode={addingMoreShares}
        onGetTestFunds={() => void handleRunOnboardPost()}
        onSignTrustlines={() => {
          setSignErrorNotice(null);
          void ownerCall.simulate({ kind: "add_test_assets" });
        }}
        onMoveSharesIn={(amount) => {
          if (!effectiveOrielAddr) return;
          setSignErrorNotice(null);
          pendingMoveAmountRef.current = amount;
          void ownerCall.simulate({
            kind: "move_in",
            amount,
            destination: effectiveOrielAddr,
          });
        }}
        onRecheckNetwork={onRecheckNetwork}
        onRetryReads={() => void onRefreshReads()}
        onContinueToVault={() => {
          setLandedReceipt(null);
          onHoldReceiptChange(false);
          onExitToVault();
          void onRefreshReads();
        }}
        onBackToVault={() => {
          setLandedReceipt(null);
          onHoldReceiptChange(false);
          onExitToVault();
        }}
      />

      {ownerCall.state.phase !== "idle" && (
        <OwnerCallSheet
          state={ownerCall.state}
          onApprove={() => void ownerCall.approveAndSubmit()}
          onCancel={() => ownerCall.cancel()}
        />
      )}
    </>
  );
}
