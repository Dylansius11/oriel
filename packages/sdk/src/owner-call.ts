import {
  Address, Asset, Contract, Keypair, nativeToScVal, Networks, rpc, scValToNative, StrKey, Transaction, TransactionBuilder, type xdr,
} from "@stellar/stellar-sdk";
import type { OwnerCall } from "oriel-account";
import { z } from "zod";
import { deriveOrielAddress } from "./address.js";
import { parseAmount7 } from "./amounts.js";
import type { ContractAddress, LoanId, WalletSession } from "./domain.js";
import { encodeOwnerCall } from "./owner-call-abi.js";
import { decodeSimulationRefusal } from "./refusals.js";
import { routeAddressFor, routeCreateArgs } from "./route-address.js";
import { createTestnetReader, loanIdArg } from "./testnet.js";
import {
  actionReadFailure, type CallFailure, type CallRefusal, checkBuildSession, defaultServer, invalidBuild, manifest,
  type OwnerCallBuildOptions, type OwnerCallBuildResult, prepareWalletAction, type PreparedOwnerCall,
} from "./transaction-build.js";
import { type WalletAdapter, WalletNetworkError } from "./wallet.js";

export type { OwnerCall } from "oriel-account";

export type {
  OwnerCallBuildOptions, OwnerCallBuildResult, OwnerCallFeeEstimate, OwnerCallRepayment, OwnerCallValue, PreparedOwnerCall,
} from "./transaction-build.js";

const accountMethod = "owner_call";
const routeMethods = ["set_payee_limit", "pay", "set_auto_repay", "sweep_repay"];

function loanNumber(id: LoanId | bigint): bigint {
  const value = loanIdArg(id);
  if (value === null) throw new RangeError("Expected a positive u64 loan ID.");
  return value;
}

async function simulateOwnerCall(session: WalletSession, call: () => OwnerCall, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  try {
    const account = deriveOrielAddress(session.owner, manifest);
    const action = call();
    const operation = new Contract(account).call(accountMethod, encodeOwnerCall(action));
    return prepareWalletAction(session, account, { operation, padForAccrual: action.tag === "StrategyWithdraw" }, options);
  } catch (error) {
    return invalidBuild(error instanceof Error ? error.message : "Invalid owner_call arguments.");
  }
}

/** Encode a binding-level call, simulate it, and prepare an unsigned Testnet wallet envelope. */
export function buildOwnerCall(session: WalletSession, call: OwnerCall, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  return simulateOwnerCall(session, () => call, options);
}

/** Pledge fund shares and borrow stablecoin; both amounts are 7-decimal display strings. */
export function buildOpenLoan(session: WalletSession, input: { asset: ContractAddress; pledge: string; draw: string }, options?: OwnerCallBuildOptions) {
  return simulateOwnerCall(session, () => ({ tag: "OpenLoan", values: [input.asset, parseAmount7(input.pledge), parseAmount7(input.draw)] }), options);
}

type LoanAmountInput = { loanId: LoanId | bigint; amount: string };

function buildLoanAction(session: WalletSession, tag: "BorrowMore" | "AddCollateral" | "ReleaseCollateral" | "Repay" | "RepayAndClose", input: LoanAmountInput, options?: OwnerCallBuildOptions) {
  return simulateOwnerCall(session, () => ({ tag, values: [loanNumber(input.loanId), parseAmount7(input.amount)] }), options);
}

/** Borrow more stablecoin against an existing loan. */
export function buildBorrowMore(session: WalletSession, input: LoanAmountInput, options?: OwnerCallBuildOptions) {
  return buildLoanAction(session, "BorrowMore", input, options);
}

/** Pledge more shares to an existing loan. */
export function buildAddCollateral(session: WalletSession, input: LoanAmountInput, options?: OwnerCallBuildOptions) {
  return buildLoanAction(session, "AddCollateral", input, options);
}

/** Unpledge shares without moving them out of the Oriel account. */
export function buildReleaseCollateral(session: WalletSession, input: LoanAmountInput, options?: OwnerCallBuildOptions) {
  return buildLoanAction(session, "ReleaseCollateral", input, options);
}

