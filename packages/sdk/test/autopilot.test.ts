import { Account, Address, Contract, nativeToScVal, Networks, type rpc, scValToNative, SorobanDataBuilder, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { Client as AccountClient } from "oriel-account";
import { expect, it, vi } from "vitest";
import tier2 from "../../../deployments/testnet-tier2-receipts.json" with { type: "json" };
import { deriveOrielAddress } from "../src/address.js";
import {
  buildArmProtect, buildDisarmProtect, buildSetEarnLimit, buildStrategyDeposit, buildStrategyWithdraw,
  getAutopilotActivity, getEarnPositions, getStrategies, projectProtection, type AutopilotBuildOptions,
} from "../src/autopilot.js";
import { loadManifest } from "../src/manifest.js";
import type { OwnerCall, OwnerCallBuildResult } from "../src/owner-call.js";

const manifest = loadManifest();
const safe = manifest.contracts["safe-strategy"].contractId;
const zenex = tier2.contracts["zenex-strategy"];
const market = manifest.contracts["oriel-market"].contractId;
const owner = manifest.roles.alice;
const helper = manifest.roles.keeper;
const session = { owner, networkPassphrase: Networks.TESTNET, walletId: "test" };
const account = deriveOrielAddress(owner, manifest);
const otherAccount = deriveOrielAddress(manifest.roles.lp, manifest);
const ledger = manifest.deploymentLedger + 30_500;
const USD = 10_000_000n;
const protection = { shares: 600_000n * USD, debt: 501_312n * USD, nav: 9_550_000n,
  buffer: 20_000n * USD, perCall: 20_000n * USD, dailyCap: 20_000n * USD, warningBps: 8700, liquidationBps: 9000 };

it("projects the reference drop and inverts the contract's floored collateral value", () => {
  const first = projectProtection(protection);
  expect(first).toEqual({
    rescueNav: 9_603_678n, liquidationNavWithout: 9_283_555n, liquidationNavWith: 8_913_185n,
    ltvWithoutBps: 8748, ltvWithBps: 8399,
    steps: [{ nav: 9_603_678n, paid: 20_000n * USD, ltvBeforeBps: 8700, ltvAfterBps: 8352 }],
  });
  expect(projectProtection({ ...protection, nav: 9_000_000n })).toMatchObject({ ltvWithoutBps: 9283, ltvWithBps: 8913 });
  expect(projectProtection({ ...protection, nav: 9_603_679n }).steps).toEqual([]);
  expect(projectProtection({ ...protection, warningBps: 8500 }).rescueNav).toBe(first.rescueNav);
  expect(projectProtection({ ...protection, warningBps: 9000 }).rescueNav).toBeNull();
});

it.each([
  { buffer: 20_000n, perCall: 5_000n, dailyCap: 12_000n, paid: [5_000n, 5_000n, 2_000n] },
  { buffer: 7_000n, perCall: 5_000n, dailyCap: 12_000n, paid: [5_000n, 2_000n] },
  { buffer: 20_000n, perCall: 5_000n, dailyCap: 1_000n, paid: [1_000n] },
])("limits rescue payments to the per-call amount, buffer and daily budget (%o)", ({ buffer, perCall, dailyCap, paid }) => {
  const result = projectProtection({ ...protection, nav: 9_000_000n, buffer: buffer * USD, perCall: perCall * USD, dailyCap: dailyCap * USD });
  const totalPaid = paid.reduce((total, next) => total + next, 0n);
  expect(result.steps.map((step) => step.paid)).toEqual(paid.map((amount) => amount * USD));
  expect(result.liquidationNavWith).toBe(projectProtection({ ...protection, debt: protection.debt - totalPaid * USD, buffer: 0n }).liquidationNavWithout);
});

it("pays no more than debt and treats zero debt as never foreclosable", () => {
  expect(projectProtection({ ...protection, shares: 50_000n * USD, debt: 10_000n * USD, nav: 1_000_000n })).toMatchObject({
    liquidationNavWith: 0n, ltvWithBps: 0, steps: [{ paid: 10_000n * USD, ltvAfterBps: 0 }],
  });
  expect(projectProtection({ ...protection, debt: 0n })).toEqual({
    rescueNav: null, liquidationNavWithout: 0n, liquidationNavWith: 0n, ltvWithoutBps: 0, ltvWithBps: 0, steps: [],
  });
});

const symbol = (value: string) => xdr.ScVal.scvSymbol(value);
const address = (value: string) => new Address(value).toScVal();
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const u32 = (value: number) => nativeToScVal(value, { type: "u32" });
const u64 = (value: bigint) => nativeToScVal(value, { type: "u64" });

function invocation(tx: Transaction | unknown) {
  if (!(tx instanceof Transaction)) throw new Error("Expected a normal Stellar transaction.");
  const [op] = tx.operations;
  if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected a contract invocation.");
  return op.func.value;
}

function ready(result: OwnerCallBuildResult) {
  if (result.kind !== "ready") throw new Error(`Expected a prepared transaction, received ${result.kind}.`);
  return result;
}

function ledgerEntry(key: xdr.LedgerKey, val: xdr.ScVal) {
  if (key.type !== "contractData") throw new Error("Expected contract data key.");
  return { key, val: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ...key.value, val, ext: xdr.ExtensionPoint.v0() })) };
}

