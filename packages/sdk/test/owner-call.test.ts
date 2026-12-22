import { Account, Address, Keypair, nativeToScVal, Networks, rpc, SorobanDataBuilder, StrKey, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { AccountError, Client as AccountClient } from "oriel-account";
import { afterEach, expect, it, vi } from "vitest";
import captured from "../../../deployments/owner-call-lien-active-simulation.json" with { type: "json" };
import receipts from "../../../deployments/testnet-owner-call-receipts.json" with { type: "json" };
import manifest from "../../../deployments/testnet-owner-call.json" with { type: "json" };
import {
  buildAddCollateral, buildBorrowMore, buildOpenLoan, buildOwnerCall, buildReleaseCollateral, buildRepay, buildRepayAndClose, buildRepayInFull,
  buildSendStable, buildTransferAsset, buildWithdrawFree, type OwnerCall, type OwnerCallBuildOptions, type OwnerCallBuildResult,
  signOwnerCall, submitOwnerCall,
} from "../src/owner-call.js";
import { WalletNetworkError } from "../src/wallet.js";

const { fundShare: { contractId: asset }, usdc: { contractId: stable } } = manifest.assets;
const strategy = receipts.safeStrategyContractId;
const session = { owner: receipts.openLoans.loan2Alice.owner, walletId: "mock", networkPassphrase: Networks.TESTNET };
const account = receipts.aliceOrielAccount;
const ledger = manifest.deploymentLedger + 100;
const mockLedger = { latestLedger: ledger, latestLedgerCloseTime: 1_797_770_000 };
const received = new AccountClient({ contractId: account, rpcUrl: manifest.rpcUrl, networkPassphrase: Networks.TESTNET }).spec;
const amount = "42.1234567";
const raw = 421_234_567n;
const loanId = "9007199254740993";
const id = 9_007_199_254_740_993n;
const to = manifest.roles.lp;
const testTransfer = { asset, to, amount };

afterEach(() => vi.useRealTimers());

function ownerInvocation(transaction: Transaction) {
  const [operation] = transaction.operations;
  if (operation.type !== "invokeHostFunction" || operation.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected an owner call");
  return { call: operation.func.value, auth: operation.auth ?? [] };
}

function builderServer(retval: xdr.ScVal = xdr.ScVal.scvVoid(), sourceAuth = true) {
  return {
    getAccount: vi.fn<rpc.Server["getAccount"]>(async (owner) => new Account(owner, "1234")),
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async (tx) => {
      if (!(tx instanceof Transaction)) throw new Error("Expected an ordinary transaction");
      const entry = new xdr.SorobanAuthorizationEntry({
        credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
        rootInvocation: new xdr.SorobanAuthorizedInvocation({
          function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(ownerInvocation(tx).call),
          subInvocations: [],
        }),
      });
      return {
        id: "owner-simulation", latestLedger: ledger, events: [], _parsed: true,
        transactionData: new SorobanDataBuilder().setResources(1234, 456, 789).setResourceFee(2300n),
        minResourceFee: "2300", result: { retval, auth: sourceAuth ? [entry] : [] },
      };
    }),
  };
}

function prepared(result: OwnerCallBuildResult) {
  if (result.kind !== "ready") throw new Error(`Expected an unsigned envelope, got ${JSON.stringify(result)}`);
  return result;
}

function transaction(xdr: string, network: string = Networks.TESTNET) {
  const tx = TransactionBuilder.fromXDR(xdr, network);
  if (!(tx instanceof Transaction)) throw new Error("Expected ordinary transaction XDR");
  return tx;
}

type BuilderCase = [OwnerCall, (options: OwnerCallBuildOptions) => Promise<OwnerCallBuildResult>];
const userFacing: BuilderCase[] = [
  [{ tag: "OpenLoan", values: [asset, raw, 50_500_000n] }, (options) => buildOpenLoan(session, { asset, pledge: amount, draw: "5.05" }, options)],
  [{ tag: "BorrowMore", values: [id, raw] }, (options) => buildBorrowMore(session, { loanId, amount }, options)],
  [{ tag: "AddCollateral", values: [id, raw] }, (options) => buildAddCollateral(session, { loanId, amount }, options)],
  [{ tag: "ReleaseCollateral", values: [id, raw] }, (options) => buildReleaseCollateral(session, { loanId, amount }, options)],
  [{ tag: "Repay", values: [id, raw] }, (options) => buildRepay(session, { loanId, amount }, options)],
  [{ tag: "RepayAndClose", values: [id, raw] }, (options) => buildRepayAndClose(session, { loanId, maxAmount: amount }, options)],
  [{ tag: "TransferAsset", values: [asset, to, raw] }, (options) => buildTransferAsset(session, testTransfer, options)],
  [{ tag: "WithdrawFree", values: [asset, raw] }, (options) => buildWithdrawFree(session, { asset, amount }, options)],
  [{ tag: "SendStable", values: [to, raw] }, (options) => buildSendStable(session, { to, amount }, options)],
];
// The binding declares Buffer but its spec accepts Uint8Array directly.
type BindingBytes = Extract<OwnerCall, { tag: "SetGuardian" }>["values"][0]["public_key"];
const bytes = (size: number, value: number) => new Uint8Array(size).fill(value) as BindingBytes;
const otherCalls: OwnerCall[] = [
  { tag: "ApproveAsset", values: [stable, to, 0n, ledger] },
  { tag: "SetAutopilotPolicy", values: [{ buffer: raw, daily_cap: raw + 2n, day_index: id, day_spent: 0n, enabled: true, helper: to, per_call: 3n, warning_bps: 7444 }] },
  { tag: "SetStrategyCap", values: [strategy, raw, raw * 2n] },
  { tag: "SetPasskey", values: [{ public_key: bytes(65, 4), rp_id_hash: bytes(32, 5) }] },
  { tag: "ClearPasskey", values: undefined },
  { tag: "SetGuardian", values: [{ delay_secs: id, public_key: bytes(1312, 6), threshold: raw }] },
  { tag: "ClearGuardian", values: undefined },
  { tag: "QueuePayment", values: [to, raw] },
  { tag: "StrategyDeposit", values: [strategy, raw] },
  { tag: "StrategyWithdraw", values: [strategy, raw] },
];
const cases = [...userFacing, ...otherCalls.map((call): BuilderCase => [call, (options) => buildOwnerCall(session, call, options)])];

it.each(cases.map(([call, build]) => [call.tag, call, build] as const))("encodes %s exactly as the generated account ABI", async (_tag, call, build) => {
  const server = builderServer();
  const result = prepared(await build({ server }));
  const signedLater = transaction(result.unsignedXdr);
  const { call: invocation, auth } = ownerInvocation(signedLater);
  expect(server.getAccount).toHaveBeenCalledExactlyOnceWith(session.owner);
  const [simulated, leeway, mode] = server.simulateTransaction.mock.calls[0];
  expect(simulated.signatures).toHaveLength(0);
  expect(leeway).toBeUndefined();
  expect(mode).toBe("record");
  expect(signedLater.signatures).toHaveLength(0);
  expect(signedLater.source).toBe(session.owner);
  expect(signedLater.sequence).toBe("1235");
  expect(Address.fromScAddress(invocation.contractAddress).toString()).toBe(account);
  expect(invocation.functionName.toString()).toBe("owner_call");
  const expectedArgs = received.funcArgsToScVals("owner_call", { call });
  expect(invocation.args.map((arg) => arg.toXDR("base64"))).toEqual(expectedArgs.map((arg) => arg.toXDR("base64")));
  expect(auth.map((entry) => entry.credentials.type)).toEqual(["sorobanCredentialsSourceAccount"]);
});

it("returns the simulated repayment and assembled resources in consumer units", async () => {
  const repayment = { paid: raw, debt_remaining: raw + 1n, closed: false };
  const result = prepared(await buildRepay(session, { loanId, amount }, { server: builderServer(nativeToScVal(repayment)) }));
  expect(result).toMatchObject({ result: repayment, account, simulatedLedger: ledger,
    estimate: { totalFee: 2400n, minResourceFee: 2300n, instructions: 1234, diskReadBytes: 456, writeBytes: 789 },
  });
  expect(transaction(result.unsignedXdr).fee).toBe("2400");
});

it.each([[100n, 101n], [101n, 103n], [42_123_456_789n, 42_544_691_357n]])(
  "uses live debt %s and encodes a rounded-up cap of %s while quoting only the debt",
  async (debt, cap) => {
    const repayment = { paid: debt, debt_remaining: 0n, closed: true };
    const server = builderServer(nativeToScVal(repayment));
    server.simulateTransaction.mockImplementationOnce(async (tx) => {
      if (!(tx instanceof Transaction)) throw new Error("Expected an ordinary transaction");
      const { call } = ownerInvocation(tx);
      expect(call.functionName.toString()).toBe("loan_debt");
      expect(Address.fromScAddress(call.contractAddress).toString()).toBe(manifest.contracts["oriel-market"].contractId);
      expect(call.args[0]).toEqual(xdr.ScVal.scvU64(id));
      return {
        id: "debt", latestLedger: ledger, events: [], _parsed: true,
        transactionData: new SorobanDataBuilder(), minResourceFee: "0",
        result: { auth: [], retval: nativeToScVal(debt) },
      };
    });
    const result = prepared(await buildRepayInFull(session, { loanId }, { server }));
    expect(result.result).toEqual(repayment);
    const { call } = ownerInvocation(transaction(result.unsignedXdr));
    const expected = received.funcArgsToScVals("owner_call", { call: { tag: "RepayAndClose", values: [id, cap] } });
    expect(call.args.map((arg) => arg.toXDR("base64"))).toEqual(expected.map((arg) => arg.toXDR("base64")));
  },
);

it.each([100, 101, 102, 115, 116, 117, 118] as const)("surfaces account refusal #%s without an envelope", async (code) => {
  const server = builderServer();
  const events = code === 100 ? captured.events.map((raw) => xdr.DiagnosticEvent.fromXDR(raw, "base64")) : [];
  server.simulateTransaction.mockResolvedValue({ id: "refused", _parsed: true, latestLedger: ledger, error: `HostError: Error(Contract, #${code})`, events });
  const result = await buildTransferAsset(session, testTransfer, { server });
  expect(result).toMatchObject({ kind: "refused", stage: "simulate", refusal: { code, name: AccountError[code].message } });
  expect(result).not.toHaveProperty("unsignedXdr");
});

it("decodes the checked-in v0.3 LienActive events even without the RPC error text", async () => {
  const server = builderServer();
  server.simulateTransaction.mockResolvedValue({ id: "refused", _parsed: true, latestLedger: captured.latestLedger,
    error: "HostError: Error(Context, InvalidAction)", events: captured.events.map((raw) => xdr.DiagnosticEvent.fromXDR(raw, "base64")),
  });
  await expect(buildTransferAsset(session, testTransfer, { server })).resolves.toMatchObject({ kind: "refused", refusal: { code: 100 } });
});

it("fails before RPC on invalid display precision, overflowing loan IDs or known wrong network", async () => {
  const server = builderServer();
  await expect(buildRepay(session, { loanId, amount: "0.00000001" }, { server })).resolves.toMatchObject({ reason: "invalid-input" });
  await expect(buildBorrowMore(session, { loanId: "18446744073709551616", amount }, { server })).resolves.toMatchObject({ reason: "invalid-input" });
  await expect(buildTransferAsset({ ...session, networkPassphrase: Networks.PUBLIC }, testTransfer, { server })).resolves.toMatchObject({ reason: "wrong-network" });
  expect(server.getAccount).not.toHaveBeenCalled();
  expect(server.simulateTransaction).not.toHaveBeenCalled();
});

it("does not hand the wallet an envelope without source authorization", async () => {
  await expect(buildTransferAsset(session, testTransfer, { server: builderServer(xdr.ScVal.scvVoid(), false) })).resolves.toMatchObject({ reason: "additional-auth" });
});

async function signedTransfer() {
  // A local throwaway, never a Testnet actor; the mock handles both simulation and submission.
  const keypair = Keypair.random();
  const ownerSession = { ...session, owner: keypair.publicKey() };
  const built = prepared(await buildTransferAsset(ownerSession, testTransfer, { server: builderServer() }));
  const signTransaction = vi.fn(async (unsigned: string) => {
    const tx = transaction(unsigned);
    tx.sign(keypair);
    return tx.toXDR();
  });
  const result = await signOwnerCall({ signTransaction }, ownerSession, built);
  expect(signTransaction).toHaveBeenCalledExactlyOnceWith(built.unsignedXdr, ownerSession);
  if (result.kind !== "signed") throw new Error(result.message);
  return { ...result, built, ownerSession, keypair, hash: new xdr.Hash(transaction(result.signedXdr).hash()).toString() };
}

it("surfaces wallet rejection and a live network mismatch without accepting a signature", async () => {
  const built = prepared(await buildTransferAsset(session, testTransfer, { server: builderServer() }));
  const signTransaction = vi.fn().mockRejectedValueOnce(new Error("Cancelled by user")).mockRejectedValueOnce(new WalletNetworkError({
    kind: "mismatch", expectedPassphrase: Networks.TESTNET, actualPassphrase: Networks.PUBLIC,
  }));
  await expect(signOwnerCall({ signTransaction }, session, built)).resolves.toMatchObject({ stage: "sign", reason: "wallet-rejected" });
  await expect(signOwnerCall({ signTransaction }, session, built)).resolves.toMatchObject({ stage: "sign", reason: "wrong-network" });
});

it("refuses an envelope signed against mainnet before any RPC write", async () => {
  const { built, keypair, ownerSession } = await signedTransfer();
  const wrong = transaction(built.unsignedXdr, Networks.PUBLIC);
  wrong.sign(keypair);
  const signedXdr = wrong.toXDR();
  await expect(signOwnerCall({ signTransaction: vi.fn().mockResolvedValue(signedXdr) }, ownerSession, built)).resolves.toMatchObject({ reason: "invalid-signature" });
  const sendTransaction = vi.fn<rpc.Server["sendTransaction"]>();
  await expect(submitOwnerCall(signedXdr, { server: { sendTransaction, getTransaction: vi.fn() } })).resolves.toMatchObject({ reason: "invalid-input" });
  expect(sendTransaction).not.toHaveBeenCalled();
});

function pollingServer(hash: string) {
  return {
    sendTransaction: vi.fn<rpc.Server["sendTransaction"]>().mockResolvedValue({ status: "PENDING", hash, ...mockLedger }),
    getTransaction: vi.fn<rpc.Server["getTransaction"]>().mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.NOT_FOUND, txHash: hash, oldestLedger: ledger - 100, oldestLedgerCloseTime: mockLedger.latestLedgerCloseTime - 500, ...mockLedger,
    }),
  };
}

