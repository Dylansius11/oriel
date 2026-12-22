"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppSession } from "../../../lib/data/app-state";
import {
  useOrielActiveLoan,
  useOrielPosition,
  usePreviewQueryParam,
} from "../../../lib/data/hooks";
import {
  createBrowserGuardianKey,
  dispatchSafeguardBuild,
  exportBrowserGuardianKey,
  fetchTouchstoneConfig,
  importBrowserGuardianKey,
  postTouchstoneCheck,
  readClawbackClock,
  readGuardianConfig,
  readQueuedPayments,
  runClawbackExecuteSimulation,
} from "../../../lib/data/safeguards/client";
import { SafeguardCallController } from "../../../lib/data/safeguards/logic";
import { CLAWBACK_RECORDED } from "../../../lib/data/safeguards/receipts";
import type {
  ClawbackClock,
  ClawbackSimulateResult,
  Guardian,
  QueuedPayment,
  SafeguardActionRequest,
  SafeguardCallState,
  TouchstoneStatus,
} from "../../../lib/data/safeguards/types";
import { useWallet } from "../../../lib/data/wallet-context";
import { ORIEL_PREVIEW_ENABLED } from "../../../lib/data/wave1-logic";
import { ClawbackClockSection } from "./ClawbackClockSection";
import { GuardianSection } from "./GuardianSection";
import { OtherProofsList } from "./OtherProofsList";
import { RouteSection } from "./RouteSection";
import { SafeguardsActionSheet } from "./SafeguardsActionSheet";
import { type TouchstoneAnswerState, TouchstoneInstrument } from "./TouchstoneInstrument";

const DEV_PREVIEW_NOW = 1_798_000_000;

interface DevShotOverride {
  touchstoneConfig?: TouchstoneStatus;
  touchstoneAnswer?: TouchstoneAnswerState;
  touchstonePoolLabel?: "deep" | "thin";
  touchstoneSpotPrice?: string;
  clawback?: ClawbackClock;
  clawbackSims?: Record<string, ClawbackSimulateResult>;
  guardianWalletConnected?: boolean;
  guardianCanExecuteLive?: boolean;
  guardianHasOpenLoan?: boolean;
  guardianConfig?: Guardian;
  guardianQueue?: ReadonlyArray<QueuedPayment>;
  guardianStepState?: { generatedFingerprint?: string; downloaded?: boolean };
}

