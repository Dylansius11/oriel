import { createOrielClient, type FixtureClient } from "@oriel/sdk";
import {
  type FixtureBeatId,
  fixtureManifest,
  fixturePool,
  fixtureScenario,
} from "@oriel/sdk/fixtures";

export type { FixtureBeatId };
export { fixtureManifest, fixturePool, fixtureScenario };

const clientCache = new Map<FixtureBeatId, FixtureClient>();

export function getFixtureClient(step: FixtureBeatId = "B04"): FixtureClient {
  const cached = clientCache.get(step);
  if (cached) return cached;
  const created = createOrielClient({ mode: "fixture", step });
  clientCache.set(step, created);
  return created;
}

export const DATA_PROVENANCE = {
  mode: "fixture" as const,
  ribbonLabel: "Fixture data. Not live.",
  sourceNote: "Numbers match Stellar testnet demo receipts via @oriel/sdk fixture mode.",
};
