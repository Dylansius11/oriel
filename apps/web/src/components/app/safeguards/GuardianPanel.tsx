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
  importBrowserGuardianKey,
  readGuardianConfig,
  readQueuedPayments,
} from "../../../lib/data/safeguards/client";
import { SafeguardCallController } from "../../../lib/data/safeguards/logic";
import type {
  Guardian,
  QueuedPayment,
  SafeguardActionRequest,
  SafeguardCallState,
} from "../../../lib/data/safeguards/types";
import { useWallet } from "../../../lib/data/wallet-context";
import { GuardianSection } from "./GuardianSection";
import { SafeguardsActionSheet } from "./SafeguardsActionSheet";
import { DEV_PREVIEW_NOW, resolveDevShotOverride } from "./shot-overrides";

/** Guardian reads, signing sheet and section. */
export function GuardianPanel() {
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

  const resolvedGuardian =
    devOverride?.guardianConfig ??
    (accountAddress ? (guardianQuery.data ?? null) : { enabled: false });
  const resolvedQueue =
    devOverride?.guardianQueue ?? (accountAddress ? (queueQuery.data ?? []) : []);

  return (
    <>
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

      {/* Review / Refusal / Receipt Modal for Guardian actions */}
      <SafeguardsActionSheet
        state={sheetState}
        onApprove={() => void getController().approveAndSubmit()}
        onCancel={() => getController().cancel()}
      />
    </>
  );
}
