import {
  Address, BASE_FEE, Contract, Keypair, Networks, rpc, scValToNative, StrKey, Transaction, TransactionBuilder, type xdr,
} from "@stellar/stellar-sdk";
import type { OwnerCall } from "oriel-account";
import { deriveOrielAddress } from "./address.js";
import { parseAmount7 } from "./amounts.js";
import type { ContractAddress, LoanId, WalletSession } from "./domain.js";
import { loadManifest } from "./manifest.js";
import { encodeOwnerCall } from "./owner-call-abi.js";
import { decodeSimulationRefusal, type Refusal } from "./refusals.js";
import { type WalletAdapter, WalletNetworkError } from "./wallet.js";

export type { OwnerCall } from "oriel-account";

const manifest = loadManifest();
const accountMethod = "owner_call";
const defaultServer = new rpc.Server(manifest.rpcUrl, { timeout: 15_000 });

export interface OwnerCallBuildOptions {
  server?: Pick<rpc.Server, "getAccount" | "simulateTransaction">;
}

export interface OwnerCallFeeEstimate {
  /** All fee values are stroops of XLM. */
  totalFee: bigint;
  minResourceFee: bigint;
  instructions: number;
  diskReadBytes: number;
  writeBytes: number;
}

export interface OwnerCallRepayment {
  paid: bigint;
  debt_remaining: bigint;
  closed: boolean;
}

/** Bigint quantities are raw ABI units. Actions returning nothing decode to null. */
export type OwnerCallValue = bigint | OwnerCallRepayment | null;

export interface PreparedOwnerCall {
  kind: "ready";
  unsignedXdr: string;
  account: ContractAddress;
  result: OwnerCallValue;
  estimate: OwnerCallFeeEstimate;
  simulatedLedger: number;
}

type CallFailure<Stage extends string, Reason extends string> = {
  kind: "failed"; stage: Stage; reason: Reason; message: string;
};
type CallRefusal<Stage extends string> = { kind: "refused"; stage: Stage; refusal: Refusal };

export type OwnerCallBuildResult = PreparedOwnerCall | CallRefusal<"simulate">
  | CallFailure<"build" | "simulate", "invalid-input" | "wrong-network" | "rpc-unavailable" | "simulation-failed" | "restore-required" | "additional-auth">;

function loanNumber(id: LoanId | bigint): bigint {
  if (typeof id === "string" && !/^[1-9]\d{0,19}$/.test(id)) throw new RangeError("Expected a positive u64 loan ID.");
  const value = BigInt(id);
  if (value <= 0n || value >= (1n << 64n)) throw new RangeError("Expected a positive u64 loan ID.");
  return value;
}

function decodeOwnerResult(value: xdr.ScVal): OwnerCallValue {
  const result: unknown = scValToNative(value);
  if (result === null || typeof result === "bigint") return result;
  if (result && typeof result === "object" && "paid" in result && "debt_remaining" in result && "closed" in result
    && typeof result.paid === "bigint" && typeof result.debt_remaining === "bigint" && typeof result.closed === "boolean") {
    return { paid: result.paid, debt_remaining: result.debt_remaining, closed: result.closed };
  }
  throw new TypeError("Unexpected owner_call result.");
}

