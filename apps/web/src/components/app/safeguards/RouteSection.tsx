"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppSession } from "../../../lib/data/app-state";
import {
  useOrielBalances,
  useOrielPosition,
  useOwnerCallAction,
  usePreviewQueryParam,
} from "../../../lib/data/hooks";
import {
  getTestPayees,
  readPayeeRules,
  readRouteActivity,
  readRouteState,
  simulateRoutePayment,
} from "../../../lib/data/route/client";
import { resolveRoutePreviewSnapshot } from "../../../lib/data/route/preview";
import {
  collectCandidatePayees,
  forgetPayeeAddress,
  loadRememberedPayees,
  rememberPayeeAddress,
} from "../../../lib/data/route/storage";
import type {
  PayeeRule,
  RouteActionRequest,
  RouteEvent,
  RouteLoanRead,
  RoutePaymentCheck,
  RouteReadStatus,
  RouteState,
  TestPayee,
} from "../../../lib/data/route/types";
import { useWallet } from "../../../lib/data/wallet-context";
import { parseUnits } from "../../../lib/format";
import { OwnerCallSheet } from "../OwnerCallSheet";
import { RouteSectionView } from "./RouteSectionView";

type PayRequest = Extract<RouteActionRequest, { kind: "route_pay" }>;

function readStatus(query: { isError: boolean; isPending: boolean }, wanted: boolean): RouteReadStatus {
  if (!wanted) return "ready";
  return query.isError ? "error" : query.isPending ? "loading" : "ready";
}

/**
 * Section 04, connected to @oriel/sdk/route. Mount it keyed by the wallet address so that
 * nothing from one wallet's session carries over to another.
 */
