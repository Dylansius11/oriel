import { expect, it } from "vitest";
import historical from "../../../deployments/testnet.json" with { type: "json" };
import manifest from "../../../deployments/testnet-owner-call.json" with { type: "json" };
import { loadManifest } from "../src/index.js";

it("parses the complete live protocol 30 testnet deployment manifest", () => {
  expect(loadManifest()).toEqual(manifest);
  expect(loadManifest(historical)).toEqual(historical);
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
