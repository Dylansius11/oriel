import { Address, Contract, nativeToScVal, scValToNative, type rpc } from "@stellar/stellar-sdk";
import type { Result } from "./domain.js";
import type { Refusal } from "./refusals.js";

export type SafeguardsReadServer = Pick<rpc.Server, "simulateTransaction" | "getLatestLedger" | "getLedgerEntries">;
export const testnetSource = { mode: "testnet", source: "testnet" } as const;
export const u64Arg = (value: bigint) => nativeToScVal(value, { type: "u64" });
export const i128Arg = (value: bigint) => nativeToScVal(value, { type: "i128" });
export const addressArg = (value: string) => new Address(value).toScVal();

export function readFailure(reason: "invalid-input" | "rpc-unavailable" | "simulation-failed", message: string) {
  return { ...testnetSource, kind: "failed", stage: "read", reason, message } as const;
}

const guardErrors = ["DepthTooThin", "OutsideNavBand", "NavStale", "SignatureInvalid", "NotAdmin", "InvalidConfig", "PoolNotRegistered", "InvalidAmount"] as const;
const gateErrors = ["NotAdmin", "DelayNotElapsed", "ActionNotFound", "ActionNotPending", "InsufficientSigners", "DuplicateSigner", "UnknownSigner", "EmptyReason", "InvalidConfig", "EmergencyAuthFailed"] as const;

export type SafeguardsRefusal = {
  kind: "known";
  code: number;
  name: typeof guardErrors[number] | typeof gateErrors[number];
  contract: "touchstone-guard" | "issuer-gate";
  humanTitle: string;
  humanHint: string;
};

export function decodeSafeguardsRefusal(code: number): SafeguardsRefusal | null {
  const guard = guardErrors[code - 600];
  const gate = gateErrors[code - 700];
  const name = guard ?? gate;
  if (!name) return null;
  return {
    kind: "known", code, name, contract: guard ? "touchstone-guard" : "issuer-gate", humanTitle: name,
    humanHint: code === 701 ? "Try again after the on-chain execution time." : "Check the Testnet contract's requirements before retrying.",
  };
}

export type SafeguardsResult<T> = Exclude<Result<T, "testnet">, { kind: "refused" }>
  | (Omit<Extract<Result<T, "testnet">, { kind: "refused" }>, "reason"> & { reason: Refusal | SafeguardsRefusal });

export function nameRefusal<T>(result: Result<T, "testnet">): SafeguardsResult<T> {
  if (result.kind !== "refused") return result;
  const reason = decodeSafeguardsRefusal(result.errorNumber);
  return reason ? { ...result, reason } : result;
}

/** Read a named instance storage field. A missing instance is not a missing field. */
export async function readInstanceField<T>(
  server: Pick<SafeguardsReadServer, "getLedgerEntries">, contract: string, field: string, parse: (value: unknown) => T,
): Promise<Result<T, "testnet">> {
  const key = new Contract(contract).getFootprint();
  let result: rpc.Api.GetLedgerEntriesResponse;
  try {
    result = await server.getLedgerEntries(key);
  } catch {
    return readFailure("rpc-unavailable", "Testnet RPC could not read the contract instance.");
  }
  try {
    const data = result.entries[0]?.val;
    if (data?.type !== "contractData" || data.value.val.type !== "scvContractInstance") {
      return readFailure("simulation-failed", "No live contract instance was found on Testnet.");
    }
    const storage = data.value.val.value.storage ?? [];
    const fieldValue = storage.find(({ key }) => {
      const tag = key.type === "scvVec" && key.value?.length === 1 ? key.value[0] : null;
      return tag?.type === "scvSymbol" && tag.value.toString() === field;
    });
    return { ...testnetSource, kind: "success", value: parse(fieldValue ? scValToNative(fieldValue.val) : null) };
  } catch {
    return readFailure("simulation-failed", "Unexpected Testnet contract instance data.");
  }
}

export async function readLedgerTime(server: Pick<SafeguardsReadServer, "getLatestLedger">): Promise<Result<number, "testnet">> {
  let closeTime: string;
  try {
    ({ closeTime } = await server.getLatestLedger());
  } catch {
    return readFailure("rpc-unavailable", "Testnet RPC could not read the latest ledger.");
  }
  const seconds = Number(closeTime);
  return Number.isSafeInteger(seconds) && seconds > 0
    ? { ...testnetSource, kind: "success", value: seconds }
    : readFailure("simulation-failed", "Testnet RPC did not return a valid latest ledger close time.");
}

export async function readSequential<T>(
  read: (id: bigint) => Promise<Result<T | null, "testnet">>,
): Promise<Result<{ id: string; item: T }[], "testnet">> {
  const entries: { id: string; item: T }[] = [];
  const batchSize = 4n;
  for (let start = 1n; ; start += batchSize) {
    const batch = await Promise.all(Array.from({ length: Number(batchSize) }, (_, offset) => read(start + BigInt(offset))));
    for (const [offset, row] of batch.entries()) {
      if (row.kind !== "success") return row;
      if (row.value === null) return { ...testnetSource, kind: "success", value: entries };
      entries.push({ id: (start + BigInt(offset)).toString(), item: row.value });
    }
  }
}
