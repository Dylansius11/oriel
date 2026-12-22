import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { Contract, hash, StrKey, xdr } from "@stellar/stellar-sdk";
import { z } from "zod";
import { parseAmount7 } from "./amounts.js";
import type { Result, WalletSession } from "./domain.js";
import { buildOwnerCall, type OwnerCall } from "./owner-call.js";
import { ledgerSeconds, timedStatus, type TimedStatus } from "./safeguards-clock.js";
import { addressArg, i128Arg, readFailure, readInstanceField, readLedgerTime, readSequential, testnetSource, u64Arg, type SafeguardsReadServer } from "./safeguards-rpc.js";
import { createTestnetReader, loanIdArg } from "./testnet.js";
import { actionReadFailure, checkBuildSession, defaultServer, invalidBuild, manifest, prepareWalletAction, type OwnerCallBuildOptions, type OwnerCallBuildResult } from "./transaction-build.js";

const publicKeyBytes = 1312;
const secretKeyBytes = 2560;
const signatureBytes = 2420;
const keyAlgorithm = "ML-DSA-44";
const keyVersion = 1;
const emptyContext = new Uint8Array(0);
const networkId = hash(new TextEncoder().encode(manifest.networkPassphrase));
const maxAmount = 1_000_000_000_000_000_000n;
const guardianSchema = z.object({ public_key: z.instanceof(Uint8Array).refine((bytes) => bytes.length === publicKeyBytes), threshold: z.bigint(), delay_secs: ledgerSeconds }).nullable();
const queueSchema = z.object({
  recipient: z.string(), amount: z.bigint(), execute_after: ledgerSeconds,
  status: z.tuple([z.enum(["Pending", "Executed", "Cancelled"])]),
}).nullable();

export type Guardian = { enabled: false } | { enabled: true; threshold: bigint; delaySeconds: number; keyFingerprint: string };
export interface QueuedPayment {
  id: string;
  recipient: string;
  amount: bigint;
  executeAfter: number;
  status: TimedStatus;
}

export interface GuardianKey {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
  fingerprint: string;
}

export type GuardianKeyImportFailure = { kind: "failed"; reason: "invalid-guardian-key"; message: string };

