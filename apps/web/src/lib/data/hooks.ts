"use client";

import type { AccountView, Mode, NavReading, Pool, Position } from "@oriel/sdk";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { resolveKnownV03LoanId, V03_FOUNDER } from "./v03-proofs";
import { useWallet } from "./wallet-context";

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
  return useClientQueryParam("state");
}

function useResolvedStep(override?: FixtureBeatId): FixtureBeatId {
  const { activeBeat } = useAppSession();
  return override ?? activeBeat;
}

export function useOrielAccount(stepOverride?: FixtureBeatId, ownerOverride?: string) {
  const { snapshot, mode } = useAppSession();
  const { session, isFixtureSession } = useWallet();
  const step = useResolvedStep(stepOverride);
  const activeOwner =
    mode === "testnet"
      ? (ownerOverride ?? (!isFixtureSession ? session?.owner : undefined) ?? V03_FOUNDER.owner)
      : (ownerOverride ?? snapshot.scenario.owner);
  const fixtureData = snapshot.beats[step].account;

  return useQuery<AccountView<Mode>>({
    queryKey: ["oriel", mode, "account", step, activeOwner],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      const client = await getTestnetClientAsync();
      const res = await client.getAccount(activeOwner);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielPosition(stepOverride?: FixtureBeatId, loanIdOverride?: string | null) {
  const { snapshot, mode, liveLoanId } = useAppSession();
  const { session, isFixtureSession } = useWallet();
  const step = useResolvedStep(stepOverride);
  const fixtureData = snapshot.beats[step].position;

  const resolvedLoanId = useMemo(() => {
    if (mode === "fixture") return loanIdOverride ?? "1";
    if (loanIdOverride !== undefined) return loanIdOverride;
    if (liveLoanId) return liveLoanId;
    return resolveKnownV03LoanId(!isFixtureSession ? session?.owner : null);
  }, [isFixtureSession, liveLoanId, loanIdOverride, mode, session?.owner]);

  return useQuery<Position<Mode> | null>({
    queryKey: ["oriel", mode, "position", step, resolvedLoanId ?? "none"],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      if (!resolvedLoanId) return null;
      const client = await getTestnetClientAsync();
      const res = await client.getPosition(resolvedLoanId);
      if (res.kind === "success") return res.value;
      return null;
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
 * Live owner_call mutation hook:
 * idle -> building (simulate) -> review (ready | refused | failed) -> signing -> submitting -> landed | failed
 * Invalidates account, position, NAV and pool queries on landed.
 */
export function useOwnerCallAction(customBindings?: Partial<OwnerCallSdkBindings>) {
  const { mode, setLiveLoanId } = useAppSession();
  const { session, isFixtureSession, signOwnerAction } = useWallet();
  const queryClient = useQueryClient();

  const bindingsRef = useRef<OwnerCallSdkBindings>({
    build: dispatchOwnerCallBuild,
    sign: signOwnerAction,
    submit: async (signedXdr) => {
      const { submitOwnerCall } = await import("@oriel/sdk/owner-call");
      return submitOwnerCall(signedXdr);
    },
    onLanded: async (landed) => {
      if (
        landed.descriptor.kind === "open_loan" &&
        typeof landed.prepared.result === "bigint" &&
        landed.prepared.result > 0n
      ) {
        setLiveLoanId(landed.prepared.result.toString());
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "account"] }),
        queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "position"] }),
        queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "nav"] }),
        queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "pool"] }),
      ]);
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
    onLanded:
      customBindings?.onLanded ??
      (async (landed) => {
        if (
          landed.descriptor.kind === "open_loan" &&
          typeof landed.prepared.result === "bigint" &&
          landed.prepared.result > 0n
        ) {
          setLiveLoanId(landed.prepared.result.toString());
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "account"] }),
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "position"] }),
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "nav"] }),
          queryClient.invalidateQueries({ queryKey: ["oriel", "testnet", "pool"] }),
        ]);
      }),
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
