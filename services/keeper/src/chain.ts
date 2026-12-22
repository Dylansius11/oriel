// RPC reads, the CAP-71 helper signature (D2) and tracked submission.
import {
  Account,
  Address,
  Contract,
  type Keypair,
  Operation,
  SorobanDataBuilder,
  type Transaction,
  TransactionBuilder,
  authorizeEntry,
  buildWithDelegatesEntry,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { decodeContractError } from "./config.js";
import { submitAndAwait } from "./demo-actors.js";

const FEE = "100000";
const AUTH_LEDGERS = 60;

export interface Call {
  contractId: string;
  method: string;
  args: xdr.ScVal[];
  /** D6: strategy withdrawals write more when yield accrues between simulation and close. */
  padResources?: boolean;
}

export type ReadResult<T> = { ok: true; value: T } | { ok: false; code?: number; name?: string; error: string };

/** A contract unit enum value such as `AccountAuth::Helper` or `RepayMode::Rescue`. */
export const unitTag = (tag: string) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(tag)]);

function invocation({ contractId, method, args }: Call): xdr.InvokeContractArgs {
  return new xdr.InvokeContractArgs({
    contractAddress: new Address(contractId).toScAddress(),
    functionName: method,
    args,
  });
}

function buildCall(source: Account, passphrase: string, call: Call, auth?: xdr.SorobanAuthorizationEntry[]): Transaction {
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(invocation(call));
  return new TransactionBuilder(source, { fee: FEE, networkPassphrase: passphrase })
    .addOperation(Operation.invokeHostFunction({ func, auth }))
    .setTimeout(60)
    .build();
}

/** Contract errors raised inside `__check_auth` appear only in the diagnostic events. */
function refusalReason(sim: rpc.Api.SimulateTransactionErrorResponse): string {
  for (const { event } of sim.events ?? []) {
    for (const value of [...event.body.value.topics, event.body.value.data]) {
      if (value.type !== "scvError") continue;
      const error = scValToNative(value) as { type: string; code: number };
      if (error.type === "contract") return decodeContractError(`Error(Contract, #${error.code})`).name as string;
    }
  }
  return decodeContractError(sim.error).name ?? sim.error.split("\n")[0];
}

export async function readContract<T>(
  server: rpc.Server,
  source: string,
  passphrase: string,
  contractId: string,
  method: string,
  ...args: xdr.ScVal[]
): Promise<ReadResult<T>> {
  // Simulation does not check the sequence number, so no account lookup is needed.
  const sim = await server.simulateTransaction(buildCall(new Account(source, "0"), passphrase, { contractId, method, args }));
  if (rpc.Api.isSimulationError(sim)) {
    const { code, name } = decodeContractError(sim.error);
    return { ok: false, code, name, error: sim.error };
  }
  if (!sim.result) return { ok: false, error: "Simulation returned no result" };
  return { ok: true, value: scValToNative(sim.result.retval) as T };
}

/** Instance storage by key name, for the account fields that have no view. */
export async function readInstance(server: rpc.Server, contractId: string): Promise<Map<string, unknown>> {
  const { entries } = await server.getLedgerEntries(new Contract(contractId).getFootprint());
  const data = entries[0]?.val;
  if (data?.type !== "contractData" || data.value.val.type !== "scvContractInstance") {
    throw new Error("No live contract instance");
  }
  const fields = new Map<string, unknown>();
  for (const { key, val } of data.value.val.value.storage ?? []) {
    const tag = key.type === "scvVec" && key.value?.length === 1 ? key.value[0] : null;
    if (tag?.type === "scvSymbol") fields.set(tag.value.toString(), scValToNative(val));
  }
  return fields;
}

/** Seconds since the account last changed a strategy allocation, from its events. Null if not recent. */
export async function lastAllocationAge(
  server: rpc.Server,
  account: string,
  latestLedger: number,
  nowSecs: number
): Promise<number | null> {
  const { events } = await server.getEvents({
    startLedger: latestLedger - 200, // about 16 minutes, longer than the cooldown
    filters: [
      {
        type: "contract",
        contractIds: [account],
        topics: [[xdr.ScVal.scvSymbol("StrategyAllocation").toXDR("base64"), "*"]],
      },
    ],
    limit: 100,
  });
  const ages = events.map((event) => nowSecs - Date.parse(event.ledgerClosedAt) / 1000);
  return ages.length > 0 ? Math.min(...ages) : null;
}