function fingerprint(publicKey: Uint8Array): string {
  return `sha256:${Array.from(hash(publicKey), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/** Generate locally in the browser. Only the public key belongs in the set call. */
export function createGuardianKey(): GuardianKey {
  const { publicKey, secretKey } = ml_dsa44.keygen();
  return { publicKey, secretKey, fingerprint: fingerprint(publicKey) };
}

function encodeKeyBytes(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

/** This plaintext file contains the private key. Download it locally; do not upload it. */
export function exportGuardianKey(key: GuardianKey): string {
  return JSON.stringify({ version: keyVersion, algorithm: keyAlgorithm, publicKey: encodeKeyBytes(key.publicKey), secretKey: encodeKeyBytes(key.secretKey) });
}

function decodeKeyBytes(value: unknown, length: number): Uint8Array {
  if (typeof value !== "string" || value.length !== 4 * Math.ceil(length / 3)) throw new TypeError();
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  if (bytes.length !== length || encodeKeyBytes(bytes) !== value) throw new TypeError();
  return bytes;
}

export function importGuardianKey(text: string): GuardianKey | GuardianKeyImportFailure {
  try {
    if (text.length > 8192) throw new TypeError();
    const data = JSON.parse(text);
    if (data?.version !== keyVersion || data?.algorithm !== keyAlgorithm) throw new TypeError();
    const publicKey = decodeKeyBytes(data.publicKey, publicKeyBytes);
    const secretKey = decodeKeyBytes(data.secretKey, secretKeyBytes);
    const derived = ml_dsa44.getPublicKey(secretKey);
    if (!derived.every((byte, index) => byte === publicKey[index])) throw new TypeError();
    return { publicKey, secretKey, fingerprint: fingerprint(publicKey) };
  } catch {
    return { kind: "failed", reason: "invalid-guardian-key", message: "The file is not a valid version 1 ML-DSA-44 guardian key." };
  }
}

export function getGuardian(account: string, { server = defaultServer }: { server?: Pick<SafeguardsReadServer, "getLedgerEntries"> } = {}): Promise<Result<Guardian, "testnet">> {
  if (!StrKey.isValidContract(account)) return Promise.resolve(readFailure("invalid-input", "Expected a Stellar C-address account."));
  return readInstanceField(server, account, "Guardian", (value): Guardian => {
    const config = guardianSchema.parse(value);
    return config ? { enabled: true, threshold: config.threshold, delaySeconds: config.delay_secs, keyFingerprint: fingerprint(config.public_key) } : { enabled: false };
  });
}

function readQueue(server: Pick<SafeguardsReadServer, "simulateTransaction">, account: string) {
  const read = createTestnetReader(manifest, server);
  return (id: bigint) => read(account, "queued_payment", [u64Arg(id)], queueSchema, (value) => value);
}

export async function getQueuedPayments(account: string, { server = defaultServer }: { server?: Pick<SafeguardsReadServer, "simulateTransaction" | "getLatestLedger"> } = {}): Promise<Result<QueuedPayment[], "testnet">> {
  if (!StrKey.isValidContract(account)) return readFailure("invalid-input", "Expected a Stellar C-address account.");
  const rows = await readSequential(readQueue(server, account));
  if (rows.kind !== "success") return rows;
  const now = await readLedgerTime(server);
  if (now.kind !== "success") return now;
  return { ...testnetSource, kind: "success", value: rows.value.map(({ id, item }) => ({
    id, recipient: item.recipient, amount: item.amount, executeAfter: item.execute_after,
    status: timedStatus(item.status[0], now.value, item.execute_after),
  })) };
}

/** The contract signs ScVal XDR, not a transaction digest or an XDR hash. */
export function buildGuardianCancelMessage(account: string, id: bigint, item: { recipient: string; amount: bigint; executeAfter: bigint }): Uint8Array {
  return xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("ORIEL_CANCEL_V0"), xdr.ScVal.scvBytes(networkId), addressArg(account), u64Arg(id),
    addressArg(item.recipient), i128Arg(item.amount), u64Arg(item.executeAfter),
  ]).toXDR();
}

function paymentAmount(input: string | bigint): bigint {
  const amount = typeof input === "bigint" ? input : parseAmount7(input);
  if (amount <= 0n || amount > maxAmount) throw new RangeError();
  return amount;
}

export async function buildSetGuardian(session: WalletSession, input: { publicKey: Uint8Array; threshold: string | bigint; delaySeconds: number }, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  if (input.publicKey.length !== publicKeyBytes || !Number.isSafeInteger(input.delaySeconds) || input.delaySeconds <= 0) {
    return invalidBuild("Expected a 1,312 byte ML-DSA-44 public key and a positive delay in seconds.");
  }
  let threshold: bigint;
  try { threshold = paymentAmount(input.threshold); } catch { return invalidBuild("Expected a positive USDC threshold within contract limits."); }
  // The generated binding calls these bytes Buffer; the shared ABI encoder accepts Uint8Array.
  const public_key = input.publicKey as Extract<OwnerCall, { tag: "SetGuardian" }>["values"][0]["public_key"];
  return buildOwnerCall(session, { tag: "SetGuardian", values: [{ public_key, threshold, delay_secs: BigInt(input.delaySeconds) }] }, options);
}

export function buildClearGuardian(session: WalletSession, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  return buildOwnerCall(session, { tag: "ClearGuardian", values: undefined }, options);
}

export async function buildQueuePayment(session: WalletSession, input: { to: string; amount: string | bigint }, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  let amount: bigint;
  try { amount = paymentAmount(input.amount); } catch { return invalidBuild("Expected a positive USDC payment within contract limits."); }
  return buildOwnerCall(session, { tag: "QueuePayment", values: [input.to, amount] }, options);
}

type PaymentTarget = { account: string; id: string | bigint };

export async function buildCancelPayment(session: WalletSession, input: PaymentTarget & { guardianKey: GuardianKey }, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  const { account, guardianKey } = input;
  const id = loanIdArg(input.id);
  if (!StrKey.isValidContract(account) || id === null) return invalidBuild("Expected a Stellar C-address and a positive u64 payment ID.");
  if (guardianKey.publicKey.length !== publicKeyBytes || guardianKey.secretKey.length !== secretKeyBytes) return invalidBuild("Expected a valid ML-DSA-44 guardian key.");
  const read = await readQueue(options?.server ?? defaultServer, account)(id);
  if (read.kind !== "success") return actionReadFailure(read);
  if (!read.value) return invalidBuild("No queued payment exists for this ID.");
  let signature: Uint8Array;
  try {
    const { recipient, amount, execute_after } = read.value;
    const message = buildGuardianCancelMessage(account, id, { recipient, amount, executeAfter: BigInt(execute_after) });
    signature = ml_dsa44.sign(message, guardianKey.secretKey, { context: emptyContext });
  } catch {
    return invalidBuild("The guardian key could not sign this payment cancellation.");
  }
  if (signature.length !== signatureBytes) return invalidBuild("The guardian key returned an invalid signature length.");
  const operation = new Contract(account).call("cancel_payment", u64Arg(id), xdr.ScVal.scvBytes(signature));
  return prepareWalletAction(session, account, { operation, authMode: "fee-only" }, options);
}

export async function buildExecutePayment(session: WalletSession, input: PaymentTarget, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  const id = loanIdArg(input.id);
  if (!StrKey.isValidContract(input.account) || id === null) return invalidBuild("Expected a Stellar C-address and a positive u64 payment ID.");
  const operation = new Contract(input.account).call("execute_payment", u64Arg(id));
  return prepareWalletAction(session, input.account, { operation, authMode: "fee-only" }, options);
}
