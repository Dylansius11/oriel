"use client";

import type {
  AccountView,
  ActiveLoan,
  Autopilot,
  Balances,
  LenderPosition,
  Mode,
  NavReading,
  Pool,
  Position,
} from "@oriel/sdk";
import type { OnboardStatus } from "@oriel/sdk/demo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppSession } from "./app-state";
import {
  type FixtureBeatId,
  getConfiguredDataMode,
  getTestnetClientAsync,
} from "./client";
import {
  dispatchOwnerCallBuild,
  type OwnerActionRequest,
  OwnerCallController,
  type OwnerCallSdkBindings,
  type OwnerCallState,
} from "./owner-call-machine";
import { useWallet } from "./wallet-context";
import { fetchOnboardStatus, ORIEL_PREVIEW_ENABLED } from "./wave1-logic";

/**
 * Reads a URL query parameter on the client without triggering a Next.js
 * Suspense bailout during SSR static prerendering (keeps /app* CLS = 0).
 */
export function useClientQueryParam(key: string): string | null {
  const [val, setVal] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const next = new URLSearchParams(window.location.search).get(key);
      setVal(next);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [key]);
  return val;
}

export function useDevStateParam(): string | null {
  const val = useClientQueryParam("state");
  return ORIEL_PREVIEW_ENABLED ? val : null;
}

export function usePreviewQueryParam(key: string): string | null {
  const val = useClientQueryParam(key);
  return ORIEL_PREVIEW_ENABLED ? val : null;
}

function useResolvedStep(override?: FixtureBeatId): FixtureBeatId {
  const { activeBeat } = useAppSession();
  return override ?? activeBeat;
}

/**
 * Resolves the connected real wallet owner in live mode (never falls back to V03_FOUNDER
 * or fixture Alice). Returns undefined when disconnected in live mode.
 */
function useLiveOwner(ownerOverride?: string): string | undefined {
  const { mode } = useAppSession();
  const { session, isFixtureSession } = useWallet();
  if (mode !== "testnet") return ownerOverride;
  return ownerOverride ?? (!isFixtureSession ? session?.owner : undefined);
}

/**
 * Resolves the connected real wallet's Oriel contract address in live mode.
 */
function useLiveOrielAccount(accountOverride?: string | null): string | undefined {
  const { mode } = useAppSession();
  const { isFixtureSession, derivedOrielAddress } = useWallet();
  if (mode !== "testnet") return accountOverride ?? undefined;
  return accountOverride ?? (!isFixtureSession ? (derivedOrielAddress ?? undefined) : undefined);
}

