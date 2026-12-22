import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { Account, Address, Contract, nativeToScVal, Networks, type rpc, scValToNative, SorobanDataBuilder, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import tier1 from "../../../deployments/testnet-tier1-receipts.json" with { type: "json" };
import { deriveOrielAddress } from "../src/address.js";
import { buildGuardianCancelMessage } from "../src/safeguards-guardian.js";
import {
  buildCancelPayment, buildClearGuardian, buildExecutePayment, buildQueuePayment, buildSetGuardian, createGuardianKey, decodeSafeguardsRefusal,
  exportGuardianKey, getClawbackClock, getGuardian, getQueuedPayments, importGuardianKey, simulateClawbackExecute,
} from "../src/safeguards.js";
import { manifest, type OwnerCallBuildResult } from "../src/transaction-build.js";

const account = tier1.actors.carolOrielAccount;
const recipient = tier1.actors.carolOwner;
const session = { owner: tier1.actors.sponsor, walletId: "safeguards-test", networkPassphrase: Networks.TESTNET };
const closeTime = 1_797_772_066;
const latestLedger = 6_379_236;
const guardianKey = createGuardianKey();

function transactionCall(transaction: unknown) {
  if (!(transaction instanceof Transaction)) throw new Error("Expected a regular transaction.");
  const [op] = transaction.operations;
  if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected a contract call.");
  return op.func.value;
}

function simulation(retval: xdr.ScVal, call?: xdr.InvokeContractArgs): rpc.Api.SimulateTransactionSuccessResponse {
  const auth = call ? [new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: [],
    }),
  })] : [];
  return { id: "test", _parsed: true, latestLedger, events: [], transactionData: new SorobanDataBuilder(), minResourceFee: "0", result: { retval, auth } };
}

function queue(executeAfter: number, status = "Pending") {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("amount"), val: nativeToScVal(1_000_000_000_000n, { type: "i128" }) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("execute_after"), val: nativeToScVal(BigInt(executeAfter), { type: "u64" }) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("recipient"), val: new Address(recipient).toScVal() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("status"), val: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(status)]) }),
  ]);
}

function mockServer(read: (call: xdr.InvokeContractArgs) => rpc.Api.SimulateTransactionResponse) {
  return {
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async (transaction) => read(transactionCall(transaction))),
    getAccount: vi.fn<rpc.Server["getAccount"]>(async (address) => new Account(address, "1")),
    getLatestLedger: vi.fn<rpc.Server["getLatestLedger"]>(async () => ({ closeTime: String(closeTime), sequence: latestLedger }) as rpc.Api.GetLatestLedgerResponse),
  };
}

it("reads queue ids in bounded batches up to the first missing id and uses the exact ledger second", async () => {
  const seen: bigint[] = [];
  const rows = [queue(closeTime + 1), queue(closeTime), queue(closeTime + 1, "Executed"), queue(closeTime + 1, "Cancelled"), nativeToScVal(null), queue(closeTime)];
  const server = mockServer(({ args, functionName }) => {
    expect(functionName.toString()).toBe("queued_payment");
    expect(args[0].type).toBe("scvU64");
    const id: bigint = scValToNative(args[0]);
    seen.push(id);
    return simulation(rows[Number(id) - 1] ?? nativeToScVal(null));
  });
  const result = await getQueuedPayments(account, { server });
  expect(result.kind === "success" && result.value.map(({ id, status }) => [id, status])).toEqual([
    ["1", "waiting"], ["2", "ready"], ["3", "executed"], ["4", "cancelled"],
  ]);
  expect(seen).toEqual([1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n]);
  expect(server.getLatestLedger).toHaveBeenCalledOnce();
});

it("projects clock statuses at the boundary, preserving terminal actions", async () => {
  const server = mockServer(({ args, functionName }) => {
    if (functionName.toString() === "config") return simulation(nativeToScVal({ delay_secs: 86_400n, token: manifest.assets.usdc.contractId }));
    expect(functionName.toString()).toBe("get_action");
    const id: bigint = scValToNative(args[0]);
    const status = id === 3n ? "EmergencyExecuted" : id === 4n ? "Cancelled" : "Pending";
    return simulation(id > 4n ? nativeToScVal(null) : nativeToScVal({
      id, kind: ["Freeze"], target: recipient, amount: 0n, reason: "Announcement", proposed_at: 1n,
      execute_after: BigInt(id === 1n ? closeTime + 1 : closeTime), status: [status],
    }));
  });
  const result = await getClawbackClock({ server });
  expect(result.kind === "success" && result.value.actions.map(({ status }) => status)).toEqual(["waiting", "ready", "executed", "cancelled"]);
  expect(result.kind === "success" && result.value.delaySeconds).toBe(86_400);
});

