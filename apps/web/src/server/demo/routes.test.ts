import { Account, Address, Keypair, nativeToScVal, rpc as stellarRpc, scValToNative, SorobanDataBuilder, type Transaction } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import deployment from "../../../../../deployments/testnet-owner-call.json";
import { POST as foreclose } from "../../../app/api/demo/foreclose/route";
import { POST as fund } from "../../../app/api/demo/fund/route";
import { POST as nav } from "../../../app/api/demo/nav/route";
import { GET as status } from "../../../app/api/demo/status/route";
import { submitDemoTransaction } from "./transactions";

vi.mock("server-only", () => ({}));
vi.mock(import("./transactions"), async (importOriginal) => ({
  ...await importOriginal(),
  submitDemoTransaction: vi.fn(),
}));

const submit = vi.mocked(submitDemoTransaction);
const roles = deployment.roles;
const ledger = 6_317_000;
const token = "test-operator-token";
const receipt = {
  proceeds: 10_125_250_884_708n,
  debt: 10_025_000_875_948n,
  fee_collected: 100_250_008_760n,
  bad_debt: 0n,
  shares_sold: 11_598_225_526_585n,
  shares_unsold: 401_774_473_415n,
};

function post(body: unknown, operator = token) {
  return new Request("http://localhost/api/demo", {
    method: "POST", body: JSON.stringify(body), headers: { "x-oriel-operator": operator },
  });
}

function simulated(retval = nativeToScVal(null)): stellarRpc.Api.SimulateTransactionSuccessResponse {
  return { id: "mock", _parsed: true, latestLedger: ledger - 1, events: [], transactionData: new SorobanDataBuilder(), minResourceFee: "0", result: { auth: [], retval } };
}

function invocation(transaction: Transaction) {
  const op = transaction.operations[0];
  if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected contract invocation");
  return {
    contractId: Address.fromScAddress(op.func.value.contractAddress).toString(),
    name: op.func.value.functionName.toString(), args: op.func.value.args.map((arg) => scValToNative(arg)),
  };
}