export function useOrielAccount(stepOverride?: FixtureBeatId, ownerOverride?: string) {
  const { snapshot, mode } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const liveOwner = useLiveOwner(ownerOverride);
  const activeOwner = mode === "testnet" ? liveOwner : (ownerOverride ?? snapshot.scenario.owner);
  const fixtureData = snapshot.beats[step].account;

  return useQuery<AccountView<Mode>>({
    queryKey: ["oriel", mode, "account", step, activeOwner ?? "disconnected"],
    enabled: mode === "fixture" || Boolean(activeOwner),
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      if (!activeOwner) throw new Error("Wallet not connected.");
      const client = await getTestnetClientAsync();
      const res = await client.getAccount(activeOwner);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielBalances(holder?: string | null) {
  const { mode } = useAppSession();

  return useQuery<Balances<"testnet">>({
    queryKey: ["oriel", "testnet", "balances", holder ?? "none"],
    enabled: mode === "testnet" && Boolean(holder),
    staleTime: 10_000,
    queryFn: async () => {
      if (!holder) throw new Error("No holder address provided.");
      const client = await getTestnetClientAsync();
      const res = await client.getBalances(holder);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielActiveLoan(accountOverride?: string | null) {
  const { mode } = useAppSession();
  const account = useLiveOrielAccount(accountOverride);

  return useQuery<ActiveLoan | null>({
    queryKey: ["oriel", "testnet", "activeLoan", account ?? "none"],
    enabled: mode === "testnet" && Boolean(account),
    staleTime: 10_000,
    queryFn: async () => {
      if (!account) return null;
      const client = await getTestnetClientAsync();
      const res = await client.getActiveLoan(account);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielPosition(stepOverride?: FixtureBeatId, loanIdOverride?: string | null) {
  const { snapshot, mode } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const fixtureData = snapshot.beats[step].position;
  const activeLoanQuery = useOrielActiveLoan();

  const resolvedLoanId =
    mode === "fixture"
      ? (loanIdOverride ?? "1")
      : loanIdOverride !== undefined
        ? loanIdOverride
        : (activeLoanQuery.data?.loanId ?? null);

  const liveActiveLoanReady =
    mode === "fixture" ||
    loanIdOverride !== undefined ||
    (!activeLoanQuery.isLoading && !activeLoanQuery.isFetching);

  const positionQuery = useQuery<Position<Mode> | null>({
    queryKey: ["oriel", mode, "position", step, resolvedLoanId ?? "none"],
    enabled:
      mode === "fixture" ||
      (loanIdOverride !== undefined ? Boolean(loanIdOverride) : activeLoanQuery.isSuccess),
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      if (!resolvedLoanId) return null;
      const client = await getTestnetClientAsync();
      const res = await client.getPosition(resolvedLoanId);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });

  return {
    ...positionQuery,
    activeLoan: activeLoanQuery.data ?? null,
    isLoading:
      mode === "testnet" && loanIdOverride === undefined
        ? activeLoanQuery.isLoading || (Boolean(resolvedLoanId) && positionQuery.isLoading)
        : positionQuery.isLoading,
    isError:
      mode === "testnet" && loanIdOverride === undefined
        ? activeLoanQuery.isError || positionQuery.isError
        : positionQuery.isError,
    liveActiveLoanReady,
    refetch: async () => {
      if (mode === "testnet" && loanIdOverride === undefined) {
        await activeLoanQuery.refetch();
      }
      return positionQuery.refetch();
    },
  };
}

export function useOrielAutopilot(accountOverride?: string | null) {
  const { mode } = useAppSession();
  const account = useLiveOrielAccount(accountOverride);

  return useQuery<Autopilot | null>({
    queryKey: ["oriel", "testnet", "autopilot", account ?? "none"],
    enabled: mode === "testnet" && Boolean(account),
    staleTime: 15_000,
    queryFn: async () => {
      if (!account) return null;
      const client = await getTestnetClientAsync();
      const res = await client.getAutopilot(account);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielLenderPosition(lpOverride?: string | null) {
  const { mode } = useAppSession();
  const liveOwner = useLiveOwner(lpOverride ?? undefined);
  const lp = lpOverride ?? liveOwner;

  return useQuery<LenderPosition>({
    queryKey: ["oriel", "testnet", "lenderPosition", lp ?? "none"],
    enabled: mode === "testnet" && Boolean(lp),
    staleTime: 10_000,
    queryFn: async () => {
      if (!lp) throw new Error("No lender address provided.");
      const client = await getTestnetClientAsync();
      const res = await client.getLenderPosition(lp);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOnboardStatus(ownerOverride?: string | null) {
  const { mode } = useAppSession();
  const liveOwner = useLiveOwner(ownerOverride ?? undefined);
  const owner = ownerOverride ?? liveOwner;

  return useQuery<OnboardStatus>({
    queryKey: ["oriel", "onboard", owner ?? "none"],
    enabled: mode === "testnet" && Boolean(owner),
    staleTime: 5_000,
    queryFn: async () => {
      if (!owner) throw new Error("Wallet not connected.");
      return fetchOnboardStatus(owner);
    },
  });
}

export function useOrielNav(stepOverride?: FixtureBeatId) {
  const { snapshot, mode } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const fixtureData = snapshot.beats[step].nav;

  return useQuery<NavReading<Mode>>({
    queryKey: ["oriel", mode, "nav", step],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      const [client, { loadManifest }] = await Promise.all([
        getTestnetClientAsync(),
        import("@oriel/sdk"),
      ]);
      const liveManifest = loadManifest();
      const res = await client.getNav(liveManifest.assets.fundShare.contractId);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielPool(stepOverride?: FixtureBeatId) {
  const { snapshot, mode } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const fixtureData = snapshot.beats[step].pool;

  return useQuery<Pool<Mode>>({
    queryKey: ["oriel", mode, "pool", step],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      const client = await getTestnetClientAsync();
      const res = await client.poolState();
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

/**
 * Live transaction mutation hook (owner_call + wallet-call through one review pipeline):
 * idle -> building (simulate) -> review (ready | refused | failed) -> signing -> submitting -> landed | failed
 * Invalidates all live testnet + onboard queries on landed.
 */
export function useOwnerCallAction(customBindings?: Partial<OwnerCallSdkBindings>) {
  const { mode } = useAppSession();
  const { session, isFixtureSession, signOwnerAction } = useWallet();
  const queryClient = useQueryClient();

  const invalidateLiveQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["oriel", "testnet"] }),
      queryClient.invalidateQueries({ queryKey: ["oriel", "autopilot"] }),
      queryClient.invalidateQueries({ queryKey: ["oriel", "route"] }),
      queryClient.invalidateQueries({ queryKey: ["oriel", "onboard"] }),
    ]);
  }, [queryClient]);

  const bindingsRef = useRef<OwnerCallSdkBindings>({
    build: dispatchOwnerCallBuild,
    sign: signOwnerAction,
    submit: async (signedXdr) => {
      const { submitOwnerCall } = await import("@oriel/sdk/owner-call");
      return submitOwnerCall(signedXdr);
    },
    onLanded: async () => {
      await invalidateLiveQueries();
    },
  });

  bindingsRef.current = {
    build: customBindings?.build ?? dispatchOwnerCallBuild,
    sign: customBindings?.sign ?? signOwnerAction,
    submit:
      customBindings?.submit ??
      (async (signedXdr) => {
        const { submitOwnerCall } = await import("@oriel/sdk/owner-call");
        return submitOwnerCall(signedXdr);
      }),
    onLanded: async (landed) => {
      await invalidateLiveQueries();
      await customBindings?.onLanded?.(landed);
    },
  };

  const controllerRef = useRef<OwnerCallController | null>(null);
  const getController = useCallback(() => {
    if (!controllerRef.current) {
      controllerRef.current = new OwnerCallController({
        build: (s, req) => bindingsRef.current.build(s, req),
        sign: (prep) => bindingsRef.current.sign(prep),
        submit: (xdr) => bindingsRef.current.submit(xdr),
        onLanded: (landed) => bindingsRef.current.onLanded?.(landed),
      });
    }
    return controllerRef.current;
  }, []);

  const [state, setState] = useState<OwnerCallState>(() => getController().getState());

  useEffect(() => {
    return getController().subscribe(setState);
  }, [getController]);

  const simulate = useCallback(
    async (request: OwnerActionRequest) => {
      const ctrl = getController();
      if (mode !== "testnet" || !session || isFixtureSession) {
        return ctrl.getState();
      }
      return ctrl.simulate(session, request);
    },
    [getController, isFixtureSession, mode, session],
  );

  const approveAndSubmit = useCallback(async () => {
    const ctrl = getController();
    if (mode !== "testnet" || !session || isFixtureSession) {
      return ctrl.getState();
    }
    return ctrl.approveAndSubmit();
  }, [getController, isFixtureSession, mode, session]);

  const cancel = useCallback(() => getController().cancel(), [getController]);

  return {
    mode: mode ?? getConfiguredDataMode(),
    state,
    simulate,
    approveAndSubmit,
    cancel,
    canExecuteLive: mode === "testnet" && Boolean(session) && !isFixtureSession,
  };
}

export function useOrielManifest() {
  const { snapshot } = useAppSession();
  return snapshot.manifest;
}

export function useOrielScenario() {
  const { snapshot } = useAppSession();
  return snapshot.scenario;
}

// Preserve backwards-compatible names
export const useFixtureAccount = useOrielAccount;
export const useFixturePosition = useOrielPosition;
export const useFixtureNav = useOrielNav;
export const useFixturePool = useOrielPool;
export const useFixtureManifest = useOrielManifest;
export const useFixtureScenario = useOrielScenario;
