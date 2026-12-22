import { Address, type rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { Amount7, ContractAddress, LoanId, Result } from "./domain.js";
import { scanEventsNewestFirst } from "./rpc-event-scan.js";
import { defaultServer, manifest } from "./transaction-build.js";

type EventDetails =
  | { kind: "rescue"; loanId: LoanId; paid: Amount7; bufferRemaining: Amount7 }
  | { kind: "allocation"; strategy: ContractAddress; allocated: Amount7; totalAllocated: Amount7 }
  | { kind: "armed" | "disarmed"; buffer: Amount7 };
export type AutopilotEvent = EventDetails & { txHash: string; ledger: number; at: string };
export interface AutopilotActivity {
  events: AutopilotEvent[];
  oldestLedgerSearched: number;
}

const market = manifest.contracts["oriel-market"].contractId;
const source = { mode: "testnet", source: "testnet" } as const;
const amount = z.bigint().nonnegative();
const rescueData = z.tuple([amount, amount]);
const policyData = z.tuple([z.boolean(), z.number().int(), amount, amount, amount]);

function decodeEvent(event: rpc.Api.EventResponse, account: ContractAddress): AutopilotEvent | undefined {
  if (event.type !== "contract" || event.inSuccessfulContractCall === false) return;
  const [tag, subject, owner] = event.topic;
  if (tag?.type !== "scvSymbol") return;
  const contract = event.contractId?.toString();
  const meta = { txHash: event.txHash, ledger: event.ledger, at: event.ledgerClosedAt };
  switch (tag.sym.toString()) {
    case "RescueRepaid": {
      if (contract !== market || event.topic.length !== 3 || subject.type !== "scvU64"
        || owner.type !== "scvAddress" || scValToNative(owner) !== account) return;
      const [paid, bufferRemaining] = rescueData.parse(scValToNative(event.value));
      return { ...meta, kind: "rescue", loanId: subject.u64.toString(), paid, bufferRemaining };
    }
    case "StrategyAllocation": {
      if (contract !== account || event.topic.length !== 2 || subject.type !== "scvAddress") return;
      const strategy: string = scValToNative(subject);
      if (!StrKey.isValidContract(strategy)) return;
      const [allocated, totalAllocated] = rescueData.parse(scValToNative(event.value));
      return { ...meta, kind: "allocation", strategy, allocated, totalAllocated };
    }
    case "RescuePolicySet": {
      if (contract !== account || event.topic.length !== 2 || subject.type !== "scvAddress"
        || !StrKey.isValidEd25519PublicKey(scValToNative(subject))) return;
      const [enabled, , buffer] = policyData.parse(scValToNative(event.value));
      return { ...meta, kind: enabled ? "armed" : "disarmed", buffer };
    }
  }
}

/** Newest first, restricted to successful events in this deployment and within RPC retention. */
export async function getAutopilotActivity(
  account: ContractAddress,
  { limit = 20, server = defaultServer }: { limit?: number; server?: Pick<rpc.Server, "getHealth" | "getEvents"> } = {},
): Promise<Result<AutopilotActivity, "testnet">> {
  if (!StrKey.isValidContract(account) || !Number.isSafeInteger(limit) || limit <= 0) {
    return { ...source, kind: "failed", stage: "read", reason: "invalid-input", message: "Expected a Stellar C-address account and a positive event limit." };
  }
  const symbol = (tag: string) => xdr.ScVal.scvSymbol(tag).toXDR("base64");
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [market], topics: [[symbol("RescueRepaid"), "*", new Address(account).toScVal().toXDR("base64")]] },
    { type: "contract", contractIds: [account], topics: [[symbol("StrategyAllocation"), "*"], [symbol("RescuePolicySet"), "*"]] },
  ];

  try {
    const value = await scanEventsNewestFirst(server, filters, manifest.deploymentLedger, limit, (event) => decodeEvent(event, account));
    return { ...source, kind: "success", value };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { ...source, kind: "failed", stage: "read", reason: "simulation-failed", message: "Testnet RPC returned an unexpected Autopilot event payload." };
    }
    return { ...source, kind: "failed", stage: "read", reason: "rpc-unavailable", message: "Testnet RPC could not read Autopilot events." };
  }
}
