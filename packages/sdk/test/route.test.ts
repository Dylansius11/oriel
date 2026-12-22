import {
  Account, Address, Contract, Keypair, nativeToScVal, Networks, Operation, type rpc, scValToNative, SorobanDataBuilder, StrKey,
  Transaction, TransactionBuilder, xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import manifest from "../../../deployments/testnet-owner-call.json" with { type: "json" };
import { deriveOrielAddress } from "../src/address.js";
import { loadManifest } from "../src/manifest.js";
import { submitOwnerCall } from "../src/owner-call.js";
import { decodeRefusal } from "../src/refusals.js";
import { routeCreateArgs, routeExecutable, routeWasmHash } from "../src/route-address.js";
import { parseRouteInstance, payeeKey } from "../src/route-read.js";
import {
  buildCreateRoute, buildRemovePayee, buildRoutePayment, buildSendToRoute, buildSetAutoRepay, buildSetPayee, buildSweep,
  checkRoutePayment, getPayeeRules, getRoute, getRouteActivity, routeAddressFor, TEST_PAYEES,
} from "../src/route.js";
import { sacBalanceKey } from "../src/sac-balances.js";
import type { OwnerCallBuildResult } from "../src/transaction-build.js";

const market = manifest.contracts["oriel-market"].contractId;
const usdc = manifest.assets.usdc.contractId;
const alice = manifest.roles.alice;
/** Returned by a testnet create simulation for alice on 2026-12-22 (ledger 6379966). */
const aliceRoute = "CDQUY4MMLIFO5JMTYMXKGTT7YCNH7IBABQDXY26OLTG4OHUDMWY2SBKG";
const createAuth = "AAAAAAAAAAIAAAAAAAAAAAAAAABojWcTQrBSmByAE/qdYFaBlAPFpUO8XUY4lOekkHLCquW/HHP2cZSxxoodTQnNEDub+x4LRJDX1d7bqO4SQ1XbAAAAAJAqxYTgKq1qKYSrHX0VqXSR7iBytrk3X7e2i0aS3P9VAAAAAQAAABEAAAABAAAAAwAAAA8AAAAGbWFya2V0AAAAAAASAAAAAVn1FBziKA+y30FmCGQH6ufaMVnC8xE7RlMfp/WCtce7AAAADwAAAAVvd25lcgAAAAAAABIAAAAAAAAAAGiNZxNCsFKYHIAT+p1gVoGUA8WlQ7xdRjiU56SQcsKqAAAADwAAAApzdGFibGVjb2luAAAAAAASAAAAAbOLwaiE80iycVvcWqSr/+AUCEMCnuA4cZFtDqoTM4dPAAAAAA==";
/** Instance entry of the recorded demo Route CAVHCFFN...K3YAG (ledger 6379967). */
const recordedInstance = "AAAABgAAAAAAAAABKnEUrdGrRr7n16gimNlb6Lj5rh+tE115xFktvjabvK0AAAAUAAAAAQAAABMAAAAAkCrFhOAqrWophKsdfRWpdJHuIHK2uTdft7aLRpLc/1UAAAABAAAAAwAAABAAAAABAAAAAQAAAA8AAAAQQWNjb3VudGVkQmFsYW5jZQAAAAoAAAAAAAAAAAAAAAROr5kAAAAAEAAAAAEAAAABAAAADwAAAAlBdXRvUmVwYXkAAAAAAAARAAAAAQAAAAIAAAAPAAAAB2xvYW5faWQAAAAABQAAAAAAAAAFAAAADwAAAAlzd2VlcF9icHMAAAAAAAADAAAJxAAAABAAAAABAAAAAQAAAA8AAAAESW5pdAAAABEAAAABAAAAAwAAAA8AAAAGbWFya2V0AAAAAAASAAAAAVn1FBziKA+y30FmCGQH6ufaMVnC8xE7RlMfp/WCtce7AAAADwAAAAVvd25lcgAAAAAAABIAAAAAAAAAALUebkiPUwfg146YBF4hx//VSYEuS3r6NDCe3FkaKbC/AAAADwAAAApzdGFibGVjb2luAAAAAAASAAAAAbOLwaiE80iycVvcWqSr/+AUCEMCnuA4cZFtDqoTM4dP";

const key = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(7));
const owner = key.publicKey();
const route = routeAddressFor(owner);
const account = deriveOrielAddress(owner, loadManifest());
const payee = manifest.roles.lp;
const otherOwner = manifest.roles.keeper;
const session = { owner, walletId: "mock", networkPassphrase: Networks.TESTNET };
const ledger = manifest.deploymentLedger + 100;
const now = 1_797_800_000;
const u64 = (value: bigint) => nativeToScVal(value, { type: "u64" });
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const address = (value: string) => new Address(value).toScVal();
const struct = (fields: Record<string, xdr.ScVal>) => xdr.ScVal.scvMap(
  Object.entries(fields).map(([name, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val })),
);
const variant = (name: string) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name)]);