/** Repay up to the requested stablecoin amount. */
export function buildRepay(session: WalletSession, input: LoanAmountInput, options?: OwnerCallBuildOptions) {
  return buildLoanAction(session, "Repay", input, options);
}

/** Close the loan only if payoff does not exceed maxAmount. */
export function buildRepayAndClose(session: WalletSession, input: { loanId: LoanId | bigint; maxAmount: string }, options?: OwnerCallBuildOptions) {
  return buildLoanAction(session, "RepayAndClose", { loanId: input.loanId, amount: input.maxAmount }, options);
}

/** Quote live debt and leave one percent of headroom; the contract debits only the payoff. */
export async function buildRepayInFull(
  session: WalletSession, input: { loanId: LoanId | bigint }, options?: OwnerCallBuildOptions,
): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  const loanId = loanIdArg(input.loanId);
  if (loanId === null) return invalidBuild("Expected a positive u64 loan ID.");
  const read = createTestnetReader(manifest, options?.server ?? defaultServer);
  const debt = await read(manifest.contracts["oriel-market"].contractId, "loan_debt",
    [nativeToScVal(loanId, { type: "u64" })], z.bigint().nonnegative(), (amount) => amount);
  if (debt.kind !== "success") return actionReadFailure(debt);
  if (debt.value === 0n) return invalidBuild("There is no outstanding debt to repay.");
  return simulateOwnerCall(session, () => ({ tag: "RepayAndClose", values: [loanId, debt.value + (debt.value + 99n) / 100n] }), options);
}

/** Move an unpledged seven-decimal asset out of the account. */
export function buildTransferAsset(session: WalletSession, input: { asset: ContractAddress; to: string; amount: string }, options?: OwnerCallBuildOptions) {
  return simulateOwnerCall(session, () => ({ tag: "TransferAsset", values: [input.asset, input.to, parseAmount7(input.amount)] }), options);
}

/** Withdraw free seven-decimal collateral to the immutable owner. */
export function buildWithdrawFree(session: WalletSession, input: { asset: ContractAddress; amount: string }, options?: OwnerCallBuildOptions) {
  return simulateOwnerCall(session, () => ({ tag: "WithdrawFree", values: [input.asset, parseAmount7(input.amount)] }), options);
}

/** Send stablecoin through the account's current policy. */
export function buildSendStable(session: WalletSession, input: { to: string; amount: string }, options?: OwnerCallBuildOptions) {
  return simulateOwnerCall(session, () => ({ tag: "SendStable", values: [input.to, parseAmount7(input.amount)] }), options);
}

function verifyOwnerSignature(transaction: Transaction, digest: Uint8Array) {
  const owner = Keypair.fromPublicKey(transaction.source);
  return transaction.signatures.some(({ signature }) => owner.verify(digest, signature));
}

export type OwnerCallSignResult = { kind: "signed"; signedXdr: string }
  | CallFailure<"sign", "wallet-rejected" | "wrong-network" | "invalid-signature">;

/** Request ordinary wallet signing only. A changed envelope or non-Testnet signature is not returned. */
export async function signOwnerCall(wallet: Pick<WalletAdapter, "signTransaction">, session: WalletSession, prepared: PreparedOwnerCall): Promise<OwnerCallSignResult> {
  if (session.networkPassphrase !== null && session.networkPassphrase !== Networks.TESTNET) {
    return { kind: "failed", stage: "sign", reason: "wrong-network", message: "Switch the wallet to Stellar Testnet." };
  }
  let signedXdr: string;
  try {
    signedXdr = await wallet.signTransaction(prepared.unsignedXdr, session);
  } catch (error) {
    if (error instanceof WalletNetworkError) return { kind: "failed", stage: "sign", reason: "wrong-network", message: error.message };
    return { kind: "failed", stage: "sign", reason: "wallet-rejected", message: "The wallet did not approve signing this transaction." };
  }
  try {
    const unsigned = TransactionBuilder.fromXDR(prepared.unsignedXdr, Networks.TESTNET);
    const signed = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);
    if (unsigned instanceof Transaction && signed instanceof Transaction && signed.source === session.owner) {
      const digest = signed.hash();
      if (unsigned.hash().every((byte, index) => byte === digest[index]) && verifyOwnerSignature(signed, digest)) {
        return { kind: "signed", signedXdr };
      }
    }
  } catch {
    // Malformed wallet output is equivalent to an invalid signature.
  }
  return { kind: "failed", stage: "sign", reason: "invalid-signature", message: "The wallet did not sign the original Testnet transaction with the selected owner." };
}

