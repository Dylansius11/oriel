import { deriveOrielAddress, loadManifest, parseAmount7 } from "@oriel/sdk";
import { accountKey, sacBalanceKey } from "@oriel/sdk/demo";
import { Account, Address, Keypair, nativeToScVal, rpc, scValToNative, SorobanDataBuilder, Transaction, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "../../../app/api/onboard/route";

vi.mock("server-only", () => ({}));

const manifest = loadManifest();
const { issuer, liquidator } = manifest.roles;
const assets = manifest.assets;
const owner = Keypair.random().publicKey();
const other = Keypair.random().publicKey();
const reserve = 10_000_000_000_000n;
const accountGrant = 60_000_000_000n;
const walletGrant = 50_000_000_000n;
const sharesGrant = 1_200_000_000_000n;
let now = 0;
let ledger: number;
let treasury: bigint;

type OwnerState = {
  funded: boolean; deployed: boolean; authorized: boolean; trustlines: boolean; walletAuthorized: boolean; marked: boolean;
  shares: bigint; usdc: bigint; accountShares: bigint; accountUsdc: bigint | null; sharesLedger: number; markerLedger: number;
  lien: boolean;
};

const people = new Map<string, OwnerState>();
const sequences = new Map<string, number>();
const pending = new Map<string, Transaction>();
const sent: Transaction[] = [];

function setup(address: string, patch: Partial<OwnerState> = {}) {
  const state: OwnerState = {
    funded: true, deployed: true, authorized: true, trustlines: true, walletAuthorized: false, marked: false,
    shares: 0n, usdc: 0n, accountShares: 0n, accountUsdc: null, sharesLedger: ledger, markerLedger: 0, lien: false, ...patch,
  };
  people.set(address, state);
  return state;
}

const post = (address = owner, ip = "192.0.2.1") => POST(new Request("http://localhost/api/onboard", {
  method: "POST", body: JSON.stringify({ owner: address }), headers: { "x-forwarded-for": ip },
}));
const status = (address = owner) => GET(new Request(`http://localhost/api/onboard?owner=${address}`));

function call(transaction: Transaction) {
  const op = transaction.operations[0];
  if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") return null;
  return {
    address: Address.fromScAddress(op.func.value.contractAddress).toString(),
    method: op.func.value.functionName.toString(), args: op.func.value.args.map(scValToNative),
  };
}

function byAccount(account: string) {
  const existing = [...people].find(([address]) => deriveOrielAddress(address, manifest) === account)?.[1];
  if (!existing) throw new Error("Unknown mock Oriel account");
  return existing;
}

function ledgerEntries(keys: xdr.LedgerKey[]): rpc.Api.GetLedgerEntriesResponse {
  const snapshot = new Map<string, rpc.Api.LedgerEntryResult>();
  const add = (key: xdr.LedgerKey, val: object, lastModifiedLedgerSeq = ledger) => {
    snapshot.set(key.toXDR("base64"), { key, val: val as xdr.LedgerEntryData, lastModifiedLedgerSeq });
  };
  const classicAccount = (address: string) => add(accountKey(address), {
    type: "account", value: { balance: 10_000_000n, seqNum: BigInt(sequences.get(address) ?? 0) },
  });
  const line = (asset: typeof assets.fundShare, address: string, value: bigint, authorized: boolean) => {
    add(sacBalanceKey(asset, address), { type: "trustline", value: { balance: value, flags: authorized ? 1 : 0 } });
  };
  const contractBalance = (asset: typeof assets.fundShare, address: string, amount: bigint, at = ledger) => {
    add(sacBalanceKey(asset, address), { type: "contractData", value: { val: nativeToScVal({ amount, authorized: true }) } }, at);
  };
  classicAccount(liquidator);
  line(assets.usdc, liquidator, treasury, true);
  for (const [address, state] of people) {
    const account = deriveOrielAddress(address, manifest);
    if (state.funded) classicAccount(address);
    if (state.trustlines) {
      line(assets.fundShare, address, state.shares, state.walletAuthorized);
      line(assets.usdc, address, state.usdc, true);
    }
    if (state.authorized) contractBalance(assets.fundShare, account, state.accountShares, state.sharesLedger);
    if (state.accountUsdc !== null) contractBalance(assets.usdc, account, state.accountUsdc);
    if (state.marked) add(xdr.LedgerKey.data(new xdr.LedgerKeyData({
      accountId: Keypair.fromPublicKey(liquidator).xdrAccountId(), dataName: `oriel1:${address}`,
    })), { type: "data" }, state.markerLedger);
  }
  return { entries: keys.flatMap((key) => {
    const entry = snapshot.get(key.toXDR("base64"));
    return entry ? [entry] : [];
  }), latestLedger: ledger };
}

function land(transaction: Transaction) {
  ledger += 1;
  sequences.set(transaction.source, Number(transaction.sequence));
  const soroban = call(transaction);
  if (soroban?.method === "get_or_deploy") people.get(soroban.args[0])!.deployed = true;
  if (soroban?.method === "set_authorized") {
    const state = byAccount(soroban.args[0]);
    state.authorized = true;
    state.sharesLedger = ledger;
  }
  if (soroban?.method === "transfer") {
    const [from, account, amount] = soroban.args;
    expect(from).toBe(liquidator);
    const state = byAccount(account);
    state.accountUsdc = (state.accountUsdc ?? 0n) + amount;
    treasury -= amount;
  }
  for (const op of transaction.operations) {
    if (op.type === "payment") {
      const state = people.get(op.destination)!;
      const amount = parseAmount7(op.amount);
      if (op.asset.getCode() === "ORSH") state.shares += amount;
      if (op.asset.getCode() === "USDC") {
        state.usdc += amount;
        treasury -= amount;
      }
    }
    if (op.type === "setTrustLineFlags") people.get(op.trustor)!.walletAuthorized = true;
    if (op.type === "manageData") {
      const state = people.get(op.name.slice("oriel1:".length))!;
      state.marked = true;
      state.markerLedger = ledger;
    }
  }
}

beforeEach(() => {
  people.clear();
  sequences.clear();
  pending.clear();
  sent.length = 0;
  ledger = manifest.deploymentLedger + 100;
  treasury = reserve * 5n;
  now += 7_200_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubEnv("ORIEL_NETWORK", "testnet");
  vi.stubEnv("ORIEL_DEMO_MODE", "1");
  vi.stubEnv("ORIEL_DEMO_OPERATOR_TOKEN", "");
  vi.stubEnv("ORIEL_KEEPER_SECRET", "");
  vi.stubEnv("ORIEL_ISSUER_SECRET", "mock-issuer");
  vi.stubEnv("ORIEL_LIQUIDATOR_SECRET", "mock-treasury");
  vi.stubEnv("ORIEL_RPC_URL", manifest.rpcUrl);
  vi.stubEnv("VERCEL", "0");
  vi.spyOn(Keypair, "fromSecret").mockImplementation((secret) => {
    if (secret === "mock-issuer") return Keypair.fromPublicKey(issuer);
    if (secret === "mock-treasury") return Keypair.fromPublicKey(liquidator);
    throw new Error("Sensitive malformed key fixture");
  });
  vi.spyOn(Transaction.prototype, "sign").mockImplementation(() => undefined);
  vi.spyOn(rpc.Server.prototype, "getLedgerEntries").mockImplementation(async (...keys) => ledgerEntries(keys));
  vi.spyOn(rpc.Server.prototype, "getAccount").mockImplementation(async (address) => new Account(address, String(sequences.get(address) ?? 0)));
  vi.spyOn(rpc.Server.prototype, "simulateTransaction").mockImplementation(async (tx) => {
    if (!(tx instanceof Transaction)) throw new Error("Unexpected transaction");
    const invocation = call(tx);
    const state = invocation?.method === "is_oriel_account" ? byAccount(invocation.args[0])
      : invocation?.method === "liens" ? byAccount(invocation.address) : undefined;
    const retval = invocation?.method === "is_oriel_account" ? state?.deployed : invocation?.method === "liens" && state?.lien
      ? { loan_id: 1n, pledged: sharesGrant } : null;
    return {
      id: "mock", _parsed: true, latestLedger: ledger, events: [], transactionData: new SorobanDataBuilder(), minResourceFee: "0",
      result: { auth: [], retval: nativeToScVal(retval) },
    };
  });
  vi.spyOn(rpc.Server.prototype, "sendTransaction").mockImplementation(async (tx) => {
    if (!(tx instanceof Transaction)) throw new Error("Unexpected envelope");
    expect(tx.sequence).toBe(String((sequences.get(tx.source) ?? 0) + 1));
    expect([...pending.values()].some((queued) => queued.source === tx.source)).toBe(false);
    const hash = `hash-${sent.length}`;
    pending.set(hash, tx);
    sent.push(tx);
    return { status: "PENDING", hash, latestLedger: ledger, latestLedgerCloseTime: 0 };
  });
  vi.spyOn(rpc.Server.prototype, "getTransaction").mockImplementation(async (hash) => {
    await Promise.resolve();
    const transaction = pending.get(hash);
    if (!transaction) throw new Error("Not pending");
    pending.delete(hash);
    land(transaction);
    return { status: rpc.Api.GetTransactionStatus.SUCCESS, ledger } as rpc.Api.GetSuccessfulTransactionResponse;
  });
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
    const address = url.searchParams.get("addr");
    expect(address).toBe(owner);
    people.get(owner)!.funded = true;
    return Response.json({});
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("funds a missing wallet, deploys and authorizes, then stops for signed trustlines", async () => {
  const state = setup(owner, { funded: false, deployed: false, authorized: false, trustlines: false });
  await expect((await status()).json()).resolves.toMatchObject({ enabled: true, next: "fund" });
  await expect((await post()).json()).resolves.toMatchObject({ kind: "success", next: "sign-trustlines", steps: [
    { id: "fund-wallet" }, { id: "deploy-account", ledger: expect.any(Number) }, { id: "authorize-account", ledger: expect.any(Number) },
  ] });
  expect(state).toMatchObject({ funded: true, deployed: true, authorized: true, shares: 0n });
  expect(sent.map(call).map((value) => value?.method)).toEqual(["get_or_deploy", "set_authorized"]);
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([{ deployed: false, authorized: false }, { authorized: false }, {}])("resumes before grant from %o", async (patch) => {
  const state = setup(owner, { ...patch, trustlines: false });
  await expect((await post()).json()).resolves.toMatchObject({ kind: "success", next: "sign-trustlines" });
  expect(state).toMatchObject({ funded: true, deployed: true, authorized: true, shares: 0n });
  expect(sent.map(call).map((value) => value?.method)).toEqual(patch.deployed === false ? ["get_or_deploy", "set_authorized"] : patch.authorized === false ? ["set_authorized"] : []);
  expect(fetch).not.toHaveBeenCalled();
  await expect((await status()).json()).resolves.toMatchObject({ enabled: true, next: "sign-trustlines", grant: { shares: "120000", walletUsdc: "5000", accountUsdc: "6000" } });
});

it("gives the exact grant once, including two concurrent POSTs from the same wallet", async () => {
  const state = setup(owner);
  await expect((await status()).json()).resolves.toMatchObject({ next: "fund" });
  const responses = await Promise.all([post(), post()]);
  for (const response of responses) await expect(response.json()).resolves.toMatchObject({ kind: "success", next: "move-in" });
  expect(state).toMatchObject({ marked: true, shares: sharesGrant, usdc: walletGrant, accountUsdc: accountGrant, walletAuthorized: true });
  expect(sent).toHaveLength(2);
  expect(treasury).toBe(reserve * 5n - accountGrant - walletGrant);
  state.shares = 0n;
  state.accountShares = sharesGrant;
  state.sharesLedger = ledger + 1;
  await expect((await status()).json()).resolves.toMatchObject({ next: "done" });
  state.accountShares = 0n;
  state.usdc = 0n;
  state.accountUsdc = 0n;
  await expect((await post()).json()).resolves.toMatchObject({ kind: "success", next: "done" });
  expect(sent).toHaveLength(2);
});

it.each([{ shares: sharesGrant }, { accountShares: sharesGrant }, { lien: true }])("records a legacy grant detected through %o without paying it again", async (patch) => {
  const state = setup(owner, patch);
  await expect((await post()).json()).resolves.toMatchObject({ kind: "success", next: patch.shares ? "move-in" : "done" });
  expect(state.marked).toBe(true);
  expect(sent).toHaveLength(1);
  expect(sent[0].operations.map((op) => op.type)).toEqual(["manageData"]);
  expect(treasury).toBe(reserve * 5n);
});

it("resumes a partial grant without repeating the account USDC transfer", async () => {
  const state = setup(owner, { accountUsdc: 0n });
  await expect((await post()).json()).resolves.toMatchObject({ kind: "success", next: "move-in" });
  expect(state).toMatchObject({ shares: sharesGrant, usdc: walletGrant, accountUsdc: 0n });
  expect(sent).toHaveLength(1);
  expect(treasury).toBe(reserve * 5n - walletGrant);
});

it("serializes different owners across the issuer and treasury accounts", async () => {
  const first = setup(owner, { deployed: false, authorized: false });
  const second = setup(other, { deployed: false, authorized: false });
  const responses = await Promise.all([post(owner), post(other)]);
  for (const response of responses) await expect(response.json()).resolves.toMatchObject({ kind: "success", next: "move-in" });
  for (const state of [first, second]) expect(state).toMatchObject({ shares: sharesGrant, usdc: walletGrant, accountUsdc: accountGrant });
  for (const actor of [issuer, liquidator]) expect(sent.filter((tx) => tx.source === actor).map((tx) => tx.sequence)).toEqual(["1", "2", "3", "4"]);
});

it("refuses any new USDC if the full grant would breach the treasury floor", async () => {
  setup(owner);
  treasury = reserve + accountGrant + walletGrant - 1n;
  await expect((await post()).json()).resolves.toMatchObject({ kind: "failed" });
  expect(sent).toHaveLength(0);
  treasury += 1n;
  await expect((await post()).json()).resolves.toMatchObject({ kind: "success", next: "move-in" });
  expect(treasury).toBe(reserve);
});

it("reports the per-client and global hourly limits and the wait time", async () => {
  setup(owner, { trustlines: false });
  for (let i = 0; i < 10; i++) expect((await post()).status).toBe(200);
  now += 10_500;
  const limited = await post();
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBe("3590");
  await expect(limited.json()).resolves.toEqual({ kind: "rate-limited", retryAfterSeconds: 3590 });
  for (let i = 2; i <= 51; i++) expect((await post(owner, `192.0.2.${i}`)).status).toBe(200);
  expect((await post(owner, "192.0.2.52")).status).toBe(429);
  now += 3_589_500;
  expect((await post()).status).toBe(200);
  expect(sent).toHaveLength(0);
});

it.each([["ORIEL_NETWORK", "mainnet"], ["ORIEL_DEMO_MODE", "0"], ["ORIEL_ISSUER_SECRET", ""], ["ORIEL_LIQUIDATOR_SECRET", ""]])(
  "disables GET and POST with %s unset or invalid", async (name, value) => {
    vi.stubEnv(name, value);
    await expect((await status()).json()).resolves.toMatchObject({ enabled: false });
    const response = await post();
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ kind: "disabled" });
    expect(sent).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("does not expose raw RPC errors", async () => {
  vi.mocked(rpc.Server.prototype.getLedgerEntries).mockRejectedValue(new Error("private RPC value and XDR"));
  const get = await status();
  const result = await post();
  expect(get.status).toBe(502);
  expect(result.status).toBe(502);
  expect(await get.text()).not.toContain("private RPC");
  expect(await result.text()).not.toContain("private RPC");
});