type Entry = { key: xdr.LedgerKey; val: xdr.LedgerEntryData };

function contractData(contract: string, dataKey: xdr.ScVal, val: xdr.ScVal) {
  return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
    ext: xdr.ExtensionPoint.v0(), contract: new Address(contract).toScAddress(), key: dataKey,
    durability: xdr.ContractDataDurability.persistent, val,
  }));
}

interface InstanceFields {
  owner?: string; market?: string; stablecoin?: string; accounted?: bigint;
  autoRepay?: { loanId: bigint; sweepBps: number }; executable?: xdr.ContractExecutable;
}

function instance(fields: InstanceFields = {}, routeAddress = route): Entry {
  const storage = [
    new xdr.ScMapEntry({ key: variant("Init"), val: struct({
      market: address(fields.market ?? market), owner: address(fields.owner ?? owner), stablecoin: address(fields.stablecoin ?? usdc),
    }) }),
    new xdr.ScMapEntry({ key: variant("AccountedBalance"), val: i128(fields.accounted ?? 0n) }),
  ];
  if (fields.autoRepay) storage.push(new xdr.ScMapEntry({ key: variant("AutoRepay"), val: struct({
    loan_id: u64(fields.autoRepay.loanId), sweep_bps: nativeToScVal(fields.autoRepay.sweepBps, { type: "u32" }),
  }) }));
  return {
    key: new Contract(routeAddress).getFootprint(),
    val: contractData(routeAddress, xdr.ScVal.scvLedgerKeyContractInstance(), xdr.ScVal.scvContractInstance(
      new xdr.ScContractInstance({ executable: fields.executable ?? routeExecutable, storage }),
    )),
  };
}

function routeBalance(amount: bigint): Entry {
  return { key: sacBalanceKey(manifest.assets.usdc, route), val: contractData(usdc, variant("Balance"), nativeToScVal(
    { amount, authorized: true, clawback: false }, { type: { amount: ["symbol", "i128"], authorized: ["symbol"], clawback: ["symbol"] } },
  )) };
}

function trustline(holder: string, balance = 0n, flags = 1): Entry {
  return { key: sacBalanceKey(manifest.assets.usdc, holder), val: xdr.LedgerEntryData.trustline(new xdr.TrustLineEntry({
    accountId: Keypair.fromPublicKey(holder).xdrAccountId(),
    asset: new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(holder).xdrAccountId(),
      asset: xdr.TrustLineAsset.assetTypeCreditAlphanum4(new xdr.AlphaNum4({
        assetCode: new TextEncoder().encode(manifest.assets.usdc.code),
        issuer: Keypair.fromPublicKey(manifest.assets.usdc.issuer).xdrAccountId(),
      })),
    }).asset,
    balance, limit: 9_223_372_036_854_775_807n, flags, ext: xdr.TrustLineEntryExt.v0(),
  })) };
}

function payeeEntry(who: string, rule: { cap: bigint; spent: bigint; expiresAt: number }): Entry {
  return { key: payeeKey(route, who), val: contractData(route, variant("Payee"), struct({
    cap: i128(rule.cap), expires_at: u64(BigInt(rule.expiresAt)), spent: i128(rule.spent),
  })) };
}

function invoked(tx: Transaction) {
  const [operation] = tx.operations;
  if (operation.type !== "invokeHostFunction" || operation.func.type !== "hostFunctionTypeInvokeContract") {
    throw new Error("Expected a contract call");
  }
  return operation.func.value;
}

type Answer = { retval: xdr.ScVal } | { error: string } | "down";