export interface OwnerCallEvent {
  contractId: ContractAddress | null;
  topics: readonly unknown[];
  data: unknown;
  /** R7 action from OwnerCallExecuted on the submitting Oriel account. */
  ownerAction?: string;
}

export interface OwnerCallSubmitOptions {
  server?: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  timeoutMs?: number;
  pollIntervalMs?: number;
}

export type OwnerCallSubmitResult = { kind: "landed"; hash: string; ledger: number; events: readonly OwnerCallEvent[] }
  | (CallRefusal<"submit"> & { hash: string; ledger?: number })
  | (CallFailure<"submit", "invalid-input" | "rpc-busy" | "submission-unknown" | "rejected" | "transaction-failed" | "insufficient-xlm" | "timeout"> & { hash?: string; ledger?: number });

function decodeEvents(events: rpc.Api.TransactionEvents, account: string): OwnerCallEvent[] {
  return events.contractEventsXdr.flatMap((operationEvents) => operationEvents.map((event) => {
    const contractId = event.contractId ? StrKey.encodeContract(event.contractId.value) : null;
    const topics: unknown[] = event.body.value.topics.map(scValToNative);
    const data: unknown = scValToNative(event.body.value.data);
    const action = contractId === account && topics[0] === "OwnerCallExecuted" && typeof topics[1] === "string" ? topics[1] : null;
    return action === null ? { contractId, topics, data } : { contractId, topics, data, ownerAction: action };
  }));
}

function transactionKind(transaction: Transaction, account: string): "classic" | "soroban" | null {
  const operations = transaction.operations;
  if (operations.length === 2) {
    const assets = Object.values({ shares: manifest.assets.fundShare, stable: manifest.assets.usdc });
    const assetIds = new Set(assets.map(({ code, issuer }) => new Asset(code, issuer).toString()));
    const valid = operations.every((op) => op.type === "changeTrust" && op.source === undefined
      && op.line instanceof Asset && op.limit === "922337203685.4775807" && assetIds.delete(op.line.toString()));
    return valid ? "classic" : null;
  }
  const [operation] = operations;
  if (operations.length !== 1 || operation.type !== "invokeHostFunction" || operation.source !== undefined) return null;
  // Creating the wallet's own Route: the whole call must be byte for byte the one this SDK builds.
  if (operation.func.type === "hostFunctionTypeCreateContractV2") {
    return operation.func.value.equals(routeCreateArgs(transaction.source)) ? "soroban" : null;
  }
  if (operation.func.type !== "hostFunctionTypeInvokeContract") return null;
  const call = operation.func.value;
  const target = Address.fromScAddress(call.contractAddress).toString();
  const method = call.functionName.toString();
  if (target === account && method === accountMethod) return "soroban";
  const source = transaction.source;
  const route = routeAddressFor(source);
  if (target === route) return routeMethods.includes(method) ? "soroban" : null;
  if (scValToNative(call.args[0]) !== source) return null;
  if (target === manifest.contracts["oriel-market"].contractId) return method === "deposit" || method === "withdraw" ? "soroban" : null;
  if (method !== "transfer") return null;
  const to = scValToNative(call.args[1]);
  return (target === manifest.assets.fundShare.contractId && to === account)
    || (target === manifest.assets.usdc.contractId && to === route) ? "soroban" : null;
}

