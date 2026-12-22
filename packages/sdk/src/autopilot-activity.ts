import { Address, type rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { Amount7, ContractAddress, LoanId, Result } from "./domain.js";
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
const ledgerRange = 10_000;
const pageSize = 100;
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
    const health = await server.getHealth();
    let oldestAvailable = Math.max(health.oldestLedger, manifest.deploymentLedger);
    let oldestLedgerSearched = Math.min(oldestAvailable, health.latestLedger);
    const events: AutopilotEvent[] = [];
    scan: for (let end = health.latestLedger + 1; end > oldestAvailable && events.length < limit;) {
      let start = Math.max(oldestAvailable, end - ledgerRange);
      const window: AutopilotEvent[] = [];
      let cursor: string | undefined;
      while (true) {
        let page: rpc.Api.GetEventsResponse;
        try {
          page = await server.getEvents(cursor
            ? { filters, limit: pageSize, cursor }
            : { filters, limit: pageSize, startLedger: start, endLedger: end });
        } catch (error) {
          // The retention floor can advance between getHealth and the oldest range request.
          if (cursor || start !== oldestAvailable) throw error;
          const current = await server.getHealth();
          if (current.oldestLedger <= start) throw error;
          start = oldestAvailable = current.oldestLedger;
          if (start >= end) break scan;
          page = await server.getEvents({ filters, limit: pageSize, startLedger: start, endLedger: end });
        }
        oldestAvailable = Math.max(oldestAvailable, page.oldestLedger);
        let pastWindow = false;
        for (const event of page.events) {
          if (event.ledger >= end) {
            pastWindow = true;
            break;
          }
          if (event.ledger < start) continue;
          const decoded = decodeEvent(event, account);
          if (decoded) window.push(decoded);
        }
        const excess = window.length - (limit - events.length);
        if (excess > 0) window.splice(0, excess);
        if (pastWindow || page.events.length < pageSize) break;
        if (!page.cursor || page.cursor === cursor) throw new Error("Testnet RPC event pagination did not advance.");
        cursor = page.cursor;
      }
      for (let i = window.length - 1; i >= 0; i--) events.push(window[i]);
      oldestLedgerSearched = start;
      end = start;
    }
    return { ...source, kind: "success", value: { events, oldestLedgerSearched } };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { ...source, kind: "failed", stage: "read", reason: "simulation-failed", message: "Testnet RPC returned an unexpected Autopilot event payload." };
    }
    return { ...source, kind: "failed", stage: "read", reason: "rpc-unavailable", message: "Testnet RPC could not read Autopilot events." };
  }
}