/** A ledger with the given entries. Views answer from `views`; wallet actions echo their own root authorization. */
function chain(entries: Entry[], views: Record<string, Answer> = {}) {
  const simulated: string[] = [];
  return {
    simulated,
    getAccount: vi.fn<rpc.Server["getAccount"]>(async (id) => new Account(id, "1234")),
    getLatestLedger: vi.fn(async () => ({ id: "ledger", protocolVersion: "23", sequence: ledger, closeTime: String(now) }) as unknown as rpc.Api.GetLatestLedgerResponse),
    getLedgerEntries: vi.fn<rpc.Server["getLedgerEntries"]>(async (...keys) => {
      const wanted = new Set(keys.map((item) => item.toXDR("base64")));
      return {
        latestLedger: ledger,
        entries: entries.filter((entry) => wanted.has(entry.key.toXDR("base64")))
          .map((entry) => ({ key: entry.key, val: entry.val, lastModifiedLedgerSeq: ledger })),
      };
    }),
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async (tx) => {
      if (!(tx instanceof Transaction)) throw new Error("Expected an ordinary transaction");
      const call = invoked(tx);
      const method = call.functionName.toString();
      simulated.push(method);
      const answer = views[method] ?? { retval: xdr.ScVal.scvVoid() };
      if (answer === "down") throw new Error("offline");
      const base = { id: "route-simulation", latestLedger: ledger, events: [], _parsed: true as const };
      if ("error" in answer) return { ...base, error: answer.error };
      const auth = method === "sweep_repay" ? [] : [new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: [],
        }),
      })];
      return {
        ...base, minResourceFee: "2300", result: { retval: answer.retval, auth },
        transactionData: new SorobanDataBuilder().setResources(1234, 456, 789).setResourceFee(2300n),
      };
    }),
  };
}

const debt = (value: bigint): Answer => ({ retval: i128(value) });
const loan = (holder: string, closeReason: string): Answer => ({ retval: struct({
  account: address(holder), asset: address(manifest.assets.fundShare.contractId), close_reason: variant(closeReason), pledged: i128(1n),
}) });
const refusedWith = (code: number): Answer => ({ error: `HostError: Error(Contract, #${code})` });

function ready(result: OwnerCallBuildResult) {
  if (result.kind !== "ready") throw new Error(`Expected an unsigned envelope, got ${JSON.stringify(result)}`);
  const tx = TransactionBuilder.fromXDR(result.unsignedXdr, Networks.TESTNET);
  if (!(tx instanceof Transaction)) throw new Error("Expected an ordinary transaction");
  return { ...result, tx };
}

function call(tx: Transaction) {
  const { contractAddress, functionName, args } = invoked(tx);
  return [Address.fromScAddress(contractAddress).toString(), functionName.toString(), args.map((arg) => scValToNative(arg))];
}

async function message(result: Promise<OwnerCallBuildResult>) {
  const built = await result;
  return built.kind === "failed" ? built.message : `unexpected ${built.kind}`;
}

async function success<T>(read: Promise<{ kind: string; value?: T }>): Promise<T> {
  const result = await read;
  if (result.kind !== "success") throw new Error(JSON.stringify(result));
  return result.value as T;
}

describe("Route address and stored data", () => {
  it("derives the address a testnet create simulation returned", () => {
    expect(routeAddressFor(alice)).toBe(aliceRoute);
    expect(routeAddressFor(owner)).not.toBe(aliceRoute);
    expect(() => routeAddressFor(account)).toThrow(RangeError);
  });

  it("parses the recorded testnet Route instance", () => {
    const parsed = parseRouteInstance(xdr.LedgerEntryData.fromXDR(recordedInstance, "base64"));
    expect(parsed.executable.equals(routeExecutable)).toBe(true);
    expect(parsed.init).toEqual({ owner: "GC2R43SIR5JQPYGXR2MAIXRBY775KSMBFZFXV6RUGCPNYWI2FGYL675M", market, stablecoin: usdc });
    expect(parsed.autoRepay).toEqual({ loanId: 5n, sweepBps: 2500 });
    expect(parsed.accounted).toBe(18_500_000_000n);
  });

  it("offers funded role accounts that are not the USDC issuer as test payees", () => {
    expect(TEST_PAYEES.map((item) => item.address)).toEqual([manifest.roles.lp, manifest.roles.liquidator]);
    expect(TEST_PAYEES.map((item) => item.address)).not.toContain(manifest.assets.usdc.issuer);
  });
});

