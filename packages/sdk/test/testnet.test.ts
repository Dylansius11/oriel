import { nativeToScVal, type rpc, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import manifest from "../../../deployments/testnet.json" with { type: "json" };
import receipts from "../../../deployments/testnet-demo-receipts.json" with { type: "json" };
import { createOrielClient } from "../src/index.js";

declare const process: { env: { ORIEL_LIVE_TEST?: string } };

function simulated(value: Parameters<typeof nativeToScVal>[0]): rpc.Api.SimulateTransactionSuccessResponse {
  return {
    id: "mock-view",
    latestLedger: manifest.deploymentLedger,
    events: [],
    _parsed: true,
    transactionData: new SorobanDataBuilder(),
    minResourceFee: "0",
    result: { auth: [], retval: nativeToScVal(value) },
  };
}

const sampleLoan = { account: receipts.aliceOrielAccount, asset: manifest.assets.fundShare.contractId, pledged: 12_000_000_000_000n };
const sampleNav = { price: 10_000_000n, timestamp: 1797607950n, age: 1n };
const sampleHealth = {
  debt: 10_025_000_000_000n, pledged: sampleLoan.pledged, effective: sampleLoan.pledged,
  ltv_bps: xdr.ScVal.scvU32(8354), liquidation_nav: 9_282_407n, pause_reason: null,
};

it("normalizes v0.1 wrappers and simulates only unsigned envelopes", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>()
    .mockResolvedValueOnce(simulated({ ...sampleLoan, close_reason: ["None"] }))
    .mockResolvedValueOnce(simulated({ ...sampleHealth, nav: ["Some", sampleNav], state: ["Open"] }))
    .mockResolvedValueOnce(simulated({ ...sampleLoan, pledged: 0n, close_reason: ["Foreclosed"] }))
    .mockResolvedValueOnce(simulated({ ...sampleHealth, pledged: 0n, debt: 0n, effective: 0n, nav: ["None"], state: ["Closed"] }));
  const client = createOrielClient({ mode: "testnet", manifest, server: { simulateTransaction } });
  await expect(client.getPosition("1")).resolves.toMatchObject({
    source: "testnet", kind: "success",
    value: {
      source: "testnet", closeReason: null, status: "Active", pledgedShares: sampleLoan.pledged,
      ltvBps: 8354, debt: sampleHealth.debt, nav: { source: "testnet", ...sampleNav, stale: false },
    },
  });
  await expect(client.getPosition("1")).resolves.toMatchObject({
    kind: "success", value: { closeReason: "Foreclosed", status: "Foreclosed", nav: undefined, ltvBps: null },
  });
  for (const [transaction] of simulateTransaction.mock.calls) {
    expect(transaction.signatures).toHaveLength(0);
    expect(transaction.networkPassphrase).toBe(manifest.networkPassphrase);
  }
});

it("does not replace a testnet RPC failure with fixture data", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>().mockRejectedValue(new Error("offline"));
  const client = createOrielClient({ mode: "testnet", manifest, server: { simulateTransaction } });
  await expect(client.getNav()).resolves.toMatchObject({ source: "testnet", kind: "failed", reason: "rpc-unavailable" });
});

it.skipIf(process.env.ORIEL_LIVE_TEST !== "1")("reads NAV and the recorded position on testnet without signing", async () => {
  const client = createOrielClient({ mode: "testnet", manifest });
  const [nav, position] = await Promise.all([client.getNav(), client.getPosition("1")]);
  expect(nav.kind === "success", JSON.stringify(nav, (_, value) => typeof value === "bigint" ? value.toString() : value)).toBe(true);
  expect(position.kind === "success", JSON.stringify(position, (_, value) => typeof value === "bigint" ? value.toString() : value)).toBe(true);
  if (nav.kind === "success") {
    expect(nav.value.price).toBeGreaterThan(0n);
    expect(nav.value.timestamp).toBeGreaterThan(0n);
  }
  if (position.kind === "success") expect(position.value.account).toBe(receipts.aliceOrielAccount);
}, 20_000);