function resolveDevShotOverride(shot: string | null): DevShotOverride | null {
  if (!ORIEL_PREVIEW_ENABLED || !shot) return null;

  const liveTouchstoneConfig: TouchstoneStatus = {
    enabled: true,
    navPrice: "1.0000",
    pools: [
      { id: "DEEP", label: "deep", minDepthUsdc: "100000", maxBandBps: 500 },
      { id: "THIN", label: "thin", minDepthUsdc: "100000", maxBandBps: 500 },
    ],
  };

  const sampleClawbackActions: ClawbackClock = {
    delaySeconds: 86_400,
    tokenAddress: CLAWBACK_RECORDED.demoTokenSac,
    actions: [
      {
        id: "1",
        kind: "Freeze",
        target: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
        amount: 0n,
        reason: "Compliance review requested for demo holder account.",
        proposedAt: DEV_PREVIEW_NOW - 14_400,
        executeAfter: DEV_PREVIEW_NOW + 72_000,
        status: "waiting",
      },
      {
        id: "2",
        kind: "Clawback",
        target: "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ",
        amount: 250_000_000_000n,
        reason: "Court-ordered recovery window elapsed on demo token.",
        proposedAt: DEV_PREVIEW_NOW - 90_000,
        executeAfter: DEV_PREVIEW_NOW - 3_600,
        status: "ready",
      },
      {
        id: "3",
        kind: "Unfreeze",
        target: "GDY66MLGUNONTQ5R4A536MBA6TIFUN7UPRFB5E3MBM2HVUM52DMSKVKU",
        amount: 0n,
        reason: "Review cleared and holder authorization restored.",
        proposedAt: DEV_PREVIEW_NOW - 180_000,
        executeAfter: DEV_PREVIEW_NOW - 93_600,
        status: "executed",
      },
      {
        id: "4",
        kind: "Freeze",
        target: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
        amount: 0n,
        reason: "Superseded announcement withdrawn by demo issuer.",
        proposedAt: DEV_PREVIEW_NOW - 120_000,
        executeAfter: DEV_PREVIEW_NOW - 33_600,
        status: "cancelled",
      },
    ],
  };

  const sampleQueue: ReadonlyArray<QueuedPayment> = [
    {
      id: "11",
      recipient: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
      amount: 120_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW + 2_745,
      status: "waiting",
    },
    {
      id: "10",
      recipient: "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ",
      amount: 75_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW - 600,
      status: "ready",
    },
    {
      id: "9",
      recipient: "GDY66MLGUNONTQ5R4A536MBA6TIFUN7UPRFB5E3MBM2HVUM52DMSKVKU",
      amount: 20_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW - 7_200,
      status: "executed",
    },
    {
      id: "8",
      recipient: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
      amount: 500_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW - 3_600,
      status: "cancelled",
    },
  ];

  switch (shot) {
    case "live-refused-band":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0850",
        touchstoneAnswer: {
          kind: "refused",
          code: 601,
          name: "OutsideNavBand",
          ledger: 6_361_420,
        },
        clawback: sampleClawbackActions,
        clawbackSims: {
          "1": {
            actionId: "1",
            outcome: "refused",
            code: 701,
            name: "DelayNotElapsed",
            ledger: 6_361_421,
            message: "DelayNotElapsed #701",
          },
        },
        guardianWalletConnected: true,
        guardianCanExecuteLive: true,
        guardianHasOpenLoan: false,
        guardianConfig: {
          enabled: true,
          threshold: 50_000_000_000n,
          delaySeconds: 3_600,
          keyFingerprint:
            "sha256:7f2a91c4e08b3d1256a4f1b908c7d3e24567890abcdef1234567890abcdef08b",
        },
        guardianQueue: sampleQueue,
      };
    case "live-accepted":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0050",
        touchstoneAnswer: {
          kind: "accepted",
          navPrice: "1.0000",
          spotPrice: "1.0050",
          deviationBps: 50,
          ledger: 6_361_418,
        },
      };
    case "live-thin-refused":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "thin",
        touchstoneSpotPrice: "1.0025",
        touchstoneAnswer: {
          kind: "refused",
          code: 600,
          name: "DepthTooThin",
          ledger: 6_361_422,
        },
      };
    case "live-rate-limited":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0600",
        touchstoneAnswer: {
          kind: "rate-limited",
          retryAfterSeconds: 24,
        },
      };
    case "live-waiting":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0750",
        touchstoneAnswer: {
          kind: "waiting",
          submittedSpot: "1.0750",
          poolLabel: "deep",
        },
      };
    case "live-failed":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0100",
        touchstoneAnswer: {
          kind: "failed",
          message: "Testnet RPC did not respond in time. Try checking again.",
        },
      };
    case "clawback-empty":
      return {
        clawback: {
          delaySeconds: 86_400,
          tokenAddress: CLAWBACK_RECORDED.demoTokenSac,
          actions: [],
        },
      };
    case "guardian-open-loan":
      return {
        guardianWalletConnected: true,
        guardianCanExecuteLive: true,
        guardianHasOpenLoan: true,
        guardianConfig: { enabled: false },
        guardianQueue: [],
      };
    case "guardian-step2-open":
      return {
        guardianWalletConnected: true,
        guardianCanExecuteLive: true,
        guardianHasOpenLoan: false,
        guardianConfig: { enabled: false },
        guardianQueue: [],
        guardianStepState: {
          generatedFingerprint:
            "sha256:4c812a0f9d3e71b234567890abcdef1234567890abcdef1234567890abcd9d3e",
          downloaded: true,
        },
      };
    default:
      return null;
  }
}

