import { BASE_FEE, rpc, scValToNative, SorobanDataBuilder, StrKey, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import type { ContractAddress, Result, WalletSession } from "./domain.js";
import { loadManifest } from "./manifest.js";
import { decodeSimulationRefusal, type Refusal } from "./refusals.js";

export const manifest = loadManifest();
export const defaultServer = new rpc.Server(manifest.rpcUrl, { timeout: 15_000 });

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

/** An unsigned Testnet wallet transaction, whether classic or Soroban. */
export interface PreparedOwnerCall {
  kind: "ready";
  unsignedXdr: string;
  account: ContractAddress;
  result: OwnerCallValue;
  estimate: OwnerCallFeeEstimate;
  /** Null for classic operations, which are not simulated. */
  simulatedLedger: number | null;
}

export type CallFailure<Stage extends string, Reason extends string> = {
  kind: "failed"; stage: Stage; reason: Reason; message: string;
};
export type CallRefusal<Stage extends string> = { kind: "refused"; stage: Stage; refusal: Refusal };
export type OwnerCallBuildResult = PreparedOwnerCall | CallRefusal<"simulate">
  | CallFailure<"build" | "simulate", "invalid-input" | "wrong-network" | "rpc-unavailable" | "simulation-failed" | "restore-required" | "additional-auth">;

type BuildFailure = Extract<OwnerCallBuildResult, { kind: "failed" }>;

export function invalidBuild(message: string): BuildFailure {
  return { kind: "failed", stage: "build", reason: "invalid-input", message };
}

export function checkBuildSession(session: WalletSession): BuildFailure | undefined {
  if (session.networkPassphrase !== null && session.networkPassphrase !== manifest.networkPassphrase) {
    return { kind: "failed", stage: "build", reason: "wrong-network", message: "Switch the wallet to Stellar Testnet." };
  }
  if (!StrKey.isValidEd25519PublicKey(session.owner)) return invalidBuild("Expected a Stellar G-address owner.");
}

export function actionReadFailure(read: Exclude<Result<unknown, "testnet">, { kind: "success" }>): Exclude<OwnerCallBuildResult, PreparedOwnerCall> {
  return read.kind === "refused" ? { kind: "refused", stage: "simulate", refusal: read.reason }
    : { kind: "failed", stage: "simulate", reason: read.reason === "not-in-fixture" ? "simulation-failed" : read.reason, message: read.message };
}

function decodeActionValue(value: xdr.ScVal): OwnerCallValue {
  const result: unknown = scValToNative(value);
  if (result === null || typeof result === "bigint") return result;
  if (result && typeof result === "object" && "paid" in result && "debt_remaining" in result && "closed" in result
    && typeof result.paid === "bigint" && typeof result.debt_remaining === "bigint" && typeof result.closed === "boolean") {
    return { paid: result.paid, debt_remaining: result.debt_remaining, closed: result.closed };
  }
  throw new TypeError("Unexpected wallet action result.");
}

type ClassicAction = { operations: xdr.Operation[] };
type SorobanAction = {
  operation: xdr.Operation;
  authMode?: "fee-only";
  checkAuth?: (auth: xdr.SorobanAuthorizationEntry[]) => boolean;
  padForAccrual?: boolean;
  /** A create-contract action returns this address and no value. */
  createdAddress?: string;
};

export async function prepareWalletAction(
  session: WalletSession,
  account: string,
  action: ClassicAction | SorobanAction,
  { server = defaultServer }: OwnerCallBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  let builder: TransactionBuilder;
  try {
    builder = new TransactionBuilder(await server.getAccount(session.owner), {
      fee: BASE_FEE, networkPassphrase: manifest.networkPassphrase,
    }).setTimeout(120);
  } catch {
    return { kind: "failed", stage: "build", reason: "rpc-unavailable", message: "Testnet RPC could not load the wallet account." };
  }
  if ("operations" in action) {
    for (const operation of action.operations) builder.addOperation(operation);
    const transaction = builder.build();
    return {
      kind: "ready", account, unsignedXdr: transaction.toXDR(), result: null, simulatedLedger: null,
      estimate: { totalFee: BigInt(transaction.fee), minResourceFee: 0n, instructions: 0, diskReadBytes: 0, writeBytes: 0 },
    };
  }

  const raw = builder.addOperation(action.operation).build();
  let simulation: rpc.Api.SimulateTransactionResponse;
  try {
    simulation = await server.simulateTransaction(raw, undefined, "record");
  } catch {
    return { kind: "failed", stage: "simulate", reason: "rpc-unavailable", message: "Testnet RPC could not simulate the transaction." };
  }
  if (rpc.Api.isSimulationError(simulation)) {
    const refusal = decodeSimulationRefusal(simulation);
    return refusal ? { kind: "refused", stage: "simulate", refusal }
      : { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "The Testnet transaction simulation failed." };
  }
  if (rpc.Api.isSimulationRestore(simulation)) {
    return { kind: "failed", stage: "simulate", reason: "restore-required", message: "Restore the archived contract state before trying again." };
  }
  const { result } = simulation;
  if (!result) return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Testnet RPC did not return an invocation result." };
  if (action.authMode === "fee-only") {
    if (result.auth.length !== 0) return { kind: "failed", stage: "simulate", reason: "additional-auth", message: "A fee-only transaction must not request Soroban authorization." };
  } else if (!result.auth.length || result.auth.some(({ credentials }) => credentials.type !== "sorobanCredentialsSourceAccount")
    || (action.checkAuth && !action.checkAuth(result.auth))) {
    return { kind: "failed", stage: "simulate", reason: "additional-auth", message: "The simulation did not return the expected source-account authorization." };
  }
  try {
    const data = simulation.transactionData.build();
    const { instructions, diskReadBytes } = data.resources;
    let { writeBytes } = data.resources;
    let minResourceFee = BigInt(simulation.minResourceFee);
    if (action.padForAccrual) {
      // Accrued yield or debt between simulation and landing can increase write cost.
      writeBytes += 1024;
      minResourceFee += 100_000n;
      simulation = {
        ...simulation,
        minResourceFee: minResourceFee.toString(),
        transactionData: new SorobanDataBuilder(data)
          .setResources(instructions, diskReadBytes, writeBytes)
          .setResourceFee(data.resourceFee + 100_000n),
      };
    }
    const assembled = rpc.assembleTransaction(raw, simulation).build();
    let value: OwnerCallValue = null;
    if (action.createdAddress === undefined) value = decodeActionValue(result.retval);
    else if (scValToNative(result.retval) !== action.createdAddress) throw new TypeError("Unexpected created contract address.");
    return {
      kind: "ready", unsignedXdr: assembled.toXDR(), account, result: value,
      simulatedLedger: simulation.latestLedger,
      estimate: { totalFee: BigInt(assembled.fee), minResourceFee, instructions, diskReadBytes, writeBytes },
    };
  } catch {
    return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Could not decode or assemble the simulation result." };
  }
}
