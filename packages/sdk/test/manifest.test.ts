import { expect, it } from "vitest";
import manifest from "../../../deployments/testnet.json" with { type: "json" };
import { loadManifest } from "../src/index.js";

it("reads the deployment header as a protocol 30 testnet manifest", () => {
  expect(loadManifest(manifest)).toEqual({
    schemaVersion: manifest.schemaVersion,
    network: "testnet",
    protocol: 30,
  });
});

it.each([
  { schemaVersion: "10.0.0" },
  { schemaVersion: 1 },
  { network: "mainnet" },
  { protocol: 29 },
])("rejects an unsupported manifest header: %j", (change) => {
  expect(() => loadManifest({ ...manifest, ...change })).toThrow();
});
