import { Address, Contract, hash, Keypair, nativeToScVal, Networks, type rpc, scValToNative, SorobanDataBuilder, Transaction, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readTouchstonePools, type TouchstonePool } from "@oriel/sdk/safeguards";
import deployment from "../../../../../deployments/testnet-tier2-receipts.json";
import ownerDeployment from "../../../../../deployments/testnet-owner-call.json";
import { createTouchstoneRoutes } from "./touchstone";

vi.mock("server-only", () => ({}));

const signer = Keypair.random();
const guard = deployment.contracts["touchstone-guard"];
const feed = ownerDeployment.contracts["nav-feed"].contractId;
const asset = ownerDeployment.assets.fundShare.contractId;
const nav = 10_000_000n;
const floor = 1_000_000_000_000n;
const ledger = 6_379_243;
const closeTime = 1_797_919_837n;
const pools: TouchstonePool[] = [{ id: "DEEP", label: "deep" }, { id: "THIN", label: "thin" }];
const quote = { poolId: "DEEP", spotPrice: "1.005", depthUsdc: "5000000" };

beforeEach(() => vi.stubEnv("VERCEL", "0"));
afterEach(() => vi.unstubAllEnvs());

function post(body: unknown = quote, address = "192.0.2.1") {
  return new Request("http://localhost/api/touchstone", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": address }, body: JSON.stringify(body),
  });
}

function success(retval: xdr.ScVal): rpc.Api.SimulateTransactionSuccessResponse {
  return { id: "touchstone-test", _parsed: true, latestLedger: ledger, events: [], minResourceFee: "0", transactionData: new SorobanDataBuilder(), result: { auth: [], retval } };
}

function quoteMessage(pool: string, spotPrice: bigint, depthUsdc: bigint, time: bigint) {
  return xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("ORIEL_TOUCHSTONE_V0"), xdr.ScVal.scvBytes(hash(new TextEncoder().encode(Networks.TESTNET))),
    new Address(guard).toScVal(), xdr.ScVal.scvSymbol(pool), new Address(asset).toScVal(),
    nativeToScVal(spotPrice, { type: "i128" }), nativeToScVal(depthUsdc, { type: "i128" }), nativeToScVal(time, { type: "u64" }),
  ]).toXDR();
}

function transport() {
  const key = new Contract(guard).getFootprint();
  if (key.type !== "contractData") throw new Error("Expected a contract instance footprint.");
  return {
    getLatestLedger: vi.fn<rpc.Server["getLatestLedger"]>(async () => ({ closeTime: closeTime.toString() }) as rpc.Api.GetLatestLedgerResponse),
    getLedgerEntries: vi.fn<rpc.Server["getLedgerEntries"]>(async () => ({ latestLedger: ledger, entries: [{
      key, val: xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({
        ext: xdr.ExtensionPoint.v0(), contract: key.value.contract, key: key.value.key, durability: key.value.durability,
        val: xdr.ScVal.scvContractInstance(new xdr.ScContractInstance({
          executable: xdr.ContractExecutable.contractExecutableStellarAsset(), storage: [new xdr.ScMapEntry({
            key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Init")]), val: nativeToScVal({ nav_feed: feed, quote_signer: signer.rawPublicKey() }),
          })],
        })),
      })),
    }] })),
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async (transaction) => {
      if (!(transaction instanceof Transaction)) throw new Error("Expected a regular Testnet transaction.");
      const [op] = transaction.operations;
      if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected an invocation.");
      const { args, contractAddress, functionName } = op.func.value;
      const method = functionName.toString();
      expect(Address.fromScAddress(contractAddress).toString()).toBe(method === "get_nav" ? feed : guard);
      const values = args.map(scValToNative);
      if (method === "pool_profile") return success(nativeToScVal({ asset, min_depth_usdc: floor, max_band_bps: 500 }, {
        type: { asset: ["symbol", "address"], min_depth_usdc: ["symbol", "i128"], max_band_bps: ["symbol", "u32"] },
      }));
      if (method === "get_nav") {
        expect(values).toEqual([asset]);
        return success(nativeToScVal({ price: nav }));
      }
      if (method === "build_quote_message") {
        const [pool, quoteAsset, spot, depth, time] = values;
        expect(quoteAsset).toBe(asset);
        expect(time).toBe(closeTime - 1n);
        return success(xdr.ScVal.scvBytes(quoteMessage(pool, spot, depth, time)));
      }
      expect(method).toBe("check_signed_quote");
      const [pool, spot, depth, time, pk, sig] = values;
      expect(time).toBe(closeTime - 1n);
      expect(signer.rawPublicKey().every((byte, index) => byte === pk[index])).toBe(true);
      expect(signer.verify(quoteMessage(pool, spot, depth, time), sig)).toBe(true);
      const deviation = Number((spot > nav ? spot - nav : nav - spot) * 10_000n / nav);
      if (depth < floor || deviation > 500) return {
        id: "touchstone-test", latestLedger: ledger, _parsed: true, events: [],
        error: `HostError: Error(Contract, #${depth < floor ? 600 : 601})`,
      };
      return success(nativeToScVal({ nav_price: nav, spot_price: spot, deviation_bps: deviation }, {
        type: { nav_price: ["symbol", "i128"], spot_price: ["symbol", "i128"], deviation_bps: ["symbol", "u32"] },
      }));
    }),
    sendTransaction: vi.fn(),
  };
}