describe("getRoute sweep preview", () => {
  const linked = { loanId: 9n, sweepBps: 5000 };
  const sweepOf = async (balance: bigint, accounted: bigint, views: Record<string, Answer>, autoRepay = linked) => {
    const server = chain([instance({ accounted, autoRepay }), routeBalance(balance)], views);
    const state = await success(getRoute(owner, { server }));
    if (state.kind !== "active") throw new Error("Expected an active Route");
    return { state, server };
  };

  it("floors the share of the new inflow", async () => {
    const { state } = await sweepOf(10_101n, 100n, { loan_debt: debt(1_000_000n) });
    expect(state).toEqual({ kind: "active", address: route, balance: 10_101n, autoRepay: linked,
      sweep: { ready: true, inflow: 10_001n, amount: 5_000n, debt: 1_000_000n } });
  });

  it("keeps the share owed after a payment made the accounted balance negative, capped by the balance", async () => {
    const { state } = await sweepOf(50n, -250n, { loan_debt: debt(1_000n) });
    expect(state.sweep).toEqual({ ready: true, inflow: 300n, amount: 50n, debt: 1_000n });
  });

  it("caps the share at the live debt", async () => {
    const { state } = await sweepOf(1_000n, 0n, { loan_debt: debt(20n) });
    expect(state.sweep).toEqual({ ready: true, inflow: 1_000n, amount: 20n, debt: 20n });
  });

  it.each([
    ["a repaid loan", debt(0n)],
    ["a loan the market does not know", refusedWith(310)],
  ])("reports %s as nothing to repay", async (_, answer) => {
    const { state } = await sweepOf(1_000n, 0n, { loan_debt: answer });
    expect(state.sweep).toEqual({ ready: false, reason: "loan-closed", inflow: 1_000n });
  });

  it("does not ask for debt when the share is zero or the inflow is too small", async () => {
    const zero = await sweepOf(1_000n, 0n, {}, { loanId: 9n, sweepBps: 0 });
    expect(zero.state.sweep).toEqual({ ready: false, reason: "not-set", inflow: 1_000n });
    const dust = await sweepOf(101n, 100n, {});
    expect(dust.state.sweep).toEqual({ ready: false, reason: "no-inflow", inflow: 1n });
    const none = await sweepOf(100n, 100n, {});
    expect(none.state.sweep).toEqual({ ready: false, reason: "no-inflow", inflow: 0n });
    expect([...zero.server.simulated, ...dust.server.simulated, ...none.server.simulated]).toEqual([]);
  });

  it("reports an empty Route that still owes a share as no balance", async () => {
    const { state } = await sweepOf(0n, -400n, { loan_debt: debt(1_000n) });
    expect(state.sweep).toEqual({ ready: false, reason: "no-balance", inflow: 400n });
  });

  it("says none only when a successful read finds no instance", async () => {
    await expect(success(getRoute(owner, { server: chain([]) }))).resolves.toEqual({ kind: "none", address: route });
  });

  it("keeps failed reads failures", async () => {
    const offline = chain([]);
    offline.getLedgerEntries.mockRejectedValue(new Error("offline"));
    await expect(getRoute(owner, { server: offline })).resolves.toMatchObject({ kind: "failed", reason: "rpc-unavailable" });
    const noDebt = chain([instance({ autoRepay: linked }), routeBalance(10n)], { loan_debt: "down" });
    await expect(getRoute(owner, { server: noDebt })).resolves.toMatchObject({ kind: "failed", reason: "rpc-unavailable" });
    const otherRefusal = chain([instance({ autoRepay: linked }), routeBalance(10n)], { loan_debt: refusedWith(316) });
    await expect(getRoute(owner, { server: otherRefusal })).resolves.toMatchObject({ kind: "refused", errorNumber: 316 });
  });

  it.each<[string, InstanceFields]>([
    ["owner", { owner: otherOwner }],
    ["market", { market: usdc }],
    ["stablecoin", { stablecoin: market }],
    ["wasm", { executable: xdr.ContractExecutable.contractExecutableWasm(new xdr.Hash(new Uint8Array(32).fill(1))) }],
  ])("does not trust an instance with another %s", async (_, fields) => {
    const server = chain([instance(fields), routeBalance(10n)]);
    await expect(getRoute(owner, { server })).resolves.toMatchObject({ kind: "failed", reason: "simulation-failed" });
    for (const built of [buildSweep(session, { server }), buildCreateRoute(session, { server })]) {
      await expect(message(built)).resolves.toContain("does not match");
    }
    expect(server.simulated).toEqual([]);
  });
});