type MockState = {
  deployed?: boolean;
  locked?: boolean;
  buffer?: bigint;
  queued?: bigint;
  balance?: bigint;
  totalCap?: bigint;
  totalAllocated?: bigint;
  allowed?: boolean;
  record?: { cap: bigint; allocated: bigint } | null;
  value?: bigint;
  liquid?: bigint;
};

function mockServer(state: MockState = {}) {
  return {
    getAccount: vi.fn<rpc.Server["getAccount"]>(async (g) => new Account(g, "10")),
    getLedgerEntries: vi.fn<rpc.Server["getLedgerEntries"]>(async (instanceKey, balanceKey) => {
      const storage = Object.entries({
        LienCount: u32(state.locked ? 1 : 0), QueuedTotal: i128(state.queued ?? 15n),
        TotalStrategyCap: i128(state.totalCap ?? 150n), TotalStrategyAlloc: i128(state.totalAllocated ?? 40n),
        ...(state.buffer !== undefined ? { RescuePolicy: nativeToScVal({ enabled: true, buffer: state.buffer }) } : {}),
      }).map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([symbol(key)]), val }));
      const instance = xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({
        executable: xdr.ContractExecutable.contractExecutableStellarAsset(), storage,
      }));
      const bal = nativeToScVal({ amount: state.balance ?? 200n, authorized: true });
      return { latestLedger: ledger, entries: state.deployed !== false ? [ledgerEntry(instanceKey, instance), ledgerEntry(balanceKey, bal)] : [] };
    }),
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async (tx) => {
      const call = invocation(tx);
      const method = call.functionName.toString();
      let retval: xdr.ScVal;
      switch (method) {
        case "is_oriel_account": retval = xdr.ScVal.scvBool(state.deployed !== false); break;
        case "strategy_record":
          retval = scValToNative(call.args[0]) === safe
            ? nativeToScVal(state.record === undefined ? { cap: 100n, allocated: 30n } : state.record) : xdr.ScVal.scvVoid();
          break;
        case "value": retval = i128(state.value ?? 55n); break;
        case "balance": retval = i128(state.liquid ?? 500n); break;
        case "strategy_allowed": retval = xdr.ScVal.scvBool(state.allowed ?? true); break;
        case "rank_best_earn":
          expect(Address.fromScAddress(call.contractAddress).toString()).toBe(zenex);
          expect(scValToNative(call.args[0])).toEqual([safe, zenex]);
          retval = xdr.ScVal.scvVec(([[zenex, 850, "Hedge"], [safe, 500, "Safe"]] as const).map(
            ([strategy, annualBps, riskLabel]) => xdr.ScVal.scvMap([
              new xdr.ScMapEntry({ key: symbol("annual_bps"), val: u32(annualBps) }),
              new xdr.ScMapEntry({ key: symbol("risk_label"), val: symbol(riskLabel) }),
              new xdr.ScMapEntry({ key: symbol("simulated"), val: xdr.ScVal.scvBool(true) }),
              new xdr.ScMapEntry({ key: symbol("strategy"), val: address(strategy) }),
            ]),
          ));
          break;
        case "owner_call": retval = xdr.ScVal.scvVoid(); break;
        default: throw new Error(`Unexpected invocation: ${method}`);
      }
      const auth = method === "owner_call" ? [new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call), subInvocations: [],
        }),
      })] : [];
      return {
        id: "test", latestLedger: ledger, _parsed: true, events: [], minResourceFee: "2300", result: { auth, retval },
        transactionData: new SorobanDataBuilder().setResources(1234, 456, 789).setResourceFee(2300n),
      };
    }),
  };
}