function setup(overrides: Parameters<typeof createTouchstoneRoutes>[0] = {}) {
  const server = transport();
  const handlers = createTouchstoneRoutes({ server, pools: () => pools, network: () => "testnet", signerSecret: () => signer.secret(), ...overrides });
  return { server, ...handlers };
}

it("returns live NAV and both registered pool limits", async () => {
  const { GET } = setup();
  const response = await GET(new Request("http://localhost/api/touchstone"));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ enabled: true, navPrice: "1", pools: [
    { id: "DEEP", label: "deep", minDepthUsdc: "100000", maxBandBps: 500 },
    { id: "THIN", label: "thin", minDepthUsdc: "100000", maxBandBps: 500 },
  ] });
});

it.each([
  ["accepted", quote, { kind: "accepted", navPrice: "1", spotPrice: "1.005", deviationBps: 50 }],
  ["thin", { ...quote, poolId: "THIN", spotPrice: "2", depthUsdc: "0" }, { kind: "refused", code: 600, name: "DepthTooThin" }],
  ["outside NAV band", { ...quote, spotPrice: "1.051" }, { kind: "refused", code: 601, name: "OutsideNavBand" }],
])("signs and simulates the %s quote without submitting", async (_label, input, expected) => {
  const { POST, server } = setup();
  const response = await POST(post(input));
  await expect(response.json()).resolves.toEqual({ ...expected, ledger });
  expect(server.simulateTransaction).toHaveBeenCalledTimes(3);
  expect(server.sendTransaction).not.toHaveBeenCalled();
});

it("disables missing pools, missing signing configuration, and non-Testnet without RPC", async () => {
  for (const [overrides, expected] of [
    [{ pools: () => null }, /pool ids/],
    [{ signerSecret: () => undefined }, /signer/],
    [{ network: () => "mainnet" }, /Testnet only/],
  ] as const) {
    const { GET, POST, server } = setup(overrides);
    const get = await GET(new Request("http://localhost/api/touchstone"));
    expect(await get.json()).toMatchObject({ enabled: false, reason: expected });
    const result = await POST(post());
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ kind: "disabled", message: expected });
    expect(server.getLedgerEntries).not.toHaveBeenCalled();
    expect(server.simulateTransaction).not.toHaveBeenCalled();
  }
  expect(readTouchstonePools({ pools })).toEqual(pools);
  expect(readTouchstonePools({ pools: [pools[0], pools[0]] })).toBeNull();
});

it("disables a different signer before attempting a signed simulation", async () => {
  const wrongSigner = Keypair.random();
  const { GET, POST, server } = setup({ signerSecret: () => wrongSigner.secret() });
  const get = await GET(new Request("http://localhost/api/touchstone"));
  expect(await get.json()).toMatchObject({ enabled: false, reason: /does not match/ });
  const result = await POST(post());
  expect(result.status).toBe(503);
  expect(await result.json()).toEqual({ kind: "disabled", message: "The server quote signer does not match the Testnet guard." });
  expect(server.simulateTransaction).not.toHaveBeenCalled();
});

it("enforces the client address and global limits, then resets at the window boundary", async () => {
  let time = 10_000;
  const { POST, server } = setup({ now: () => time });
  const invalid = { ...quote, spotPrice: "" };
  for (let client = 1; client <= 5; client++) {
    for (let n = 0; n < 12; n++) expect((await POST(post(invalid, `192.0.2.${client}`))).status).toBe(400);
    const limited = await POST(post(quote, `192.0.2.${client}`));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
  }
  const global = await POST(post(quote, "192.0.2.9"));
  expect(global.status).toBe(429);
  await expect(global.json()).resolves.toEqual({ kind: "rate-limited", retryAfterSeconds: 60 });
  expect(server.simulateTransaction).not.toHaveBeenCalled();
  time += 60_000;
  expect((await POST(post())).status).toBe(200);
});
