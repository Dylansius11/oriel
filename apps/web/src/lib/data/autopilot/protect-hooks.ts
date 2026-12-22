"use client";

import type { AutopilotActivity } from "@oriel/sdk/autopilot";
import { useQuery } from "@tanstack/react-query";
import { useAppSession } from "../app-state";

/**
 * Reads live Autopilot contract events (RescueRepaid, RescuePolicySet, StrategyAllocation)
 * via @oriel/sdk/autopilot. Never falls back to empty state on error.
 */
export function useAutopilotActivity(accountAddress: string | null, limit = 15) {
  const { mode } = useAppSession();

  return useQuery<AutopilotActivity>({
    queryKey: ["oriel", "testnet", "autopilot-activity", accountAddress ?? "none", limit],
    enabled: mode === "testnet" && Boolean(accountAddress),
    staleTime: 15_000,
    queryFn: async () => {
      if (!accountAddress) throw new Error("No Oriel account address provided.");
      const { getAutopilotActivity } = await import("@oriel/sdk/autopilot");
      const res = await getAutopilotActivity(accountAddress, { limit });
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.name);
      }
      return res.value;
    },
  });
}
