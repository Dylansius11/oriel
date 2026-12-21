import { Account, Address, Contract, nativeToScVal, rpc, scValToNative, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import lienCapture from "../../../deployments/owner-call-lien-active-simulation.json" with { type: "json" };
import receipts from "../../../deployments/testnet-owner-call-receipts.json" with { type: "json" };
import manifest from "../../../deployments/testnet-owner-call.json" with { type: "json" };
import { buildTransferAsset, createOrielClient, decodeSimulationRefusal } from "../src/index.js";
import type { WalletSession } from "../src/wallet.js";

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
  const targets = simulateTransaction.mock.calls.map(([tx]) => {
    const op = tx.operations[0];
    if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected a contract view");
    return Address.fromScAddress(op.func.value.contractAddress).toString();
  });
  expect(targets).toEqual([receipts.factoryContractId, receipts.navFeedContractId]);
});

it.skipIf(process.env.ORIEL_LIVE_TEST !== "1")("proves v0.3 account, loans, pool and owner_call with read-only Testnet RPC", async () => {
  const server = new rpc.Server(manifest.rpcUrl, { timeout: 15_000 });
  const client = createOrielClient({ mode: "testnet", server });
  const { founderSetup, openLoans: { loan2Alice, loan3Bob } } = receipts;
  const shares = manifest.assets.fundShare;
  const session = (owner: string): WalletSession => ({ owner, walletId: "live-read-only", networkPassphrase: manifest.networkPassphrase });
  const read = async (contract: string, method: string, ...args: xdr.ScVal[]) => {
    const tx = new TransactionBuilder(new Account(founderSetup.owner, "0"), { fee: "100", networkPassphrase: manifest.networkPassphrase })
      .addOperation(new Contract(contract).call(method, ...args)).setTimeout(30).build();
    const simulation = await server.simulateTransaction(tx, undefined, "record");
    if (rpc.Api.isSimulationError(simulation)) throw new Error(`${method}: ${simulation.error}`);
    if (!simulation.result || rpc.Api.isSimulationRestore(simulation)) throw new Error(`${method}: unavailable result`);
    return { value: scValToNative(simulation.result.retval) as unknown, ledger: simulation.latestLedger };
  };
  const [account, owner, balance, alice, bob, pool, allowed, refused] = await Promise.all([
    client.getAccount(founderSetup.owner),
    read(founderSetup.account, "owner"),
    read(shares.contractId, "balance", new Address(founderSetup.account).toScVal()),
    client.getLoan(String(loan2Alice.loanId)),
    client.getLoan(String(loan3Bob.loanId)),
    client.poolState(),
    buildTransferAsset(session(founderSetup.owner), { asset: shares.contractId, to: shares.issuer, amount: "0.0000001" }, { server }),
    buildTransferAsset(session(loan2Alice.owner), { asset: shares.contractId, to: shares.issuer, amount: "0.0000001" }, { server }),
  ]);
  expect(account).toMatchObject({ kind: "success", value: { address: founderSetup.account, deployed: true } });
  expect(owner.value).toBe(founderSetup.owner);
  expect(balance.value).toBe(BigInt(founderSetup.orshBalance));
  for (const [result, receipt] of [[alice, loan2Alice], [bob, loan3Bob]] as const) {
    expect(result).toMatchObject({ kind: "success", value: {
      id: String(receipt.loanId), account: receipt.account, pledgedShares: BigInt(receipt.pledged), asset: shares.contractId, closeReason: null,
    } });
    if (result.kind === "success") expect(result.value.asOfLedger).toBeGreaterThanOrEqual(receipt.ledger);
  }
  if (pool.kind !== "success") throw new Error(`Pool read failed: ${JSON.stringify(pool)}`);
  expect(pool.value.borrows).toBeGreaterThan(0n);
  expect(pool.value.utilizationBps).toBeGreaterThan(0);
  expect(pool.value.utilizationBps).toBeLessThanOrEqual(10_000);
  expect(allowed).toMatchObject({ kind: "ready", account: founderSetup.account, result: null });
  if (allowed.kind !== "ready") throw new Error(`Founder simulation was not ready: ${JSON.stringify(allowed)}`);
  expect(TransactionBuilder.fromXDR(allowed.unsignedXdr, manifest.networkPassphrase).signatures).toHaveLength(0);
  expect(refused).toMatchObject({ kind: "refused", stage: "simulate", refusal: { code: 100, name: "LienActive" } });
  expect(refused).toMatchObject({ refusal: decodeSimulationRefusal({ events: lienCapture.events }) });
  console.info("v0.3 read-only proof", {
    ownerLedger: owner.ledger, balanceLedger: balance.ledger, poolLedger: pool.value.asOfLedger,
    utilizationBps: pool.value.utilizationBps, founderSimulationLedger: allowed.simulatedLedger,
    loan2Ledger: alice.kind === "success" ? alice.value.asOfLedger : null,
    loan3Ledger: bob.kind === "success" ? bob.value.asOfLedger : null,
  });
}, 35_000);