it("preserves the on-chain ranking and simulated labels", async () => {
  await expect(getStrategies({ server: mockServer() })).resolves.toMatchObject({ kind: "success", value: [
    { id: "zenex-strategy", address: zenex, name: "Zenex", annualBps: 850, riskLabel: "Hedge", simulated: true },
    { id: "safe-strategy", address: safe, name: "Safe", annualBps: 500, riskLabel: "Safe", simulated: true },
  ] });
});

it.each([[200n, 60n, 15n, 125n], [200n, undefined, 15n, 185n], [50n, 40n, 15n, 0n]])(
  "reserves USDC for the buffer and queue and omits the strategy with no record", async (balance, buffer, queued, idleUsdc) => {
    const server = mockServer({ balance, buffer, queued });
    await expect(getEarnPositions(account, { server })).resolves.toMatchObject({ kind: "success", value: {
      idleUsdc, positions: [{ strategy: safe, cap: 100n, allocated: 30n, value: 55n }],
    } });
  },
);

it("reports a normal empty Earn view when the account has not been deployed", async () => {
  const server = mockServer({ deployed: false });
  await expect(getEarnPositions(account, { server })).resolves.toMatchObject({ kind: "success", value: { idleUsdc: 0n, positions: [] } });
  expect(server.simulateTransaction).toHaveBeenCalledTimes(1);
  expect(server.getLedgerEntries).not.toHaveBeenCalled();
});

const at = "2026-12-20T12:58:01Z";
function event(id: number, atLedger: number, contract: string, topics: xdr.ScVal[], data: xdr.ScVal[]): rpc.Api.EventResponse {
  return { id: String(id), type: "contract", ledger: atLedger, contractId: new Contract(contract),
    topic: topics.map((topic) => xdr.ScVal.fromXDR(topic.toXDR())), value: xdr.ScVal.fromXDR(xdr.ScVal.scvVec(data).toXDR()),
    ledgerClosedAt: at, transactionIndex: 0, operationIndex: 0, txHash: id.toString(16).padStart(64, "0") };
}

function eventServer(pages: rpc.Api.EventResponse[][]) {
  const bounds = { latestLedger: ledger, oldestLedger: manifest.deploymentLedger - 50, latestLedgerCloseTime: "0", oldestLedgerCloseTime: "0" };
  let page = 0;
  return {
    getHealth: vi.fn<rpc.Server["getHealth"]>(async () => ({ ...bounds, status: "healthy", ledgerRetentionWindow: 120_960 })),
    getEvents: vi.fn<rpc.Server["getEvents"]>(async () => ({ ...bounds, events: pages[page] ?? [], cursor: `cursor-${++page}` })),
  };
}

it("decodes exact published topics and XDR vectors, skips unknown or unrelated events and paginates", async () => {
  const first = ledger - 10;
  const policyData = [xdr.ScVal.scvBool(true), u32(8700), i128(20n), i128(8n), i128(20n)];
  const filler = Array.from({ length: 99 }, (_, idx) => event(100 + idx, first, account, [symbol("SomethingElse")], []));
  const arm = event(1, first + 1, account, [symbol("RescuePolicySet"), address(helper)], policyData);
  const wrongAccount = event(2, first + 2, market, [symbol("RescueRepaid"), u64(1n), address(otherAccount)], [i128(8n), i128(12n)]);
  const allocation = event(3, first + 3, account, [symbol("StrategyAllocation"), address(safe)], [i128(10n), i128(15n)]);
  const rescue = event(4, first + 4, market, [symbol("RescueRepaid"), u64(9_007_199_254_740_993n), address(account)], [i128(8n), i128(12n)]);
  const disarm = event(5, first + 5, account, [symbol("RescuePolicySet"), address(helper)], [xdr.ScVal.scvBool(false), u32(0), i128(0n), i128(0n), i128(0n)]);
  const server = eventServer([[...filler, arm], [wrongAccount, allocation, rescue, disarm]]);
  const meta = (item: rpc.Api.EventResponse) => ({ txHash: item.txHash, ledger: item.ledger, at });
  await expect(getAutopilotActivity(account, { limit: 4, server })).resolves.toMatchObject({ kind: "success", value: {
    oldestLedgerSearched: ledger + 1 - 10_000,
    events: [
      { ...meta(disarm), kind: "disarmed", buffer: 0n },
      { ...meta(rescue), kind: "rescue", loanId: "9007199254740993", paid: 8n, bufferRemaining: 12n },
      { ...meta(allocation), kind: "allocation", strategy: safe, allocated: 10n, totalAllocated: 15n },
      { ...meta(arm), kind: "armed", buffer: 20n },
    ],
  } });
  const [range, cursor] = server.getEvents.mock.calls.map(([arg]) => arg);
  expect(range).toMatchObject({ startLedger: ledger + 1 - 10_000, endLedger: ledger + 1, filters: [
    { type: "contract", contractIds: [market], topics: [[symbol("RescueRepaid").toXDR("base64"), "*", address(account).toXDR("base64")]] },
    { type: "contract", contractIds: [account] },
  ] });
  expect(cursor).toMatchObject({ cursor: "cursor-1" });
  expect(cursor).not.toHaveProperty("startLedger");
  expect(cursor).not.toHaveProperty("endLedger");
});

