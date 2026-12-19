import type { OrielSdk } from "@oriel/sdk";
import type { FixtureBeatId } from "./snapshot-types";

export type { FixtureBeatId };

export type OrielDataMode = "fixture" | "testnet";

export function getConfiguredDataMode(): OrielDataMode {
  return process.env.NEXT_PUBLIC_ORIEL_DATA_MODE === "testnet" ? "testnet" : "fixture";
}

let testnetClientPromise: Promise<OrielSdk<"testnet">> | null = null;

/**
 * Dynamically imports @oriel/sdk ONLY when NEXT_PUBLIC_ORIEL_DATA_MODE === "testnet".
 * In default fixture mode, zero @stellar/stellar-sdk or zod bytes enter the client bundle
 * because the verified SDK fixture snapshot is hydrated on the server via buildServerFixtureSnapshot().
 */
export function getTestnetClientAsync(): Promise<OrielSdk<"testnet">> {
  if (!testnetClientPromise) {
    testnetClientPromise = import("@oriel/sdk").then(({ createOrielClient }) =>
      createOrielClient({ mode: "testnet" }),
    );
  }
  return testnetClientPromise;
}

export const DATA_PROVENANCE = {
  mode: getConfiguredDataMode(),
  chipLabel: "Demo data",
  tooltipText:
    "Loaded via @oriel/sdk fixture mode from verified Stellar testnet demo receipts (run g2-tier0-20261218-153631).",
};
