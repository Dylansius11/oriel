// Whole passes against an in-memory RPC: what gets submitted, not only what gets decided.
import assert from "node:assert/strict";
import test from "node:test";
import {
  Account,
  Address,
  Keypair,
  SorobanDataBuilder,
  StrKey,
  type Transaction,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { loadRuntimeConfig, loadStrategies } from "./config.js";
import { type Context, runCycle } from "./cycle.js";
import { parseArgs } from "./decisions.js";

const USDC = 10_000_000n;
const cfg = loadRuntimeConfig({});
const u32 = (value: number) => xdr.ScVal.scvU32(value);
const contractId = (byte: number) => StrKey.encodeContract(Buffer.alloc(32, byte));

interface World {
  keeper: Keypair;
  /** Loan ids are the array positions, starting at 1. */
  loans: { account: string; state: string }[];
  armed: Set<string>;
  broken?: string;
  closeTime: number;
}

function fakeServer(world: World) {
  const sent: Transaction[] = [];
  const enforced: xdr.SorobanAuthorizationEntry[] = [];
  const success = (value: unknown, auth: xdr.SorobanAuthorizationEntry[] = []) => ({
    _parsed: true,
    latestLedger: 1000,
    events: [],
    transactionData: new SorobanDataBuilder(),
    minResourceFee: "100",
    result: { auth, retval: value instanceof xdr.ScVal ? value : nativeToScVal(value) },
  });
  const failure = (error: string) => ({ _parsed: true, latestLedger: 1000, events: [], error });

  const respond = (contract: string, method: string, args: unknown[]) => {
    switch (method) {
      case "get_loan": {
        const loan = world.loans[Number(args[0]) - 1];
        if (!loan) return failure("HostError: Error(Contract, #309)");
        return success({ account: new Address(loan.account), asset: new Address(contractId(9)), close_reason: ["None"] });
      }
      case "health": {
        const loan = world.loans[Number(args[0]) - 1];
        return success({
          state: [loan.state],
          debt: 501_312n * USDC,
          effective: 600_000n * USDC,
          ltv_bps: u32(8749),
          nav: ["Some", { price: 9_550_000n }],
          pause_reason: null,
        });
      }
      case "asset_config":
        return success({ max_ltv_bps: u32(8500), warning_bps: u32(8700), liquidation_bps: u32(9000) });
      case "autopilot_status":
        if (contract === world.broken) return failure("HostError: Error(Value, InvalidInput)");
        if (!world.armed.has(contract)) return success(null);
        return success({
          helper: new Address(world.keeper.publicKey()),
          enabled: true,
          warning_bps: u32(8700),
          buffer: 20_000n * USDC,
          per_call: 20_000n * USDC,
          daily_cap: 40_000n * USDC,
          day_spent: 0n,
          day_index: 0n,
        });
      case "strategy_record":
        return success(null);
      case "balance":
        return success(30_000n * USDC);
      case "rank_best_earn":
        return success([]);
      default:
        return failure(`unexpected ${method}`);
    }
  };

  const server = {
    getLatestLedger: async () => ({ sequence: 1000, closeTime: String(world.closeTime) }),
    getAccount: async (key: string) => new Account(key, "1"),
    getLedgerEntries: async () => ({
      entries: [{ val: { type: "contractData", value: { val: { type: "scvContractInstance", value: {} } } } }],
    }),
    simulateTransaction: async (tx: Transaction, _resources?: unknown, mode?: string) => {
      const [op] = tx.operations;
      assert.ok(op.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract");
      const call = op.func.invokeContract;
      const contract = Address.fromScAddress(call.contractAddress).toString();
      const method = call.functionName.toString();
      if (method !== "repay") return respond(contract, method, call.args.map((arg) => scValToNative(arg)));
      if (mode === "enforce") {
        enforced.push(...(op.auth ?? []));
        return success(null);
      }
      const account = scValToNative(call.args[1]) as string;
      return success(null, [
        new xdr.SorobanAuthorizationEntry({
          credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
            new xdr.SorobanAddressCredentials({
              address: new Address(account).toScAddress(),
              nonce: 1n,
              signatureExpirationLedger: 0,
              signature: xdr.ScVal.scvVoid(),
            })
          ),
          rootInvocation: new xdr.SorobanAuthorizedInvocation({
            function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(call),
            subInvocations: [],
          }),
        }),
      ]);
    },
    // The response is lost: the keeper cannot know whether the network accepted the transaction.
    sendTransaction: async (tx: Transaction) => {
      sent.push(tx);
      throw new Error("request timed out");
    },
    getTransaction: async () => ({
      status: rpc.Api.GetTransactionStatus.NOT_FOUND,
      latestLedgerCloseTime: world.closeTime,
    }),
  };
  return { server: server as unknown as rpc.Server, sent, enforced };
}

function context(world: World, server: rpc.Server, argv: string[]) {
  const lines: Record<string, unknown>[] = [];
  const args = parseArgs(argv);
  const ctx: Context = {
    server,
    cfg,
    args,
    keypair: args.execute ? world.keeper : undefined,
    helper: world.keeper.publicKey(),
    pending: new Map(),
    log: (line) => lines.push(line),
  };
  return { ctx, lines, find: (match: Record<string, unknown>) => lines.filter((line) => Object.entries(match).every(([k, v]) => line[k] === v)) };
}

const account = contractId(1);
const now = () => Math.floor(Date.now() / 1000);

test("strategy ids come from the deployment files", () => {
  assert.deepEqual(
    loadStrategies(cfg.manifest).map((s) => s.name),
    ["safe", "zenex"]
  );
});

test("without a list no foreclosable loan is foreclosed", async () => {
  const world: World = {
    keeper: Keypair.random(),
    loans: [{ account, state: "Foreclosable" }],
    armed: new Set(),
    closeTime: now(),
  };
  const { server, sent } = fakeServer(world);
  const { ctx, find } = context(world, server, ["--once", "--execute"]);
  await runCycle(ctx);
  assert.equal(sent.length, 0);
  assert.equal(find({ action: "foreclose", skipReason: "NotListed" }).length, 1);
});

test("a dry run signs and submits nothing", async () => {
  const world: World = { keeper: Keypair.random(), loans: [{ account, state: "AtRisk" }], armed: new Set([account]), closeTime: now() };
  const { server, sent, enforced } = fakeServer(world);
  const { ctx, find } = context(world, server, ["--once"]);
  await runCycle(ctx);
  assert.equal(sent.length + enforced.length, 0);
  assert.equal(find({ action: "protect_rescue", status: "DRY_RUN", amount: 20_000n * USDC }).length, 1);
});

test("a lost response is looked up by hash and never submitted twice", async () => {
  const world: World = { keeper: Keypair.random(), loans: [{ account, state: "AtRisk" }], armed: new Set([account]), closeTime: now() };
  const { server, sent, enforced } = fakeServer(world);
  const { ctx, find } = context(world, server, ["--execute"]);

  await runCycle(ctx);
  assert.equal(sent.length, 1);
  assert.equal(find({ status: "UNKNOWN" }).length, 1);

  // D2: the account answers `Helper` and exactly the keeper is delegated.
  const credentials = enforced[0].credentials;
  assert.ok(credentials.type === "sorobanCredentialsAddressWithDelegates");
  const { addressCredentials, delegates } = credentials.addressWithDelegates;
  assert.deepEqual(scValToNative(addressCredentials.signature), ["Helper"]);
  assert.equal(delegates.length, 1);
  assert.equal(Address.fromScAddress(delegates[0].address).toString(), world.keeper.publicKey());

  await runCycle(ctx);
  assert.equal(sent.length, 1);
  assert.equal(find({ action: "settle", status: "AWAITING" }).length, 1);

  // A ledger closed after the transaction's maxTime: it can no longer land, so retrying is safe.
  world.closeTime += 3600;
  await runCycle(ctx);
  assert.equal(find({ action: "settle", status: "EXPIRED" }).length, 1);
  assert.equal(sent.length, 2);
});

test("an error in one account does not stop the next", async () => {
  const broken = contractId(2);
  const world: World = {
    keeper: Keypair.random(),
    loans: [
      { account: broken, state: "AtRisk" },
      { account, state: "AtRisk" },
    ],
    armed: new Set([account, broken]),
    broken,
    closeTime: now(),
  };
  const { server } = fakeServer(world);
  const { ctx, find } = context(world, server, ["--once"]);
  await runCycle(ctx);
  assert.equal(find({ account: broken, action: "error" }).length, 1);
  assert.equal(find({ account, action: "protect_rescue" }).length, 1);
});