describe("payees and activity", () => {
  it("returns limits with what is left and omits payees without a rule", async () => {
    const server = chain([
      payeeEntry(payee, { cap: 500n, spent: 400n, expiresAt: now }),
      payeeEntry(otherOwner, { cap: 100n, spent: 250n, expiresAt: now - 1 }),
    ]);
    await expect(success(getPayeeRules(route, [payee, alice, otherOwner, payee], { server }))).resolves.toEqual([
      { payee, cap: 500n, spent: 400n, remaining: 100n, expiresAt: now, expired: false },
      { payee: otherOwner, cap: 100n, spent: 250n, remaining: 0n, expiresAt: now - 1, expired: true },
    ]);
  });

  it("never turns a failed payee read into an empty list", async () => {
    const server = chain([]);
    server.getLedgerEntries.mockRejectedValue(new Error("offline"));
    await expect(getPayeeRules(route, [payee], { server })).resolves.toMatchObject({ kind: "failed", reason: "rpc-unavailable" });
    const noClock = chain([]);
    noClock.getLatestLedger.mockRejectedValue(new Error("offline"));
    await expect(getPayeeRules(route, [payee], { server: noClock })).resolves.toMatchObject({ kind: "failed", reason: "rpc-unavailable" });
  });

  it("decodes the three Route events newest first and ignores other contracts", async () => {
    const event = (tag: string, subject: xdr.ScVal, data: xdr.ScVal[], at: number, contract = route) => ({
      type: "contract", inSuccessfulContractCall: true, contractId: new Contract(contract), txHash: `tx-${at}`, ledger: ledger - 10 + at,
      ledgerClosedAt: `2026-12-22T00:00:0${at}Z`, topic: [xdr.ScVal.scvSymbol(tag), subject], value: xdr.ScVal.scvVec(data),
    }) as unknown as rpc.Api.EventResponse;
    const server = {
      getHealth: vi.fn(async () => ({ status: "healthy", latestLedger: ledger, oldestLedger: ledger - 100, ledgerRetentionWindow: 100 }) as rpc.Api.GetHealthResponse),
      getEvents: vi.fn(async () => ({
        latestLedger: ledger, oldestLedger: ledger - 100, cursor: "end", events: [
          event("PayeeLimitSet", address(payee), [i128(500n), u64(1_900_000_000n)], 1),
          event("RoutePaid", address(payee), [i128(400n), i128(400n)], 2),
          event("RoutePaid", address(payee), [i128(1n), i128(1n)], 3, aliceRoute),
          event("AutoRepaySwept", u64(9n), [i128(1_000n), i128(500n)], 4),
        ],
      }) as unknown as rpc.Api.GetEventsResponse),
    };
    await expect(success(getRouteActivity(route, { server }))).resolves.toEqual([
      { kind: "swept", loanId: 9n, inflow: 1_000n, swept: 500n, txHash: "tx-4", ledger: ledger - 6, at: "2026-12-22T00:00:04Z" },
      { kind: "paid", payee, amount: 400n, totalSpent: 400n, txHash: "tx-2", ledger: ledger - 8, at: "2026-12-22T00:00:02Z" },
      { kind: "limit-set", payee, cap: 500n, expiresAt: 1_900_000_000, txHash: "tx-1", ledger: ledger - 9, at: "2026-12-22T00:00:01Z" },
    ]);
    server.getEvents.mockRejectedValue(new Error("offline"));
    await expect(getRouteActivity(route, { server })).resolves.toMatchObject({ kind: "failed", reason: "rpc-unavailable" });
  });
});