beforeEach(() => {
  vi.stubEnv("ORIEL_NETWORK", "testnet");
  vi.stubEnv("ORIEL_DEMO_MODE", "1");
  vi.stubEnv("ORIEL_DEMO_OPERATOR_TOKEN", token);
  vi.stubEnv("ORIEL_RPC_URL", deployment.rpcUrl);
  vi.stubEnv("ORIEL_ISSUER_SECRET", "issuer-fixture");
  vi.stubEnv("ORIEL_KEEPER_SECRET", "keeper-fixture");
  vi.stubEnv("ORIEL_LIQUIDATOR_SECRET", "liquidator-fixture");
  const publicKeys: Record<string, string> = { "issuer-fixture": roles.issuer, "keeper-fixture": roles.keeper, "liquidator-fixture": roles.liquidator };
  vi.spyOn(Keypair, "fromSecret").mockImplementation((secret) => {
    if (!publicKeys[secret]) throw new Error("Invalid test signer");
    return { publicKey: () => publicKeys[secret] } as Keypair;
  });
  vi.spyOn(stellarRpc.Server.prototype, "getAccount").mockImplementation(async (key) => new Account(key, "0"));
  vi.spyOn(stellarRpc.Server.prototype, "simulateTransaction").mockResolvedValue(simulated());
  vi.spyOn(stellarRpc.Server.prototype, "sendTransaction").mockRejectedValue(new Error("Unexpected submission"));
  submit.mockReset().mockResolvedValue({ kind: "landed", hash: "confirmed-hash", ledger });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("demo HTTP routes", () => {
  it.each([["ORIEL_NETWORK", "mainnet"], ["ORIEL_DEMO_MODE", "0"], ["ORIEL_DEMO_OPERATOR_TOKEN", ""]])("disables every route when %s is %s", async (name, value) => {
    vi.stubEnv(name, value);
    expect(await status().json()).toMatchObject({ enabled: false, reason: expect.any(String) });
    for (const handler of [nav, foreclose, fund]) {
      const response = await handler(post(null));
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ kind: "disabled", reason: expect.any(String) });
    }
    expect(Keypair.fromSecret).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("exposes only public addresses on an enabled status", async () => {
    const response = status();
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ enabled: true, network: "testnet", actors: { issuer: roles.issuer, keeper: roles.keeper } });
  });

  it("rejects missing and incorrect same-length tokens before touching the signer", async () => {
    for (const handler of [nav, foreclose, fund]) {
      for (const header of ["", `${token.slice(0, -1)}x`]) {
        const response = await handler(post(null, header));
        expect(response.status).toBe(401);
        await expect(response.json()).resolves.toMatchObject({ kind: "failed" });
      }
    }
    expect(Keypair.fromSecret).not.toHaveBeenCalled();
    expect(stellarRpc.Server.prototype.simulateTransaction).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and invalid per-route arguments without preparing a transaction", async () => {
    const requests = [
      nav(new Request("http://localhost/api/demo", { method: "POST", body: "{", headers: { "x-oriel-operator": token } })),
      nav(post({ nav: "0.900" })),
      nav(post({ nav: "0.0000" })),
      nav(post({ nav: "0.9000", override: "true" })),
      foreclose(post({ loanId: "18446744073709551616" })),
      foreclose(post({ loanId: 1 })),
      fund(post({ owner: deployment.assets.fundShare.contractId })),
    ];
    for (const response of await Promise.all(requests)) {
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ kind: "failed" });
    }
    expect(stellarRpc.Server.prototype.getAccount).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("maps #401 to the exact refusal and only uses override when requested", async () => {
    vi.mocked(stellarRpc.Server.prototype.simulateTransaction).mockResolvedValueOnce({
      id: "mock-error", _parsed: true, latestLedger: ledger - 1, events: [], error: "Error(Contract, #401)",
    });
    const refused = await nav(post({ nav: "0.9000" }));
    expect(refused.status).toBe(422);
    await expect(refused.json()).resolves.toEqual({ kind: "refused", code: 401, name: "StepTooLarge" });
    expect(submit).not.toHaveBeenCalled();
    const succeeded = await nav(post({ nav: "0.9000", override: true }));
    expect(succeeded.status).toBe(200);
    await expect(succeeded.json()).resolves.toEqual({ kind: "success", hash: "confirmed-hash", ledger, nav: "0.9000" });
    const [[first], [second]] = vi.mocked(stellarRpc.Server.prototype.simulateTransaction).mock.calls;
    expect(invocation(first as Transaction)).toEqual({
      contractId: deployment.contracts["nav-feed"].contractId, name: "set_nav",
      args: [roles.issuer, deployment.assets.fundShare.contractId, 9_000_000n, false],
    });
    expect(invocation(second as Transaction).args[3]).toBe(true);
    expect(submit.mock.calls[0][2].publicKey()).toBe(roles.issuer);
  });

  it("returns finalized foreclosure amounts and uses keeper and liquidator roles", async () => {
    vi.mocked(stellarRpc.Server.prototype.simulateTransaction)
      .mockResolvedValueOnce(simulated(nativeToScVal(receipt)))
      .mockResolvedValueOnce(simulated(nativeToScVal(12_000_000_000_000n)));
    submit.mockResolvedValueOnce({ kind: "landed", hash: "foreclosed-hash", ledger, returnValue: nativeToScVal(receipt) });
    const response = await foreclose(post({ loanId: "1" }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      kind: "success", hash: "foreclosed-hash", ledger, sharesSold: "1159822.5526585",
      repaid: "1002500.0875948", fee: "10025.000876", badDebt: "0", sharesReturned: "40177.4473415",
    });
    const [, prepared, source, signer] = submit.mock.calls[0];
    expect(invocation(prepared.raw)).toEqual({
      contractId: deployment.contracts["oriel-market"].contractId, name: "foreclose", args: [1n, roles.liquidator],
    });
    expect(source.publicKey()).toBe(roles.keeper);
    expect(signer?.publicKey()).toBe(roles.liquidator);
  });

  it("grants a short-lived market allowance when it is below the preview budget", async () => {
    vi.mocked(stellarRpc.Server.prototype.simulateTransaction)
      .mockResolvedValueOnce(simulated(nativeToScVal(receipt)))
      .mockResolvedValueOnce(simulated(nativeToScVal(0n)))
      .mockResolvedValueOnce(simulated())
      .mockResolvedValueOnce(simulated(nativeToScVal(receipt)));
    submit.mockResolvedValueOnce({ kind: "landed", hash: "approved-hash", ledger })
      .mockResolvedValueOnce({ kind: "landed", hash: "foreclosed-hash", ledger: ledger + 1, returnValue: nativeToScVal(receipt) });
    await expect((await foreclose(post({ loanId: "1" }))).json()).resolves.toMatchObject({ kind: "success", hash: "foreclosed-hash" });
    const [[, approval, payer], [, foreclosure]] = submit.mock.calls;
    expect(invocation(approval.raw)).toEqual({
      contractId: deployment.assets.usdc.contractId,
      name: "approve", args: [roles.liquidator, deployment.contracts["oriel-market"].contractId, 10_126_263_409_797n, ledger + 99],
    });
    expect(payer.publicKey()).toBe(roles.liquidator);
    expect(invocation(foreclosure.raw).name).toBe("foreclose");
  });

  it("authorizes and mints canonical shares sequentially, without USDC authority", async () => {
    const response = await fund(post({ owner: roles.alice }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ kind: "success", hash: "confirmed-hash", ledger, shares: "1200000", usdc: "0" });
    expect(submit.mock.calls.map(([, { raw }, signer]) => [invocation(raw), signer.publicKey()])).toEqual([
      [{ contractId: deployment.assets.fundShare.contractId, name: "set_authorized", args: [roles.alice, true] }, roles.issuer],
      [{ contractId: deployment.assets.fundShare.contractId, name: "mint", args: [roles.alice, 12_000_000_000_000n] }, roles.issuer],
    ]);
  });

  it("reports partial funding without exposing a transport exception", async () => {
    submit.mockResolvedValueOnce({ kind: "landed", hash: "auth-hash", ledger }).mockRejectedValueOnce(new Error("sensitive mock transport details"));
    const response = await fund(post({ owner: roles.alice }));
    expect(response.status).toBe(502);
    const result = await response.json();
    expect(result).toMatchObject({ kind: "failed", message: expect.stringContaining("authorized") });
    expect(JSON.stringify(result)).not.toContain("sensitive mock transport details");
  });
});