async function simulateOwnerCall(session: WalletSession, call: () => OwnerCall, options: OwnerCallBuildOptions = {}): Promise<OwnerCallBuildResult> {
  if (session.networkPassphrase !== null && session.networkPassphrase !== manifest.networkPassphrase) {
    return { kind: "failed", stage: "build", reason: "wrong-network", message: "Switch the wallet to Stellar Testnet." };
  }
  let account: ContractAddress;
  let operation: xdr.Operation;
  try {
    account = deriveOrielAddress(session.owner, manifest);
    operation = new Contract(account).call(accountMethod, encodeOwnerCall(call()));
  } catch (error) {
    return { kind: "failed", stage: "build", reason: "invalid-input", message: error instanceof Error ? error.message : "Invalid owner_call arguments." };
  }

  const server = options.server ?? defaultServer;
  let raw: Transaction;
  let simulation: rpc.Api.SimulateTransactionResponse;
  try {
    raw = new TransactionBuilder(await server.getAccount(session.owner), {
      fee: BASE_FEE, networkPassphrase: manifest.networkPassphrase,
    }).addOperation(operation).setTimeout(120).build();
    simulation = await server.simulateTransaction(raw, undefined, "record");
  } catch {
    return { kind: "failed", stage: "simulate", reason: "rpc-unavailable", message: "Testnet RPC could not load the owner or simulate the transaction." };
  }
  if (rpc.Api.isSimulationError(simulation)) {
    const refusal = decodeSimulationRefusal(simulation);
    return refusal ? { kind: "refused", stage: "simulate", refusal }
      : { kind: "failed", stage: "simulate", reason: "simulation-failed", message: simulation.error };
  }
  if (rpc.Api.isSimulationRestore(simulation)) {
    return { kind: "failed", stage: "simulate", reason: "restore-required", message: "Restore the archived contract state before trying again." };
  }
  const { result } = simulation;
  if (!result) return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Testnet RPC did not return an invocation result." };
  if (!result.auth.length || result.auth.some(({ credentials }) => credentials.type !== "sorobanCredentialsSourceAccount")) {
    return { kind: "failed", stage: "simulate", reason: "additional-auth", message: "The simulation did not return source-account-only authorization." };
  }
  try {
    const assembled = rpc.assembleTransaction(raw, simulation).build();
    const { instructions, diskReadBytes, writeBytes } = simulation.transactionData.build().resources;
    return {
      kind: "ready", unsignedXdr: assembled.toXDR(), account, result: decodeOwnerResult(result.retval),
      simulatedLedger: simulation.latestLedger,
      estimate: { totalFee: BigInt(assembled.fee), minResourceFee: BigInt(simulation.minResourceFee), instructions, diskReadBytes, writeBytes },
    };
  } catch {
    return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Could not decode or assemble the simulation result." };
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
  | (CallFailure<"submit", "invalid-input" | "rpc-busy" | "submission-unknown" | "rejected" | "transaction-failed" | "timeout"> & { hash?: string; ledger?: number });

function decodeEvents(events: rpc.Api.TransactionEvents, account: string): OwnerCallEvent[] {
  return events.contractEventsXdr.flatMap((operationEvents) => operationEvents.map((event) => {
    const contractId = event.contractId ? StrKey.encodeContract(event.contractId.value) : null;
    const topics: unknown[] = event.body.value.topics.map(scValToNative);
    const data: unknown = scValToNative(event.body.value.data);
    const action = contractId === account && topics[0] === "OwnerCallExecuted" && typeof topics[1] === "string" ? topics[1] : null;
    return action === null ? { contractId, topics, data } : { contractId, topics, data, ownerAction: action };
  }));
}

/** Submit once, then poll by hash. Timeout or transport failure is not proof the transaction failed. */
export async function submitOwnerCall(signedXdr: string, options: OwnerCallSubmitOptions = {}): Promise<OwnerCallSubmitResult> {
  let transaction: Transaction;
  let hash: string;
  let account: string;
  try {
    const parsed = TransactionBuilder.fromXDR(signedXdr, manifest.networkPassphrase);
    if (!(parsed instanceof Transaction)) throw new TypeError();
    const digest = parsed.hash();
    const [operation] = parsed.operations;
    account = deriveOrielAddress(parsed.source, manifest);
    if (parsed.operations.length !== 1 || operation.type !== "invokeHostFunction" || operation.source !== undefined
      || operation.func.type !== "hostFunctionTypeInvokeContract" || operation.func.value.functionName.toString() !== accountMethod
      || Address.fromScAddress(operation.func.value.contractAddress).toString() !== account || !verifyOwnerSignature(parsed, digest)) throw new TypeError();
    transaction = parsed;
    hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return { kind: "failed", stage: "submit", reason: "invalid-input", message: "Expected a Testnet owner_call envelope signed by its source account." };
  }

  const { server = defaultServer, timeoutMs = 45_000, pollIntervalMs = 1_000 } = options;
  const deadline = Date.now() + timeoutMs;
  const timeout: OwnerCallSubmitResult = { kind: "failed", stage: "submit", reason: "timeout", hash, message: "Confirmation timed out. Check this hash before retrying." };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const bounded = new Promise<OwnerCallSubmitResult>((resolve) => { timer = setTimeout(() => resolve(timeout), timeoutMs); });
  async function confirm(): Promise<OwnerCallSubmitResult> {
    try {
      const sent = await server.sendTransaction(transaction);
      if (sent.status === "ERROR") {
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
          return { kind: "landed", hash, ledger: final.ledger, events: decodeEvents(final.events, account) };
        }
        if (final.status === rpc.Api.GetTransactionStatus.FAILED) {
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
