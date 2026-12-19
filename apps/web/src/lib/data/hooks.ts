"use client";

import type { AccountView, Mode, NavReading, Pool, Position } from "@oriel/sdk";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAppSession } from "./app-state";
import {
  type FixtureBeatId,
  getConfiguredDataMode,
  getTestnetClientAsync,
} from "./client";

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
  const { snapshot } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const mode = getConfiguredDataMode();
  const owner = ownerOverride ?? snapshot.scenario.owner;
  const fixtureData = snapshot.beats[step].account;

  return useQuery<AccountView<Mode>>({
    queryKey: ["oriel", mode, "account", step, owner],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      const client = await getTestnetClientAsync();
      const res = await client.getAccount(owner);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielPosition(stepOverride?: FixtureBeatId, loanId = "1") {
  const { snapshot } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const mode = getConfiguredDataMode();
  const fixtureData = snapshot.beats[step].position;

  return useQuery<Position<Mode> | null>({
    queryKey: ["oriel", mode, "position", step, loanId],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      const client = await getTestnetClientAsync();
      const res = await client.getPosition(loanId);
      if (res.kind === "success") return res.value;
      return null;
    },
  });
}

export function useOrielNav(stepOverride?: FixtureBeatId) {
  const { snapshot } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const mode = getConfiguredDataMode();
  const fixtureData = snapshot.beats[step].nav;

  return useQuery<NavReading<Mode>>({
    queryKey: ["oriel", mode, "nav", step],
    initialData: mode === "fixture" ? fixtureData : undefined,
    staleTime: mode === "fixture" ? Number.POSITIVE_INFINITY : 15_000,
    queryFn: async () => {
      if (mode === "fixture") return fixtureData;
      const client = await getTestnetClientAsync();
      const res = await client.getNav(snapshot.manifest.assets.fundShare.contractId);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useOrielPool(stepOverride?: FixtureBeatId) {
  const { snapshot } = useAppSession();
  const step = useResolvedStep(stepOverride);
  const mode = getConfiguredDataMode();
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