/** Record-mode simulation. Returns the one authorization the Oriel account has to give. */
export async function simulateCall(
  server: rpc.Server,
  source: string,
  passphrase: string,
  account: string,
  call: Call
): Promise<{ ok: true; entry: xdr.SorobanAuthorizationEntry } | { ok: false; reason: string }> {
  const sim = await server.simulateTransaction(buildCall(new Account(source, "0"), passphrase, call), undefined, "record");
  if (rpc.Api.isSimulationError(sim)) return { ok: false, reason: refusalReason(sim) };
  if (rpc.Api.isSimulationRestore(sim)) return { ok: false, reason: "RestoreRequired" };

  const [entry, ...others] = sim.result?.auth ?? [];
  const credentials = entry?.credentials;
  const address =
    credentials?.type === "sorobanCredentialsAddressV2"
      ? credentials.addressV2.address
      : credentials?.type === "sorobanCredentialsAddress"
        ? credentials.address.address
        : null;
  const root = entry?.rootInvocation.function;
  if (
    others.length > 0 ||
    !address ||
    Address.fromScAddress(address).toString() !== account ||
    root?.type !== "sorobanAuthorizedFunctionTypeContractFn" ||
    root.contractFn.toXdr("base64") !== invocation(call).toXdr("base64")
  ) {
    return { ok: false, reason: "UnexpectedAuthorization" };
  }
  return { ok: true, entry };
}

/** D2: account signature `AccountAuth::Helper` with exactly one delegate, the helper key. */
export function signHelperEntry(
  entry: xdr.SorobanAuthorizationEntry,
  helper: Keypair,
  validUntilLedger: number,
  passphrase: string
): Promise<xdr.SorobanAuthorizationEntry> {
  const delegated = buildWithDelegatesEntry({
    entry,
    validUntilLedgerSeq: validUntilLedger,
    delegates: [{ address: helper.publicKey() }],
    signature: unitTag("Helper"),
  });
  return authorizeEntry(delegated, helper, validUntilLedger, passphrase, helper.publicKey());
}

/** Sign the helper entry, enforce it in simulation and return the signed envelope. Submits nothing. */
export async function prepareHelperTx(
  server: rpc.Server,
  helper: Keypair,
  passphrase: string,
  call: Call,
  entry: xdr.SorobanAuthorizationEntry,
  latestLedger: number
): Promise<{ ok: true; tx: Transaction } | { ok: false; reason: string }> {
  const signed = await signHelperEntry(entry, helper, latestLedger + AUTH_LEDGERS, passphrase);
  const raw = buildCall(await server.getAccount(helper.publicKey()), passphrase, call, [signed]);
  const sim = await server.simulateTransaction(raw, undefined, "enforce");
  if (rpc.Api.isSimulationError(sim)) return { ok: false, reason: refusalReason(sim) };
  if (rpc.Api.isSimulationRestore(sim)) return { ok: false, reason: "RestoreRequired" };

  if (call.padResources) {
    const data = sim.transactionData.build();
    const { instructions, diskReadBytes, writeBytes } = data.resources;
    sim.transactionData = new SorobanDataBuilder(data)
      .setResources(instructions, diskReadBytes, writeBytes + 1024)
      .setResourceFee(data.resourceFee + 100_000n);
  }
  const tx = rpc.assembleTransaction(raw, sim).build();
  tx.sign(helper);
  return { ok: true, tx };
}

/** A submission whose result is not known yet. */
export interface Pending {
  hash: string;
  maxTime: number;
}

export interface Outcome {
  status: "SUCCESS" | "FAILED" | "UNKNOWN" | "AWAITING" | "EXPIRED";
  txHash: string;
  ledger?: number;
  error?: string;
}

/** Remember the hash before sending, so a lost response never leads to a second submission. */
export function track(pending: Map<string, Pending>, key: string, tx: Transaction): string {
  const hash = Buffer.from(tx.hash()).toString("hex");
  pending.set(key, { hash, maxTime: Number(tx.timeBounds?.maxTime) });
  return hash;
}

/** Look up an unresolved hash. Anything but AWAITING frees `key` for a new action. */
export async function settle(
  server: rpc.Server,
  pending: Map<string, Pending>,
  key: string
): Promise<Outcome | null> {
  const entry = pending.get(key);
  if (!entry) return null;
  const res = await server.getTransaction(entry.hash);
  if (res.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
    // Once a ledger closes after maxTime the transaction can never be included.
    if (Number(res.latestLedgerCloseTime) <= entry.maxTime) return { status: "AWAITING", txHash: entry.hash };
    pending.delete(key);
    return { status: "EXPIRED", txHash: entry.hash };
  }
  pending.delete(key);
  return { status: res.status, txHash: entry.hash, ledger: res.ledger };
}

export async function submitTracked(
  server: rpc.Server,
  pending: Map<string, Pending>,
  key: string,
  tx: Transaction
): Promise<Outcome> {
  const txHash = track(pending, key, tx);
  try {
    const { status, ledger, error } = await submitAndAwait(server, tx);
    pending.delete(key);
    return { status, txHash, ledger, error };
  } catch (err) {
    return { status: "UNKNOWN", txHash, error: err instanceof Error ? err.message : String(err) };
  }
}
