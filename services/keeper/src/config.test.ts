import assert from "node:assert/strict";
import test from "node:test";
import { decodeContractError, loadManifest, loadRuntimeConfig } from "./config.js";
import { ALLOWED_NAV_PRESETS, markNav } from "./demo-actors.js";

test("loadManifest validates deployed testnet.json schema", () => {
  const m = loadManifest();
  assert.equal(m.network, "testnet");
  assert.equal(m.protocol, 30);
  assert.ok(m.contracts["oriel-market"].contractId.startsWith("C"));
  assert.ok(m.contracts["oriel-factory"].contractId.startsWith("C"));
  assert.ok(m.contracts["nav-feed"].contractId.startsWith("C"));
  assert.equal(m.assets.fundShare.code, "ORSH");
  assert.equal(m.assets.lookalike.code, "ORSH");
  assert.notEqual(m.assets.fundShare.issuer, m.assets.lookalike.issuer);
  assert.notEqual(m.assets.fundShare.contractId, m.assets.lookalike.contractId);
});

test("decodeContractError maps reserved contract error ranges", () => {
  assert.deepEqual(decodeContractError("HostError: Error(Contract, #100)"), {
    code: 100,
    name: "LienActive",
  });
  assert.deepEqual(decodeContractError("Error(Contract, #300)"), {
    code: 300,
    name: "UnknownIssuer",
  });
  assert.deepEqual(decodeContractError("Error(Contract, #401)"), {
    code: 401,
    name: "StepTooLarge",
  });
});

test("demo actor gate refuses writes without ORIEL_DEMO_MODE=1", async () => {
  const cfg = loadRuntimeConfig({ ORIEL_NETWORK: "testnet" });
  await assert.rejects(() => markNav(cfg, "0.9550", false), /ORIEL_DEMO_MODE=1/);
  assert.equal(ALLOWED_NAV_PRESETS["0.9550"].allowOverride, false);
  assert.equal(ALLOWED_NAV_PRESETS["0.9000"].allowOverride, true);
});