it("simulates the issuer call and decodes the live refusal range", async () => {
  const server = mockServer(({ args, functionName }) => {
    expect(functionName.toString()).toBe("execute_action");
    expect(scValToNative(args[0])).toBe(1n);
    return { id: "test", latestLedger, _parsed: true, events: [], error: "HostError: Error(Contract, #701)" };
  });
  await expect(simulateClawbackExecute("1", { server })).resolves.toMatchObject({ kind: "refused", errorNumber: 701, reason: { name: "DelayNotElapsed" } });
  expect(decodeSafeguardsRefusal(603)?.name).toBe("SignatureInvalid");
  expect(decodeSafeguardsRefusal(709)?.name).toBe("EmergencyAuthFailed");
  expect(decodeSafeguardsRefusal(710)).toBeNull();
});

it("returns disabled only when the live account instance has no guardian field", async () => {
  const key = new Contract(account).getFootprint();
  if (key.type !== "contractData") throw new Error("Expected a contract instance footprint.");
  const getLedgerEntries = vi.fn<rpc.Server["getLedgerEntries"]>(async () => ({ latestLedger, entries: [{
    key, val: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(), contract: new Address(account).toScAddress(), key: key.value.key, durability: key.value.durability,
      val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableStellarAsset(), storage: [] })),
    })),
  }] }));
  const server = { getLedgerEntries };
  await expect(getGuardian(account, { server })).resolves.toEqual({ mode: "testnet", source: "testnet", kind: "success", value: { enabled: false } });
  expect(getLedgerEntries).toHaveBeenCalledWith(key);
  getLedgerEntries.mockResolvedValueOnce({ latestLedger, entries: [] });
  await expect(getGuardian(account, { server })).resolves.toMatchObject({ kind: "failed", reason: "simulation-failed" });
});

it("matches the independent XDR vector authenticated by the recorded successful cancel at ledger 6349563", () => {
  const vector = "AAAAEAAAAAEAAAAHAAAADwAAAA9PUklFTF9DQU5DRUxfVjAAAAAADQAAACDO4DAtWYRNMr3KkVyCA91Esz+7ftwZBR6jer7fKOzUcgAAABIAAAABDomQhcxOZOtjx2el5ehExZtdh2BAM9/1w15IMgaNlP0AAAAFAAAAAAAAAAEAAAASAAAAAAAAAAC1Hm5Ij1MH4NeOmAReIcf/1UmBLkt6+jQwntxZGimwvwAAAAoAAAAAAAAAAAAAAOjUpRAAAAAABQAAAABrJ9Mi";
  const message = buildGuardianCancelMessage(account, 1n, { recipient, amount: 1_000_000_000_000n, executeAfter: BigInt(closeTime) });
  expect(btoa(String.fromCharCode(...message))).toBe(vector);
});

it("exports and imports versioned guardian keys and rejects damaged input without echoing it", () => {
  const file = exportGuardianKey(guardianKey);
  const key = importGuardianKey(file);
  if ("kind" in key) throw new Error("Valid guardian key did not import.");
  expect(key.publicKey.length).toBe(1_312);
  expect(key.secretKey.length).toBe(2_560);
  expect(key.fingerprint).toBe(guardianKey.fingerprint);
  expect(key.secretKey.every((byte, i) => byte === guardianKey.secretKey[i])).toBe(true);
  const data = JSON.parse(file);
  for (const badInput of [
    "{", JSON.stringify({ ...data, version: 2 }), JSON.stringify({ ...data, algorithm: "ML-DSA-65" }),
    JSON.stringify({ ...data, publicKey: data.publicKey.slice(4) }), JSON.stringify({ ...data, secretKey: data.secretKey.slice(4) }),
    JSON.stringify({ ...data, secretKey: `!${data.secretKey.slice(1)}` }),
    JSON.stringify({ ...data, publicKey: `${data.publicKey[0] === "A" ? "B" : "A"}${data.publicKey.slice(1)}` }),
  ]) {
    const result = importGuardianKey(badInput);
    expect("kind" in result && result.reason).toBe("invalid-guardian-key");
  }
});

