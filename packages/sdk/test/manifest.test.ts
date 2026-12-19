import { expect, it } from "vitest";
import manifest from "../../../deployments/testnet.json" with { type: "json" };
import { loadManifest } from "../src/index.js";

it("parses the complete live protocol 30 testnet deployment manifest", () => {
  expect(loadManifest(manifest)).toEqual(manifest);
});

it.each([
  { schemaVersion: "10.0.0" },
  { schemaVersion: 1 },
  { network: "mainnet" },
  { protocol: 29 },
  { networkPassphrase: "Public Global Stellar Network ; September 2015" },
  { rpcUrl: "not a URL" },
  { contracts: { ...manifest.contracts, "oriel-market": { contractId: manifest.roles.alice } } },
])("rejects an unsupported manifest header: %j", (change) => {
  expect(() => loadManifest({ ...manifest, ...change })).toThrow();
});