it("returns empty history after searching bounded ledger windows", async () => {
  const server = eventServer([]);
  await expect(getAutopilotActivity(otherAccount, { server })).resolves.toMatchObject({ kind: "success", value: {
    events: [], oldestLedgerSearched: manifest.deploymentLedger,
  } });
  const ranges = server.getEvents.mock.calls.map(([arg]) => [arg.startLedger, arg.endLedger]);
  expect(ranges).toEqual([[ledger - 9999, ledger + 1], [ledger - 19999, ledger - 9999], [ledger - 29999, ledger - 19999],
    [manifest.deploymentLedger, ledger - 29999]]);
});

it("uses the current retention floor when the oldest ledger expires during the search", async () => {
  const server = eventServer([]);
  const health = await server.getHealth();
  server.getHealth.mockResolvedValueOnce({ ...health, oldestLedger: ledger - 120 })
    .mockResolvedValueOnce({ ...health, oldestLedger: ledger - 119 });
  server.getEvents.mockRejectedValueOnce(new Error("startLedger is outside the retained range"));
  await expect(getAutopilotActivity(account, { server })).resolves.toMatchObject({ kind: "success", value: {
    events: [], oldestLedgerSearched: ledger - 119,
  } });
  expect(server.getEvents.mock.calls.map(([arg]) => arg.startLedger)).toEqual([ledger - 120, ledger - 119]);
});

const arm = { buffer: 100n, perCall: 50n, dailyCap: 75n, warningBps: 8700 };
const spec = new AccountClient({ contractId: account, rpcUrl: manifest.rpcUrl, networkPassphrase: Networks.TESTNET }).spec;
const calls: [string, OwnerCall, (options: AutopilotBuildOptions) => Promise<OwnerCallBuildResult>][] = [
  ["arm", { tag: "SetAutopilotPolicy", values: [{ helper, enabled: true, buffer: 100n, per_call: 50n, daily_cap: 75n, warning_bps: 8700, day_index: 0n, day_spent: 0n }] },
    (options) => buildArmProtect(session, arm, options)],
  ["disarm", { tag: "SetAutopilotPolicy", values: [{ helper, enabled: false, buffer: 0n, per_call: 0n, daily_cap: 0n, warning_bps: 0, day_index: 0n, day_spent: 0n }] },
    (options) => buildDisarmProtect(session, options)],
  ["cap", { tag: "SetStrategyCap", values: [safe, 70n, 100n] },
    (options) => buildSetEarnLimit(session, { strategy: "safe-strategy", cap: 70n, totalCap: 100n }, options)],
  ["deposit", { tag: "StrategyDeposit", values: [safe, 20n] },
    (options) => buildStrategyDeposit(session, { strategy: safe, amount: 20n }, options)],
  ["withdraw", { tag: "StrategyWithdraw", values: [safe, 20n] },
    (options) => buildStrategyWithdraw(session, { strategy: safe, amount: 20n }, options)],
  ["withdraw all", { tag: "StrategyWithdraw", values: [safe, 55n] },
    (options) => buildStrategyWithdraw(session, { strategy: safe, all: true }, options)],
];

it.each(calls)("encodes %s exactly as the generated ABI", async (_name, call, build) => {
  const server = mockServer();
  const result = ready(await build({ server }));
  const invoke = invocation(TransactionBuilder.fromXDR(result.unsignedXdr, Networks.TESTNET));
  expect(Address.fromScAddress(invoke.contractAddress).toString()).toBe(account);
  expect(invoke.functionName.toString()).toBe("owner_call");
  expect(invoke.args.map((arg) => arg.toXDR("base64"))).toEqual(spec.funcArgsToScVals("owner_call", { call }).map((arg) => arg.toXDR("base64")));
  expect(result.estimate).toMatchObject(call.tag === "StrategyWithdraw"
    ? { writeBytes: 1813, minResourceFee: 102_300n, totalFee: 102_400n }
    : { writeBytes: 789, minResourceFee: 2300n, totalFee: 2400n });
});

