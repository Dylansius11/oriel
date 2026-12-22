import { Account, Address, Keypair, nativeToScVal, Networks, rpc, scValToNative, SorobanDataBuilder, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { expect, it, vi } from "vitest";
import { loadManifest } from "../src/index.js";
import { type OwnerCallBuildResult, signOwnerCall, submitOwnerCall } from "../src/owner-call.js";
import { buildAddTestAssets, buildMoveIn, buildPoolDeposit, buildPoolWithdraw } from "../src/wallet-call.js";

const manifest = loadManifest();
const market = manifest.contracts["oriel-market"].contractId;
const token = manifest.assets.usdc.contractId;
const signer = Keypair.random();
const owner = signer.publicKey();
const session = { owner, networkPassphrase: Networks.TESTNET, walletId: "mock" };
const ledger = manifest.deploymentLedger + 50;
const latest = { latestLedger: ledger, latestLedgerCloseTime: 1_797_770_000 };
const pool = { lp_assets: 125_000_000n, lp_supply: 100_000_000n };

function invocation(tx: Transaction) {
  const [op] = tx.operations;
  if (op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("Expected a contract call");
  return op.func.value;
}

function transaction(xdr: string, network = Networks.TESTNET): Transaction {
  const tx = TransactionBuilder.fromXDR(xdr, network);
  if (!(tx instanceof Transaction)) throw new Error("Expected an ordinary envelope");
  return tx;
}

function ready(result: OwnerCallBuildResult) {
  if (result.kind !== "ready") throw new Error(`Expected a ready transaction, got ${result.kind}`);
  return result;
}

function mockServer(withNestedTransfer = true) {
  const sendTransaction = vi.fn<rpc.Server["sendTransaction"]>().mockResolvedValue({ status: "PENDING", hash: "unused", ...latest });
  return {
    getAccount: vi.fn<rpc.Server["getAccount"]>(async (address) => new Account(address, "100")),
    simulateTransaction: vi.fn<rpc.Server["simulateTransaction"]>(async (tx) => {
      if (!(tx instanceof Transaction)) throw new Error("Expected an ordinary transaction");
      const call = invocation(tx);
      const method = call.functionName.toString();
      const args = call.args.map(scValToNative);
      const view = method === "pool_state" || method === "lp_balance";
      const node = (fn: xdr.InvokeContractArgs, children: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(fn), subInvocations: children,
      });
      const children = method === "deposit" && withNestedTransfer ? [node(new xdr.InvokeContractArgs({
        contractAddress: new Address(token).toScAddress(), functionName: "transfer",
        args: [new Address(owner).toScVal(), new Address(market).toScVal(), call.args[1]],
      }))] : [];
      const value = method === "pool_state" ? pool : method === "lp_balance" ? 16_000_000n
        : method === "deposit" ? 8_000_000n : method === "withdraw" ? args[1] * 5n / 4n : null;
      return {
        id: "test-wallet", _parsed: true, latestLedger: ledger, events: [], transactionData: new SorobanDataBuilder(), minResourceFee: "0",
        result: { retval: nativeToScVal(value), auth: view ? [] : [new xdr.SorobanAuthorizationEntry({
          credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: node(call, children),
        })] },
      };
    }),
    sendTransaction,
    getTransaction: vi.fn<rpc.Server["getTransaction"]>(async (txHash) => {
      const sent = sendTransaction.mock.calls.at(-1)?.[0];
      if (!sent) throw new Error("No submitted test transaction");
      return {
        ...latest, txHash, oldestLedger: ledger - 1, oldestLedgerCloseTime: latest.latestLedgerCloseTime - 5,
        status: rpc.Api.GetTransactionStatus.SUCCESS, ledger, createdAt: latest.latestLedgerCloseTime, applicationOrder: 1, feeBump: false,
        envelopeXdr: sent.toEnvelope(), resultMetaXdr: xdr.TransactionMeta.operations([]),
        resultXdr: new xdr.TransactionResult({ feeCharged: BigInt(sent.fee), ext: xdr.TransactionResultExt.v0(), result: xdr.TransactionResultResult.txSuccess([]) }),
        events: { contractEventsXdr: [], transactionEventsXdr: [] },
      };
    }),
  };
}

it.each(["classic", "Soroban"] as const)("signs and confirms a %s transaction through the same functions", async (kind) => {
  const server = mockServer();
  const built = ready(kind === "classic" ? await buildAddTestAssets(session, { server }) : await buildMoveIn(session, { amount: "1.2345678" }, { server }));
  const raw = transaction(built.unsignedXdr);
  if (kind === "classic") {
    expect(server.simulateTransaction).not.toHaveBeenCalled();
    expect(raw.operations.map((op) => op.type === "changeTrust" ? op.line.toString() : op.type)).toEqual([
      `ORSH:${manifest.assets.fundShare.issuer}`, `USDC:${manifest.assets.usdc.issuer}`,
    ]);
    expect(built).toMatchObject({ estimate: { totalFee: 200n }, simulatedLedger: null });
  } else {
    expect(invocation(raw).args.map(scValToNative)).toEqual([owner, built.account, 12_345_678n]);
  }
  const wallet = { signTransaction: vi.fn(async (unsigned: string) => {
    const tx = transaction(unsigned);
    tx.sign(signer);
    return tx.toXDR();
  }) };
  const result = await signOwnerCall(wallet, session, built);
  if (result.kind !== "signed") throw new Error(`Wallet signing refused with ${result.reason}`);
  await expect(submitOwnerCall(result.signedXdr, { server })).resolves.toMatchObject({ kind: "landed", ledger, events: [] });
  expect(server.sendTransaction).toHaveBeenCalledOnce();
  const wrongNetwork = transaction(built.unsignedXdr, Networks.PUBLIC);
  wrongNetwork.sign(signer);
  await expect(submitOwnerCall(wrongNetwork.toXDR(), { server })).resolves.toMatchObject({ kind: "failed", reason: "invalid-input" });
  expect(server.sendTransaction).toHaveBeenCalledOnce();
});

it.each(["ERROR", "FAILED"] as const)("returns an XLM reserve failure for a classic %s result", async (phase) => {
  const server = mockServer();
  const built = ready(await buildAddTestAssets(session, { server }));
  const raw = transaction(built.unsignedXdr);
  raw.sign(signer);
  const low = new xdr.TransactionResult({ feeCharged: 200n, ext: xdr.TransactionResultExt.v0(), result: xdr.TransactionResultResult.txFailed([
    xdr.OperationResult.opInner(xdr.OperationResultTr.changeTrust(xdr.ChangeTrustResult.changeTrustLowReserve())),
  ]) });
  if (phase === "ERROR") server.sendTransaction.mockResolvedValue({ status: "ERROR", hash: "unused", errorResult: low, ...latest });
  else server.getTransaction.mockResolvedValue({ status: rpc.Api.GetTransactionStatus.FAILED, ledger, resultXdr: low } as rpc.Api.GetFailedTransactionResponse);
  await expect(submitOwnerCall(raw.toXDR(), { server })).resolves.toMatchObject({ kind: "failed", reason: "insufficient-xlm" });
});

it("requires the wallet's deposit auth tree to include the nested test USDC transfer", async () => {
  const server = mockServer();
  const built = ready(await buildPoolDeposit(session, { amount: "1" }, { server }));
  expect(built.result).toBe(8_000_000n);
  expect(invocation(transaction(built.unsignedXdr)).args.map(scValToNative)).toEqual([owner, 10_000_000n, 7_960_000n]);
  await expect(buildPoolDeposit(session, { amount: "1" }, { server: mockServer(false) }))
    .resolves.toMatchObject({ kind: "failed", reason: "additional-auth" });
});

it.each([[{ amount: "1.0000001" }, 8_000_001n, 10_000_001n], [{ all: true as const }, 16_000_000n, 19_900_000n]] as const)(
  "encodes the LP shares and test USDC floor for %o", async (input, burn, minimum) => {
    const built = ready(await buildPoolWithdraw(session, input, { server: mockServer() }));
    expect(invocation(transaction(built.unsignedXdr)).args.map(scValToNative)).toEqual([owner, burn, minimum]);
  },
);
