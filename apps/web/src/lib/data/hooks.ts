"use client";

import type { AccountView, NavReading, Pool, Position } from "@oriel/sdk";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import {
  type FixtureBeatId,
  fixtureManifest,
  fixtureScenario,
  getFixtureClient,
} from "./client";

export function useDevStateParam(): string | null {
  const params = useSearchParams();
  return params.get("state");
}

export function useFixtureAccount(step: FixtureBeatId = "B04") {
  return useQuery<AccountView<"fixture">>({
    queryKey: ["oriel", "fixture", "account", step],
    queryFn: async () => {
      const client = getFixtureClient(step);
      const res = await client.getAccount(fixtureScenario.owner);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useFixturePosition(step: FixtureBeatId = "B04") {
  return useQuery<Position<"fixture"> | null>({
    queryKey: ["oriel", "fixture", "position", step],
    queryFn: async () => {
      const client = getFixtureClient(step);
      const res = await client.getPosition("1");
      if (res.kind === "success") return res.value;
      return null;
    },
  });
}

export function useFixtureNav(step: FixtureBeatId = "B04") {
  return useQuery<NavReading<"fixture">>({
    queryKey: ["oriel", "fixture", "nav", step],
    queryFn: async () => {
      const client = getFixtureClient(step);
      const res = await client.getNav(fixtureManifest.assets.fundShare.contractId);
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useFixturePool(step: FixtureBeatId = "B04") {
  return useQuery<Pool<"fixture">>({
    queryKey: ["oriel", "fixture", "pool", step],
    queryFn: async () => {
      const client = getFixtureClient(step);
      const res = await client.poolState();
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}

export function useFixtureManifest() {
  return fixtureManifest;
}

export function useFixtureScenario() {
  return fixtureScenario;
}