describe("Route refusals", () => {
  it.each([
    [800, "NotOwner"], [801, "PayeeNotAllowed"], [802, "PayeeExpired"], [803, "CapExceeded"],
    [804, "InvalidAmount"], [805, "InvalidConfig"], [806, "NothingToSweep"],
  ])("names contract error %i %s", async (code, name) => {
    expect(decodeRefusal(code)).toMatchObject({ kind: "known", code, name, contract: "oriel-route" });
    const server = chain([instance(), routeBalance(10n)], { pay: refusedWith(code) });
    await expect(checkRoutePayment(owner, { to: aliceRoute, amount: "1" }, { server }))
      .resolves.toMatchObject({ kind: "refused", code, name, ledger });
  });

  it("allows a payment the simulation accepts without asking the wallet for anything", async () => {
    const server = chain([instance(), routeBalance(10_000_000n), trustline(payee)], { pay: { retval: i128(10_000_000n) } });
    await expect(checkRoutePayment(owner, { to: payee, amount: "1" }, { server })).resolves.toEqual({ kind: "allowed", ledger });
    expect(server.getAccount).not.toHaveBeenCalled();
  });

  it("does not present a token failure or an outage as a Route refusal", async () => {
    const server = chain([instance(), routeBalance(10n)], { pay: refusedWith(13) });
    await expect(checkRoutePayment(owner, { to: payee, amount: "1" }, { server }))
      .resolves.toMatchObject({ kind: "failed", message: expect.stringContaining("trustline") });
    const offline = chain([instance()], { pay: "down" });
    await expect(checkRoutePayment(owner, { to: payee, amount: "1" }, { server: offline })).resolves.toMatchObject({ kind: "failed" });
    await expect(checkRoutePayment(owner, { to: payee, amount: "1" }, { server: chain([]) }))
      .resolves.toEqual({ kind: "failed", message: "Create your Route first." });
  });

  it("returns the contract's refusal from a builder", async () => {
    const server = chain([instance(), routeBalance(10_000_000n), trustline(payee)], { pay: refusedWith(803) });
    await expect(buildRoutePayment(session, { to: payee, amount: "1" }, { server }))
      .resolves.toMatchObject({ kind: "refused", stage: "simulate", refusal: { code: 803 } });
  });
});