it("polls through NOT_FOUND and decodes the landed R7 event with its originating contract", async () => {
  vi.useFakeTimers();
  const { signedXdr, hash, built } = await signedTransfer();
  const server = pollingServer(hash);
  const missing = await server.getTransaction(hash);
  server.getTransaction.mockClear().mockResolvedValueOnce(missing).mockResolvedValueOnce({
    ...missing, status: rpc.Api.GetTransactionStatus.SUCCESS, ledger: ledger + 1,
    events: { transactionEventsXdr: [], contractEventsXdr: [[new xdr.ContractEvent({
      ext: xdr.ExtensionPoint.v0(), type: xdr.ContractEventType.contract,
      contractId: new xdr.ContractId(StrKey.decodeContract(built.account)),
      body: xdr.ContractEventBody.v0(new xdr.ContractEventV0({ topics: [xdr.ScVal.scvSymbol("OwnerCallExecuted"), xdr.ScVal.scvSymbol("transfer_asset")], data: xdr.ScVal.scvVec([]) })),
    })]] },
  } as rpc.Api.GetSuccessfulTransactionResponse);
  const result = submitOwnerCall(signedXdr, { server, pollIntervalMs: 100 });
  await vi.advanceTimersByTimeAsync(100);
  await expect(result).resolves.toEqual({ kind: "landed", hash, ledger: ledger + 1,
    events: [{ contractId: built.account, topics: ["OwnerCallExecuted", "transfer_asset"], data: [], ownerAction: "transfer_asset" }],
  });
  expect(server.sendTransaction).toHaveBeenCalledOnce();
  expect(server.getTransaction.mock.calls).toEqual([[hash], [hash]]);
});

