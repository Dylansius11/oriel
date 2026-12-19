import { nativeToScVal, rpc, scValToNative, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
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
      ltvBps: 8354, debt: sampleHealth.debt, nav: { source: "testnet", ...sampleNav, stale: false, asOfLedger: manifest.deploymentLedger },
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

it("does not combine a loan and health read with different pledged shares", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>()
    .mockResolvedValueOnce(simulated({ ...sampleLoan, close_reason: ["None"] }))
    .mockResolvedValueOnce(simulated({
      ...sampleHealth, pledged: sampleLoan.pledged + 1n, nav: ["Some", sampleNav], state: ["Open"],
    }));
  const client = createOrielClient({ mode: "testnet", manifest, server: { simulateTransaction } });
  await expect(client.getPosition("2")).resolves.toMatchObject({
    kind: "failed", reason: "simulation-failed", message: "The loan changed while it was being read.",
  });
});

it("does not replace a testnet RPC failure with fixture data", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>().mockRejectedValue(new Error("offline"));
  const client = createOrielClient({ mode: "testnet", manifest, server: { simulateTransaction } });
  await expect(client.getNav()).resolves.toMatchObject({ source: "testnet", kind: "failed", reason: "rpc-unavailable" });
});

it("uses the checked-in deployment by default and reports account and NAV read ledgers", async () => {
  const simulateTransaction = vi.fn<rpc.Server["simulateTransaction"]>()
    .mockResolvedValueOnce(simulated(true))
    .mockResolvedValueOnce(simulated(sampleNav));
  const client = createOrielClient({ mode: "testnet", server: { simulateTransaction } });
  await expect(client.getAccount(manifest.roles.alice)).resolves.toMatchObject({
    kind: "success", value: { address: receipts.aliceOrielAccount, deployed: true, asOfLedger: manifest.deploymentLedger },
  });
  await expect(client.getNav()).resolves.toMatchObject({
    kind: "success", value: { price: sampleNav.price, stale: false, asOfLedger: manifest.deploymentLedger },
  });
});

it.skipIf(process.env.ORIEL_LIVE_TEST !== "1")("reads Alice's active and settled loans on testnet without signing", async () => {
  const client = createOrielClient({ mode: "testnet" });
  const server = new rpc.Server(manifest.rpcUrl, { timeout: 15_000 });
  const closedBeat = receipts.beats.find(({ beatId }) => beatId === "B09");
  const moveOutBeat = receipts.beats.find(({ beatId }) => beatId === "B10");
  if (!closedBeat?.txHash || !moveOutBeat?.txHash) throw new Error("Missing the receipt transaction hashes");
  const [account, loan, health, openLoan, openHealth, nav, pool, foreclosure, moveOut] = await Promise.all([
    client.getAccount(manifest.roles.alice),
    client.getLoan("1"),
    client.getHealth("1"),
    client.getLoan("2"),
    client.getHealth("2"),
    client.getNav(),
    client.poolState(),
    server.getTransaction(closedBeat.txHash),
    server.getTransaction(moveOutBeat.txHash),
  ]);
  expect(account).toMatchObject({ kind: "success", value: { address: receipts.aliceOrielAccount, deployed: true } });
  expect(loan).toMatchObject({ kind: "success", value: { account: receipts.aliceOrielAccount, closeReason: "Foreclosed", pledgedShares: 0n } });
  expect(health).toMatchObject({ kind: "success", value: { status: "Closed", pledgedShares: 0n, debt: 0n } });
  expect(openLoan).toMatchObject({
    kind: "success",
    value: { id: "2", account: receipts.aliceOrielAccount, asset: manifest.assets.fundShare.contractId, closeReason: null },
  });
  expect(openHealth).toMatchObject({
    kind: "success",
    value: { status: "Active", pauseReason: null, nav: { price: expect.any(BigInt), stale: false } },
  });
  expect(nav).toMatchObject({ kind: "success", value: { price: expect.any(BigInt), age: expect.any(BigInt), stale: false } });
  if (openLoan.kind !== "success" || openHealth.kind !== "success" || pool.kind !== "success") {
    throw new Error("Missing live loan #2 or pool state");
  }
  expect(openLoan.value.pledgedShares).toBeGreaterThan(0n);
  expect(openHealth.value.pledgedShares).toBe(openLoan.value.pledgedShares);
  expect(openHealth.value.effectiveShares).toBeGreaterThan(0n);
  expect(openHealth.value.debt).toBeGreaterThan(0n);
  expect(openHealth.value.ltvBps).toBeGreaterThan(0);
  expect(openHealth.value.liquidationNav).toBeGreaterThan(0n);
  expect(pool.value.borrows).toBeGreaterThan(0n);
  expect(pool.value.utilizationBps).toBeGreaterThan(0);
  expect(foreclosure.status).toBe(rpc.Api.GetTransactionStatus.SUCCESS);
  expect(moveOut.status).toBe(rpc.Api.GetTransactionStatus.SUCCESS);
  if (foreclosure.status !== rpc.Api.GetTransactionStatus.SUCCESS || !foreclosure.returnValue
    || moveOut.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error("Missing successful foreclosure or move-out data");
  expect(foreclosure.ledger).toBe(closedBeat.ledger);
  expect(moveOut.ledger).toBe(moveOutBeat.ledger);
  const shares = 401_774_473_415n;
  expect(scValToNative(foreclosure.returnValue)).toMatchObject({ shares_unsold: shares, bad_debt: 0n });
  const transfer = TransactionBuilder.fromXDR(moveOut.envelopeXdr, manifest.networkPassphrase).operations[0];
  if (transfer.type !== "invokeHostFunction" || transfer.func.type !== "hostFunctionTypeInvokeContract") {
    throw new Error("Missing the residual share transfer");
  }
  expect(transfer.func.value.args.map((arg) => scValToNative(arg))).toEqual([receipts.aliceOrielAccount, manifest.roles.alice, shares]);
  for (const view of [account, loan, health, nav, pool]) {
    if (view.kind !== "success") throw new Error("Missing live view");
    expect(view.value.asOfLedger).toBeGreaterThanOrEqual(moveOut.ledger);
  }
  for (const view of [openLoan, openHealth, pool]) {
    expect(view.value.asOfLedger).toBeGreaterThanOrEqual(6330791);
  }
}, 20_000);