describe("Route builders", () => {
  const aliceSession = { ...session, owner: alice };
  const createServer = (retval: string) => ({
    ...chain([]),
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async () => ({
      id: "create", latestLedger: ledger, events: [], _parsed: true, minResourceFee: "2300",
      transactionData: new SorobanDataBuilder().setResources(1234, 0, 376).setResourceFee(2300n),
      result: { retval: address(retval), auth: [xdr.SorobanAuthorizationEntry.fromXDR(createAuth, "base64")] },
    })),
  });

  it("creates the wallet's own Route with the authorization testnet returned", async () => {
    const built = ready(await buildCreateRoute(aliceSession, { server: createServer(aliceRoute) }));
    expect(built).toMatchObject({ account: aliceRoute, result: null });
    const [operation] = built.tx.operations;
    if (operation.type !== "invokeHostFunction" || operation.func.type !== "hostFunctionTypeCreateContractV2") {
      throw new Error("Expected a create operation");
    }
    expect(operation.func.value.equals(routeCreateArgs(alice))).toBe(true);
  });

  it("rejects a create simulation that names another address or authorizes another call", async () => {
    await expect(buildCreateRoute(aliceSession, { server: createServer(route) }))
      .resolves.toMatchObject({ kind: "failed", reason: "simulation-failed" });
    await expect(buildCreateRoute(session, { server: createServer(route) }))
      .resolves.toMatchObject({ kind: "failed", reason: "additional-auth" });
  });

  it("refuses a second Route by name before simulating", async () => {
    const server = chain([instance()]);
    await expect(message(buildCreateRoute(session, { server }))).resolves.toBe("You already have a Route. Use it instead of creating another one.");
    expect(server.simulated).toEqual([]);
  });

  it("names a missing Route", async () => {
    for (const built of [
      buildSetPayee(session, { payee, cap: "1", expiresAt: now + 60 }, { server: chain([]) }),
      buildRemovePayee(session, { payee }, { server: chain([]) }),
      buildSetAutoRepay(session, { loanId: 9n, sweepBps: 0 }, { server: chain([]) }),
      buildSendToRoute(session, { amount: "1" }, { server: chain([]) }),
      buildRoutePayment(session, { to: payee, amount: "1" }, { server: chain([]) }),
      buildSweep(session, { server: chain([]) }),
    ]) {
      await expect(message(built)).resolves.toBe("Create your Route first.");
    }
  });

  it("preflights a payee limit", async () => {
    const spent = payeeEntry(payee, { cap: 500_000_000n, spent: 400_000_000n, expiresAt: now + 60 });
    const set = (entries: Entry[], cap: string, expiresAt: number) =>
      buildSetPayee(session, { payee, cap, expiresAt }, { server: chain([instance(), ...entries]) });
    await expect(message(set([], "1", now + 60))).resolves.toContain("trustline");
    await expect(message(set([trustline(payee, 0n, 0)], "1", now + 60))).resolves.toContain("trustline");
    await expect(message(set([trustline(payee), spent], "39", now + 60))).resolves.toContain("already paid 40 test USDC");
    await expect(message(set([trustline(payee)], "1", now))).resolves.toBe("Choose an end date in the future.");
    await expect(message(set([trustline(payee)], "0", now + 60))).resolves.toContain("positive test USDC limit");
    const built = ready(await set([trustline(payee), spent], "40", now + 60));
    expect(call(built.tx)).toEqual([route, "set_payee_limit", [payee, 400_000_000n, BigInt(now + 60)]]);
  });

  it("removes only a listed payee", async () => {
    await expect(message(buildRemovePayee(session, { payee }, { server: chain([instance()]) }))).resolves.toBe("This payee is not on your list.");
    const server = chain([instance(), payeeEntry(payee, { cap: 1n, spent: 0n, expiresAt: now })]);
    const built = ready(await buildRemovePayee(session, { payee }, { server }));
    expect(call(built.tx)).toEqual([route, "set_payee_limit", [payee, 0n, 0n]]);
  });

  it("links only an open loan of this wallet's Oriel account", async () => {
    const link = (sweepBps: number, answer?: Answer) => buildSetAutoRepay(session, { loanId: 9n, sweepBps },
      { server: chain([instance()], answer ? { get_loan: answer } : {}) });
    for (const sweepBps of [-1, 10_001, 0.5]) await expect(message(link(sweepBps))).resolves.toBe("Choose a share between 0% and 100%.");
    await expect(message(link(5000, refusedWith(310)))).resolves.toBe("That loan does not exist.");
    await expect(message(link(5000, loan(aliceRoute, "None")))).resolves.toBe("That loan does not belong to this wallet's Oriel account.");
    await expect(message(link(5000, loan(account, "Repaid")))).resolves.toBe("That loan is already closed.");
    await expect(link(5000, "down")).resolves.toMatchObject({ kind: "failed", reason: "rpc-unavailable" });
    expect(call(ready(await link(10_000, loan(account, "None"))).tx)).toEqual([route, "set_auto_repay", [9n, 10_000]]);
    expect(call(ready(await link(0)).tx)).toEqual([route, "set_auto_repay", [9n, 0]]);
  });

  it("sends test USDC to the Route only up to the wallet balance", async () => {
    const send = (entries: Entry[]) => buildSendToRoute(session, { amount: "2" }, { server: chain([instance(), ...entries]) });
    await expect(message(send([]))).resolves.toBe("Your wallet has no test USDC trustline.");
    await expect(message(send([trustline(owner, 19_999_999n)]))).resolves.toContain("holds 1.9999999 test USDC");
    const built = ready(await send([trustline(owner, 20_000_000n)]));
    expect(call(built.tx)).toEqual([usdc, "transfer", [owner, route, 20_000_000n]]);
    expect(built.account).toBe(route);
  });

  it("preflights a payment", async () => {
    const pay = (entries: Entry[]) => buildRoutePayment(session, { to: payee, amount: "2" },
      { server: chain([instance(), ...entries], { pay: { retval: i128(20_000_000n) } }) });
    await expect(message(pay([routeBalance(20_000_000n)]))).resolves.toContain("trustline");
    await expect(message(pay([routeBalance(10_000_000n), trustline(payee)]))).resolves.toContain("Your Route holds 1 test USDC");
    const built = ready(await pay([routeBalance(20_000_000n), trustline(payee)]));
    expect(built.result).toBe(20_000_000n);
    expect(call(built.tx)).toEqual([route, "pay", [payee, 20_000_000n]]);
  });

  it("sweeps without owner authorization and pads for accruing debt", async () => {
    const built = ready(await buildSweep(session, { server: chain([instance()], { sweep_repay: { retval: i128(5n) } }) }));
    expect(call(built.tx)).toEqual([route, "sweep_repay", []]);
    expect(built).toMatchObject({ result: 5n, estimate: { minResourceFee: 102_300n, writeBytes: 1_813 } });
  });
});