export function RouteSection() {
  const { mode, activeBeat } = useAppSession();
  const { session, isFixtureSession, openModal } = useWallet();

  const previewParam = usePreviewQueryParam("route");
  const preview = useMemo(() => resolveRoutePreviewSnapshot(previewParam), [previewParam]);

  const liveWallet = mode === "testnet" && Boolean(session) && !isFixtureSession;
  const walletConnected = preview ? preview.walletConnected : liveWallet;
  const ownerAddress = preview ? preview.ownerAddress : liveWallet ? (session?.owner ?? null) : null;
  const liveOwner = !preview && liveWallet ? ownerAddress : null;

  const positionQuery = useOrielPosition(activeBeat);
  const balancesQuery = useOrielBalances(liveOwner);

  const position = positionQuery.data;
  const loanRead: RouteLoanRead = preview
    ? preview.loanRead
    : positionQuery.isError
      ? { status: "error" }
      : positionQuery.isSuccess
        ? {
            status: "ready",
            loan:
              position && position.closeReason === null
                ? { loanId: BigInt(position.id), debt: position.debt }
                : null,
          }
        : { status: "loading" };

  const [testPayees, setTestPayees] = useState<readonly TestPayee[]>([]);
  useEffect(() => {
    void getTestPayees().then(setTestPayees);
  }, []);

  const routeQuery = useQuery<RouteState>({
    queryKey: ["oriel", "route", "state", liveOwner ?? "none"],
    enabled: Boolean(liveOwner),
    staleTime: 10_000,
    queryFn: async () => {
      if (!liveOwner) throw new Error("Wallet not connected.");
      const res = await readRouteState(liveOwner);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  const route = preview ? preview.route : liveOwner ? (routeQuery.data ?? null) : null;
  const routeAddress = !preview && route?.kind === "active" ? route.address : null;

  // Payee addresses are remembered locally; every limit shown still comes from the chain.
  const [rememberedPayees, setRememberedPayees] = useState<string[]>([]);
  useEffect(() => {
    setRememberedPayees(loadRememberedPayees(routeAddress));
  }, [routeAddress]);

  const activityQuery = useQuery<RouteEvent[]>({
    queryKey: ["oriel", "route", "activity", routeAddress ?? "none"],
    enabled: Boolean(routeAddress),
    staleTime: 15_000,
    queryFn: async () => {
      if (!routeAddress) return [];
      const res = await readRouteActivity(routeAddress);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  const candidatePayees = useMemo(
    () =>
      collectCandidatePayees({
        remembered: rememberedPayees,
        fromEvents: (activityQuery.data ?? []).flatMap((ev) =>
          ev.kind === "swept" ? [] : [ev.payee],
        ),
        owner: ownerAddress,
        testPayees,
      }),
    [rememberedPayees, activityQuery.data, ownerAddress, testPayees],
  );

  const payeesQuery = useQuery<PayeeRule[]>({
    queryKey: ["oriel", "route", "payees", routeAddress ?? "none", candidatePayees.join(",")],
    enabled: Boolean(routeAddress) && testPayees.length > 0,
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (!routeAddress) return [];
      const res = await readPayeeRules(routeAddress, candidatePayees);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  const [pulseBranch, setPulseBranch] = useState<"loan" | "payee" | null>(null);
  const [closedLoanId, setClosedLoanId] = useState<bigint | null>(null);
  const [pendingTakeBack, setPendingTakeBack] = useState<PayRequest | null>(null);
  const lastRequestRef = useRef<RouteActionRequest | null>(null);
  const takeBackRef = useRef<ReadonlyArray<RouteActionRequest> | null>(null);
  const pulseTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pulseTimerRef.current), []);

  const pulse = (branch: "loan" | "payee") => {
    window.clearTimeout(pulseTimerRef.current);
    setPulseBranch(branch);
    pulseTimerRef.current = window.setTimeout(() => setPulseBranch(null), 800);
  };

  // The shared hook refreshes Route, loan, vault and wallet reads before this runs.
  const ownerCall = useOwnerCallAction({
    onLanded: () => {
      const request = lastRequestRef.current;
      if (!request) return;
      if (request.kind === "remove_payee") {
        setRememberedPayees(forgetPayeeAddress(routeAddress, request.payee));
      } else if (request.kind === "route_sweep") {
        pulse("loan");
        if (request.closesLoan) setClosedLoanId(request.loanId);
      } else if (request.kind === "route_pay") {
        pulse("payee");
        if (request.to === ownerAddress) setPendingTakeBack(null);
      }
      const takeBack = takeBackRef.current;
      if (takeBack && request === takeBack[0] && takeBack[1]?.kind === "route_pay") {
        takeBackRef.current = null;
        setPendingTakeBack(takeBack[1]);
      }
    },
  });

  const runAction = (request: RouteActionRequest) => {
    if (!liveWallet) {
      openModal();
      return;
    }
    // Remembered when asked, so a payee whose confirmation is never seen is not lost.
    if (request.kind === "set_payee" && routeAddress) {
      setRememberedPayees(rememberPayeeAddress(routeAddress, request.payee));
    }
    lastRequestRef.current = request;
    void ownerCall.simulate(request);
  };

  const checkPayment = useCallback(
    async (input: { to: string; amount: string }): Promise<RoutePaymentCheck> => {
      if (preview) {
        const form = preview.payForm;
        return preview.check && form?.to === input.to && parseUnits(form.amount) === parseUnits(input.amount)
          ? preview.check
          : { kind: "failed", message: "Preview data: the contract is only asked on testnet." };
      }
      if (!liveOwner) return { kind: "failed", message: "Connect your wallet to check a payment." };
      return simulateRoutePayment(liveOwner, input);
    },
    [preview, liveOwner],
  );

  const [previewSheetClosed, setPreviewSheetClosed] = useState(false);
  const sheetState =
    ownerCall.state.phase === "idle" && preview?.sheet && !previewSheetClosed
      ? preview.sheet
      : ownerCall.state;

  const hasRoute = Boolean(routeAddress);

  return (
    <>
      <RouteSectionView
        key={previewParam ?? "live"}
        walletConnected={walletConnected}
        ownerAddress={ownerAddress}
        walletUsdc={
          preview
            ? preview.walletUsdc
            : balancesQuery.isPending && liveOwner
              ? "loading"
              : // A read that succeeded with no trustline means the wallet holds none.
                balancesQuery.data
                ? (balancesQuery.data.usdc ?? 0n)
                : null
        }
        loanRead={loanRead}
        route={route}
        routeLoading={preview ? preview.routeLoading : Boolean(liveOwner) && routeQuery.isPending}
        routeError={
          preview
            ? preview.routeError
            : liveOwner && routeQuery.isError
              ? routeQuery.error.message
              : null
        }
        payees={preview ? preview.payees : (payeesQuery.data ?? [])}
        payeesStatus={preview ? preview.payeesStatus : readStatus(payeesQuery, hasRoute)}
        activity={preview ? preview.activity : (activityQuery.data ?? [])}
        activityStatus={preview ? preview.activityStatus : readStatus(activityQuery, hasRoute)}
        testPayees={testPayees}
        pulseBranch={pulseBranch}
        closedLoanId={preview?.closedLoanId ?? closedLoanId}
        pendingTakeBack={
          preview?.takeBackPending && preview.ownerAddress
            ? { kind: "route_pay", to: preview.ownerAddress, amount: "1500", label: "Your wallet" }
            : pendingTakeBack
        }
        initialPayForm={preview?.payForm}
        nowUnixOverride={preview?.nowUnix}
        onRetryReads={() => {
          void routeQuery.refetch();
          void positionQuery.refetch();
          void balancesQuery.refetch();
          if (routeAddress) {
            void payeesQuery.refetch();
            void activityQuery.refetch();
          }
        }}
        onConnectWallet={openModal}
        onCheckPayment={checkPayment}
        onAction={runAction}
        onStartTakeBack={(steps) => {
          takeBackRef.current = steps.length > 1 ? steps : null;
          if (steps[0]) runAction(steps[0]);
        }}
        onContinueTakeBack={() => {
          if (pendingTakeBack) runAction(pendingTakeBack);
          else openModal();
        }}
        onDismissTakeBack={() => {
          takeBackRef.current = null;
          setPendingTakeBack(null);
        }}
        onDismissClosedBanner={() => setClosedLoanId(null)}
      />

      <OwnerCallSheet
        state={sheetState}
        onApprove={() => void ownerCall.approveAndSubmit()}
        onCancel={() => {
          if (ownerCall.state.phase !== "idle") ownerCall.cancel();
          else setPreviewSheetClosed(true);
        }}
      />
    </>
  );
}