function tooLittleXlm(result: xdr.TransactionResult | undefined): boolean {
  const outcome = result?.result;
  return outcome?.type === "txInsufficientBalance" || (outcome?.type === "txFailed" && outcome.results.some((op) =>
    op.type === "opInner" && op.tr.type === "changeTrust" && op.tr.changeTrustResult.type === "changeTrustLowReserve"));
}

/** Submit once, then poll by hash. Timeout or transport failure is not proof the transaction failed. */
export async function submitOwnerCall(signedXdr: string, options: OwnerCallSubmitOptions = {}): Promise<OwnerCallSubmitResult> {
  let transaction: Transaction;
  let hash: string;
  let account: string;
  let kind: "classic" | "soroban";
  try {
    const parsed = TransactionBuilder.fromXDR(signedXdr, manifest.networkPassphrase);
    if (!(parsed instanceof Transaction)) throw new TypeError();
    const digest = parsed.hash();
    account = deriveOrielAddress(parsed.source, manifest);
    const supported = transactionKind(parsed, account);
    if (!supported || !verifyOwnerSignature(parsed, digest)) throw new TypeError();
    kind = supported;
    transaction = parsed;
    hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return { kind: "failed", stage: "submit", reason: "invalid-input", message: "Expected a supported Testnet transaction signed by its source account." };
  }

  const { server = defaultServer, timeoutMs = 45_000, pollIntervalMs = 1_000 } = options;
  const deadline = Date.now() + timeoutMs;
  const timeout: OwnerCallSubmitResult = { kind: "failed", stage: "submit", reason: "timeout", hash, message: "Confirmation timed out. Check this hash before retrying." };
  const insufficient = { kind: "failed", stage: "submit", reason: "insufficient-xlm", hash,
    message: "The wallet needs more test XLM for the trustline reserves and transaction fee." } as const;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const bounded = new Promise<OwnerCallSubmitResult>((resolve) => { timer = setTimeout(() => resolve(timeout), timeoutMs); });
  async function confirm(): Promise<OwnerCallSubmitResult> {
    try {
      const sent = await server.sendTransaction(transaction);
      if (sent.status === "ERROR") {
        if (kind === "classic" && tooLittleXlm(sent.errorResult)) return insufficient;
        const refusal = decodeSimulationRefusal({ events: sent.diagnosticEvents });
        return refusal ? { kind: "refused", stage: "submit", hash, refusal }
          : { kind: "failed", stage: "submit", hash, reason: "rejected", message: "Testnet rejected the transaction before confirmation." };
      }
      if (sent.status === "TRY_AGAIN_LATER") {
        return { kind: "failed", stage: "submit", hash, reason: "rpc-busy", message: "Testnet RPC did not accept the transaction. Check this hash before retrying." };
      }
      while (Date.now() < deadline) {
        const final = await server.getTransaction(hash);
        if (final.status === rpc.Api.GetTransactionStatus.SUCCESS) {
          return { kind: "landed", hash, ledger: final.ledger, events: kind === "classic" ? [] : decodeEvents(final.events, account) };
        }
        if (final.status === rpc.Api.GetTransactionStatus.FAILED) {
          if (kind === "classic" && tooLittleXlm(final.resultXdr)) return { ...insufficient, ledger: final.ledger };
          const refusal = decodeSimulationRefusal({ events: final.diagnosticEventsXdr });
          return refusal ? { kind: "refused", stage: "submit", hash, ledger: final.ledger, refusal }
            : { kind: "failed", stage: "submit", hash, ledger: final.ledger, reason: "transaction-failed", message: "The transaction failed on Testnet." };
        }
        const remaining = deadline - Date.now();
        if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(pollIntervalMs, remaining)));
      }
      return timeout;
    } catch {
      return { kind: "failed", stage: "submit", hash, reason: "submission-unknown", message: "Testnet RPC could not confirm the transaction. Check this hash before retrying." };
    }
  }
  try {
    return await Promise.race([bounded, confirm()]);
  } finally {
    clearTimeout(timer);
  }
}