export function SafeguardsScreen() {
  const { mode, activeBeat } = useAppSession();
  const { session, isFixtureSession, derivedOrielAddress, openModal, signOwnerAction } =
    useWallet();
  const queryClient = useQueryClient();

  const shotParam = usePreviewQueryParam("shot");
  const devOverride = useMemo(() => resolveDevShotOverride(shotParam), [shotParam]);

  const isLiveMode = mode === "testnet";
  const walletConnected =
    devOverride?.guardianWalletConnected ?? (Boolean(session) && !isFixtureSession);
  const canExecuteLive =
    devOverride?.guardianCanExecuteLive ?? (isLiveMode && Boolean(session) && !isFixtureSession);
  const accountAddress =
    devOverride?.guardianWalletConnected && !derivedOrielAddress
      ? "CAHITEEFZRHGJ23DY5T2LZPIITCZWXMHMBADHX7VYNPEQMQGRWKP3EQN"
      : walletConnected
        ? derivedOrielAddress
        : null;

  const activeLoanQuery = useOrielActiveLoan(accountAddress);
  const fixturePositionQuery = useOrielPosition(activeBeat);

  const hasOpenLoan = useMemo(() => {
    if (devOverride?.guardianHasOpenLoan !== undefined) {
      return devOverride.guardianHasOpenLoan;
    }
    if (isLiveMode) {
      return Boolean(activeLoanQuery.data);
    }
    return Boolean(fixturePositionQuery.data && fixturePositionQuery.data.closeReason === null);
  }, [
    devOverride?.guardianHasOpenLoan,
    isLiveMode,
    activeLoanQuery.data,
    fixturePositionQuery.data,
  ]);

  // 1. Touchstone GET /api/touchstone
  const touchstoneQuery = useQuery<TouchstoneStatus>({
    queryKey: ["oriel", "safeguards", "touchstone-config"],
    enabled: !devOverride?.touchstoneConfig,
    staleTime: 30_000,
    queryFn: fetchTouchstoneConfig,
  });

  // 2. Clawback Clock live read from @oriel/sdk/safeguards
  const clawbackQuery = useQuery<ClawbackClock>({
    queryKey: ["oriel", "safeguards", "clawback-clock"],
    enabled: !devOverride?.clawback,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await readClawbackClock();
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  // 3. Guardian config + queued payments live reads from @oriel/sdk/safeguards
  const guardianQuery = useQuery<Guardian>({
    queryKey: ["oriel", "safeguards", "guardian", accountAddress ?? "none"],
    enabled: !devOverride?.guardianConfig && Boolean(accountAddress),
    staleTime: 15_000,
    queryFn: async () => {
      if (!accountAddress) return { enabled: false };
      const res = await readGuardianConfig(accountAddress);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  const queueQuery = useQuery<ReadonlyArray<QueuedPayment>>({
    queryKey: ["oriel", "safeguards", "queue", accountAddress ?? "none"],
    enabled: !devOverride?.guardianQueue && Boolean(accountAddress),
    staleTime: 15_000,
    queryFn: async () => {
      if (!accountAddress) return [];
      const res = await readQueuedPayments(accountAddress);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  const invalidateSafeguards = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["oriel", "safeguards"] }),
      queryClient.invalidateQueries({ queryKey: ["oriel", "testnet"] }),
    ]);
  }, [queryClient]);

  const bindingsRef = useRef({
    build: dispatchSafeguardBuild,
    sign: signOwnerAction,
    submit: async (signedXdr: string) => {
      const { submitOwnerCall } = await import("@oriel/sdk/owner-call");
      return submitOwnerCall(signedXdr);
    },
    onLanded: invalidateSafeguards,
  });

  bindingsRef.current = {
    build: dispatchSafeguardBuild,
    sign: signOwnerAction,
    submit: async (signedXdr: string) => {
      const { submitOwnerCall } = await import("@oriel/sdk/owner-call");
      return submitOwnerCall(signedXdr);
    },
    onLanded: invalidateSafeguards,
  };

  const controllerRef = useRef<SafeguardCallController | null>(null);
  const getController = useCallback(() => {
    if (!controllerRef.current) {
      controllerRef.current = new SafeguardCallController({
        build: (s, req) => bindingsRef.current.build(s, req),
        sign: (prep) => bindingsRef.current.sign(prep),
        submit: (xdr) => bindingsRef.current.submit(xdr),
        onLanded: () => bindingsRef.current.onLanded(),
      });
    }
    return controllerRef.current;
  }, []);

  const [sheetState, setSheetState] = useState<SafeguardCallState>(() => getController().getState());

  useEffect(() => {
    return getController().subscribe(setSheetState);
  }, [getController]);

  const runGuardianAction = useCallback(
    async (request: SafeguardActionRequest) => {
      if (!session || isFixtureSession || !canExecuteLive) {
        openModal();
        return;
      }
      await getController().simulate(session, request);
    },
    [session, isFixtureSession, canExecuteLive, openModal, getController],
  );

  const resolvedTouchstoneConfig = devOverride?.touchstoneConfig ?? touchstoneQuery.data ?? null;
  const resolvedClawbackData = devOverride?.clawback ?? clawbackQuery.data ?? null;
  const resolvedGuardian =
    devOverride?.guardianConfig ??
    (accountAddress ? (guardianQuery.data ?? null) : { enabled: false });
  const resolvedQueue =
    devOverride?.guardianQueue ?? (accountAddress ? (queueQuery.data ?? []) : []);

  return (
    <div className="space-y-6">
      {/* Compact Opening Header + Section Index */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-hairline pb-4">
        <div className="space-y-1">
          <span className="font-mono-label text-muted">SAFEGUARDS . TESTNET CONTRACT RULES</span>
          <h1 className="font-display text-[clamp(30px,3.6vw,44px)] leading-[1.04] text-ink">
            Try to cheat. The contract says no.
          </h1>
        </div>

        <nav
          aria-label="Safeguard sections"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted"
        >
          <a href="#price-check" className="hover:text-ink transition-colors">
            01 Price check
          </a>
          <a href="#clawback-clock" className="hover:text-ink transition-colors">
            02 Clawback Clock
          </a>
          <a href="#guardian" className="hover:text-ink transition-colors">
            03 Guardian
          </a>
          <a href="#route" className="hover:text-ink transition-colors">
            04 Route
          </a>
          <a href="#other-proofs" className="hover:text-ink transition-colors">
            05 Zenex
          </a>
        </nav>
      </header>

      {/* 1. PRICE CHECK (TOUCHSTONE) - THE OPENING MOMENT */}
      <TouchstoneInstrument
        key={shotParam ?? "live"}
        config={resolvedTouchstoneConfig}
        configLoading={!devOverride?.touchstoneConfig && touchstoneQuery.isLoading}
        configError={
          !devOverride?.touchstoneConfig && touchstoneQuery.isError
            ? "Could not load /api/touchstone."
            : null
        }
        onCheckQuote={postTouchstoneCheck}
        initialAnswer={devOverride?.touchstoneAnswer}
        initialPoolLabel={devOverride?.touchstonePoolLabel}
        initialSpotPrice={devOverride?.touchstoneSpotPrice}
      />

      {/* 2. CLAWBACK CLOCK */}
      <ClawbackClockSection
        key={`cb-${shotParam ?? "live"}`}
        data={resolvedClawbackData}
        loading={!devOverride?.clawback && clawbackQuery.isLoading}
        error={
          !devOverride?.clawback && clawbackQuery.isError
            ? clawbackQuery.error instanceof Error
              ? clawbackQuery.error.message
              : "Could not read issuer-gate state."
            : null
        }
        onRetry={() => void clawbackQuery.refetch()}
        onSimulateExecute={runClawbackExecuteSimulation}
        initialSimulations={devOverride?.clawbackSims}
        nowUnixOverride={devOverride ? DEV_PREVIEW_NOW : undefined}
      />

      {/* 3. GUARDIAN (REAL FEATURE) */}
      <GuardianSection
        key={`gd-${shotParam ?? "live"}`}
        walletConnected={walletConnected}
        canExecuteLive={canExecuteLive}
        accountAddress={accountAddress}
        hasOpenLoan={hasOpenLoan}
        activeLoanLoading={
          devOverride?.guardianHasOpenLoan === undefined &&
          isLiveMode &&
          Boolean(accountAddress) &&
          activeLoanQuery.isPending
        }
        activeLoanError={
          devOverride?.guardianHasOpenLoan === undefined &&
          isLiveMode &&
          accountAddress &&
          activeLoanQuery.isError
            ? activeLoanQuery.error instanceof Error
              ? activeLoanQuery.error.message
              : "Could not verify whether a loan is open on this account."
            : null
        }
        guardian={resolvedGuardian}
        guardianLoading={
          !devOverride?.guardianConfig && Boolean(accountAddress) && guardianQuery.isPending
        }
        guardianError={
          !devOverride?.guardianConfig && accountAddress && guardianQuery.isError
            ? guardianQuery.error instanceof Error
              ? guardianQuery.error.message
              : "Could not read Guardian config."
            : null
        }
        queue={resolvedQueue}
        queueLoading={!devOverride?.guardianQueue && Boolean(accountAddress) && queueQuery.isPending}
        queueError={
          !devOverride?.guardianQueue && accountAddress && queueQuery.isError
            ? queueQuery.error instanceof Error
              ? queueQuery.error.message
              : "Could not read queued USDC payments. Retry to check for pending payments."
            : null
        }
        onRetryReads={() => {
          void guardianQuery.refetch();
          void queueQuery.refetch();
          if (isLiveMode && accountAddress) {
            void activeLoanQuery.refetch();
          }
        }}
        onConnectWallet={openModal}
        onCreateKey={createBrowserGuardianKey}
        onExportKey={exportBrowserGuardianKey}
        onImportKey={importBrowserGuardianKey}
        onSetGuardian={async (input) => {
          await runGuardianAction({ kind: "set_guardian", ...input });
        }}
        onClearGuardian={async () => {
          await runGuardianAction({ kind: "clear_guardian" });
        }}
        onQueuePayment={async (input) => {
          await runGuardianAction({ kind: "queue_payment", ...input });
        }}
        onCancelPayment={async (input) => {
          if (!accountAddress) return;
          await runGuardianAction({
            kind: "cancel_payment",
            account: accountAddress,
            id: input.id,
            amountDisplay: input.amountDisplay,
            guardianKey: input.guardianKey,
          });
        }}
        onExecutePayment={async (input) => {
          if (!accountAddress) return;
          await runGuardianAction({
            kind: "execute_payment",
            account: accountAddress,
            id: input.id,
            amountDisplay: input.amountDisplay,
            recipient: input.recipient,
          });
        }}
        initialStepState={devOverride?.guardianStepState}
        nowUnixOverride={devOverride ? DEV_PREVIEW_NOW : undefined}
      />

      {/* 4. ROUTE (REAL FEATURE) */}
      <RouteSection key={session?.owner ?? "no-wallet"} />

      {/* 5. RECORDED STRATEGY PROOF (ZENEX) */}
      <OtherProofsList />

      {/* Review / Refusal / Receipt Modal for Guardian actions */}
      <SafeguardsActionSheet
        state={sheetState}
        onApprove={() => void getController().approveAndSubmit()}
        onCancel={() => getController().cancel()}
      />
    </div>
  );
}