function builtCall(result: OwnerCallBuildResult) {
  if (result.kind !== "ready") throw new Error(`Expected ready; got ${result.kind}.`);
  const tx = TransactionBuilder.fromXDR(result.unsignedXdr, Networks.TESTNET);
  if (!(tx instanceof Transaction)) throw new Error("Expected a regular unsigned envelope.");
  const call = transactionCall(tx);
  return { tx, name: call.functionName.toString(), address: Address.fromScAddress(call.contractAddress).toString(), args: call.args };
}

const builderServer = (overrideAuth?: boolean) => mockServer((call) => {
  const method = call.functionName.toString();
  if (method === "queued_payment") return simulation(queue(closeTime));
  const tag = method === "owner_call" ? scValToNative(call.args[0])[0] : method;
  const retval = tag === "QueuePayment" ? nativeToScVal(2n, { type: "u64" })
    : tag === "execute_payment" ? nativeToScVal(1_000_000_000_000n, { type: "i128" }) : nativeToScVal(null);
  return simulation(retval, (overrideAuth ?? method === "owner_call") ? call : undefined);
});

describe("shared wallet pipeline", () => {
  it("encodes SetGuardian with a sorted symbol map and exact types", async () => {
    const built = builtCall(await buildSetGuardian(session, { publicKey: guardianKey.publicKey, threshold: "2.50", delaySeconds: 600 }, { server: builderServer() }));
    expect(built.address).toBe(deriveOrielAddress(session.owner, manifest));
    expect(built.name).toBe("owner_call");
    const variant = built.args[0];
    if (variant.type !== "scvVec" || !variant.value) throw new Error("Expected an OwnerCall variant.");
    const [tag, map] = variant.value;
    expect(scValToNative(tag)).toBe("SetGuardian");
    if (map.type !== "scvMap" || !map.value) throw new Error("Expected a guardian config map.");
    expect(map.value.map(({ key, val }) => [scValToNative(key), val.type])).toEqual([["delay_secs", "scvU64"], ["public_key", "scvBytes"], ["threshold", "scvI128"]]);
    const config = scValToNative(map);
    expect(config.delay_secs).toBe(600n);
    expect(config.threshold).toBe(25_000_000n);
    expect(guardianKey.publicKey.every((byte, index) => byte === config.public_key[index])).toBe(true);
  });

  it("encodes ClearGuardian and QueuePayment as owner calls", async () => {
    const options = { server: builderServer() };
    const clear = builtCall(await buildClearGuardian(session, options));
    expect(clear.name).toBe("owner_call");
    expect(clear.args.map(scValToNative)).toEqual([["ClearGuardian"]]);
    const queued = builtCall(await buildQueuePayment(session, { to: recipient, amount: 4n }, options));
    expect(queued.name).toBe("owner_call");
    expect(queued.args.map(scValToNative)).toEqual([["QueuePayment", recipient, 4n]]);
    const variant = queued.args[0];
    if (variant.type !== "scvVec" || !variant.value) throw new Error("Expected an OwnerCall variant.");
    expect(variant.value.map((arg) => arg.type)).toEqual(["scvSymbol", "scvAddress", "scvI128"]);
  });

  it("encodes an independently verifiable cancellation signature and a fee-only payment execution", async () => {
    const options = { server: builderServer() };
    const cancelled = builtCall(await buildCancelPayment(session, { account, id: "1", guardianKey }, options));
    expect(cancelled.name).toBe("cancel_payment");
    expect(cancelled.tx.source).toBe(session.owner);
    expect(cancelled.address).toBe(account);
    const [id, signature] = cancelled.args.map(scValToNative);
    expect(id).toBe(1n);
    expect(signature.length).toBe(2_420);
    const message = buildGuardianCancelMessage(account, id, { recipient, amount: 1_000_000_000_000n, executeAfter: BigInt(closeTime) });
    expect(ml_dsa44.verify(signature, message, guardianKey.publicKey, { context: new Uint8Array(0) })).toBe(true);
    const executed = builtCall(await buildExecutePayment(session, { account, id: 1n }, options));
    expect(executed.name).toBe("execute_payment");
    expect(executed.address).toBe(account);
    expect(executed.args.map(scValToNative)).toEqual([1n]);
  });

  it("rejects nonempty authorization in fee-only mode and empty authorization in default mode", async () => {
    await expect(buildExecutePayment(session, { account, id: 1n }, { server: builderServer(true) })).resolves.toMatchObject({ kind: "failed", reason: "additional-auth" });
    await expect(buildClearGuardian(session, { server: builderServer(false) })).resolves.toMatchObject({ kind: "failed", reason: "additional-auth" });
  });
});