describe("submitting Route transactions", () => {
  const stranger = routeAddressFor(otherOwner);
  const transfer = (to: string, from = owner) => new Contract(usdc).call("transfer", address(from), address(to), i128(1n));
  const create = (change: (args: xdr.CreateContractArgsV2) => Partial<{ executable: xdr.ContractExecutable; constructorArgs: xdr.ScVal[] }>) => {
    const args = routeCreateArgs(owner);
    const { executable = args.executable, constructorArgs = args.constructorArgs } = change(args);
    return Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeCreateContractV2(
      new xdr.CreateContractArgsV2({ contractIdPreimage: args.contractIdPreimage, executable, constructorArgs }),
    ) });
  };
  const init = (fields: { owner: string; market: string }) =>
    struct({ market: address(fields.market), owner: address(fields.owner), stablecoin: address(usdc) });

  async function submit(operation: xdr.Operation) {
    const tx = new TransactionBuilder(new Account(owner, "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(operation).setTimeout(60).build();
    tx.sign(key);
    const server = {
      sendTransaction: vi.fn(async () => ({ status: "ERROR", hash: "", latestLedger: ledger, latestLedgerCloseTime: now }) as unknown as rpc.Api.SendTransactionResponse),
      getTransaction: vi.fn<rpc.Server["getTransaction"]>(),
    };
    const result = await submitOwnerCall(tx.toXDR(), { server });
    const reason = result.kind === "failed" ? result.reason : result.kind;
    expect(server.sendTransaction).toHaveBeenCalledTimes(reason === "invalid-input" ? 0 : 1);
    return reason;
  }

  it.each<[string, xdr.Operation]>([
    ["creating the own Route", create(() => ({}))],
    ["setting a payee limit", new Contract(route).call("set_payee_limit", address(payee), i128(1n), u64(1n))],
    ["paying", new Contract(route).call("pay", address(owner), i128(1n))],
    ["linking a loan", new Contract(route).call("set_auto_repay", u64(1n), nativeToScVal(1, { type: "u32" }))],
    ["sweeping", new Contract(route).call("sweep_repay")],
    ["sending USDC to the own Route", transfer(route)],
  ])("sends a transaction %s", async (_, operation) => {
    await expect(submit(operation)).resolves.toBe("rejected");
  });

  it.each<[string, xdr.Operation]>([
    ["another person's Route", new Contract(stranger).call("pay", address(payee), i128(1n))],
    ["another person's sweep", new Contract(stranger).call("sweep_repay")],
    ["a Route method outside the list", new Contract(route).call("bump", xdr.ScVal.scvVoid())],
    ["another wasm hash", create(() => ({ executable: xdr.ContractExecutable.contractExecutableWasm(new xdr.Hash(new Uint8Array(32).fill(1))) }))],
    ["another constructor market", create(() => ({ constructorArgs: [init({ owner, market: usdc })] }))],
    ["another constructor owner", create(() => ({ constructorArgs: [init({ owner: otherOwner, market })] }))],
    ["another salt", Operation.createCustomContract({
      address: new Address(owner), salt: new Uint8Array(32),
      wasmHash: Uint8Array.from({ length: 32 }, (_, index) => Number.parseInt(routeWasmHash.slice(index * 2, index * 2 + 2), 16)),
      constructorArgs: [init({ owner, market })],
    })],
    ["USDC to another address", transfer(payee)],
    ["USDC to another person's Route", transfer(stranger)],
    ["USDC to the Oriel account", transfer(account)],
    ["USDC from another source", transfer(route, otherOwner)],
    ["another token to the Route", new Contract(manifest.assets.lookalike.contractId).call("transfer", address(owner), address(route), i128(1n))],
  ])("refuses to send %s", async (_, operation) => {
    await expect(submit(operation)).resolves.toBe("invalid-input");
  });

  it("uses a valid address for the Route", () => {
    expect(StrKey.isValidContract(route)).toBe(true);
  });
});