it("returns a decoded refusal on terminal FAILED even after RPC accepted the XDR", async () => {
  const { signedXdr, hash } = await signedTransfer();
  const server = pollingServer(hash);
  server.sendTransaction.mockResolvedValue({ status: "DUPLICATE", hash, ...mockLedger });
  server.getTransaction.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.FAILED, ledger: ledger + 1,
    diagnosticEventsXdr: captured.events.map((raw) => xdr.DiagnosticEvent.fromXDR(raw, "base64")),
  } as rpc.Api.GetFailedTransactionResponse);
  await expect(submitOwnerCall(signedXdr, { server })).resolves.toMatchObject({ kind: "refused", stage: "submit", hash, ledger: ledger + 1, refusal: { code: 100 } });
  expect(server.sendTransaction).toHaveBeenCalledOnce();
  expect(server.getTransaction).toHaveBeenCalledExactlyOnceWith(hash);
});

it("bounds confirmation time when a poll stalls, preserving the unknown-outcome hash", async () => {
  vi.useFakeTimers();
  const { signedXdr, hash } = await signedTransfer();
  const server = pollingServer(hash);
  server.getTransaction.mockReturnValue(new Promise(() => {}));
  const result = submitOwnerCall(signedXdr, { server, timeoutMs: 300, pollIntervalMs: 100 });
  await vi.advanceTimersByTimeAsync(300);
  await expect(result).resolves.toMatchObject({ kind: "failed", reason: "timeout", hash });
  expect(server.sendTransaction).toHaveBeenCalledOnce();
  expect(server.getTransaction).toHaveBeenCalledExactlyOnceWith(hash);
});