const failCases: [string, MockState, (options: AutopilotBuildOptions) => Promise<OwnerCallBuildResult>, RegExp][] = [
  ["insufficient buffer balance", { balance: 99n }, (o) => buildArmProtect(session, arm, o), /current USDC balance/],
  ["reserved queue", { balance: 110n }, (o) => buildArmProtect(session, arm, o), /queued payments/],
  ["daily cap", {}, (o) => buildArmProtect(session, { ...arm, dailyCap: 1n }, o), /daily cap/],
  ["warning", {}, (o) => buildArmProtect(session, { ...arm, warningBps: 9000 }, o), /warning/],
  ["keeper owner", {}, (o) => buildArmProtect({ ...session, owner: helper }, arm, o), /different from/],
  ["active loan arm", { locked: true }, (o) => buildArmProtect(session, arm, o), /active loan/],
  ["active loan disarm", { locked: true }, (o) => buildDisarmProtect(session, o), /active loan/],
  ["active loan cap", { locked: true }, (o) => buildSetEarnLimit(session, { strategy: safe, cap: 100n, totalCap: 100n }, o), /active loan/],
  ["per-strategy cap", {}, (o) => buildSetEarnLimit(session, { strategy: safe, cap: 29n, totalCap: 100n }, o), /strategy cap/],
  ["aggregate cap", {}, (o) => buildSetEarnLimit(session, { strategy: safe, cap: 70n, totalCap: 39n }, o), /total Earn cap/],
  ["delisted cap", { allowed: false }, (o) => buildSetEarnLimit(session, { strategy: safe, cap: 70n, totalCap: 100n }, o), /allowlist/],
  ["protected funds", { buffer: 170n }, (o) => buildStrategyDeposit(session, { strategy: safe, amount: 16n }, o), /idle USDC/],
  ["unapproved deposit", { record: null }, (o) => buildStrategyDeposit(session, { strategy: safe, amount: 20n }, o), /positive Earn cap/],
  ["cap exceeded", {}, (o) => buildStrategyDeposit(session, { strategy: safe, amount: 71n }, o), /strategy cap/],
  ["total cap exceeded", { totalCap: 50n }, (o) => buildStrategyDeposit(session, { strategy: safe, amount: 20n }, o), /total Earn cap/],
  ["unknown withdrawal record", { record: null }, (o) => buildStrategyWithdraw(session, { strategy: safe, all: true }, o), /no Earn record/],
  ["withdrawal value", {}, (o) => buildStrategyWithdraw(session, { strategy: safe, amount: 56n }, o), /position value/],
  ["strategy liquidity", { liquid: 1n }, (o) => buildStrategyWithdraw(session, { strategy: safe, all: true }, o), /liquid USDC/],
  ["undeployed", { deployed: false }, (o) => buildDisarmProtect(session, o), /Deploy/],
];

it.each(failCases)("rejects %s before write simulation", async (_name, state, build, message) => {
  const server = mockServer(state);
  await expect(build({ server })).resolves.toMatchObject({ kind: "failed", stage: "build", reason: "invalid-input", message: expect.stringMatching(message) });
  expect(server.getAccount).not.toHaveBeenCalled();
  expect(server.simulateTransaction.mock.calls.map(([tx]) => invocation(tx).functionName.toString())).not.toContain("owner_call");
});

it("re-quotes the remainder after a full exit even when the strategy is delisted and a loan is open", async () => {
  const state = { locked: true, allowed: false, value: 55n };
  const options = { server: mockServer(state) };
  await expect(buildStrategyWithdraw(session, { strategy: safe, all: true }, options)).resolves.toMatchObject({
    kind: "ready", withdrawal: { strategy: safe, requested: 55n, fullExit: true, quotedValue: 55n, quoteLedger: ledger },
  });
  state.value = 3n;
  await expect(getEarnPositions(account, options)).resolves.toMatchObject({ kind: "success", value: { positions: [{ strategy: safe, allocated: 30n, value: 3n }] } });
  const second = await buildStrategyWithdraw(session, { strategy: safe, all: true }, options);
  expect(second).toMatchObject({ kind: "ready", withdrawal: { requested: 3n } });
  expect(invocation(TransactionBuilder.fromXDR(ready(second).unsignedXdr, Networks.TESTNET)).args.map(scValToNative))
    .toEqual([["StrategyWithdraw", safe, 3n]]);
  state.value = 0n;
  await expect(buildStrategyWithdraw(session, { strategy: safe, all: true }, options)).resolves.toMatchObject({ kind: "failed", message: expect.stringContaining("no USDC value") });
});
