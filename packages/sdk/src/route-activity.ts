import { scValToNative, StrKey, xdr, type rpc } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { Result } from "./domain.js";
import { type EventScanServer, scanEventsNewestFirst } from "./rpc-event-scan.js";
import { ledgerSeconds } from "./safeguards-clock.js";
import { readFailure, testnetSource } from "./safeguards-rpc.js";
import { defaultServer, manifest } from "./transaction-build.js";

export type RouteEvent = { txHash: string; ledger: number; at: string } & (
  /** A cap of 0 means the payee was removed. */
  | { kind: "limit-set"; payee: string; cap: bigint; expiresAt: number }
  | { kind: "paid"; payee: string; amount: bigint; totalSpent: bigint }
  | { kind: "swept"; loanId: bigint; inflow: bigint; swept: bigint });

const amount = z.bigint().nonnegative();
const limitData = z.tuple([amount, ledgerSeconds]);
const paidData = z.tuple([amount, amount]);
const sweptData = z.tuple([z.bigint(), amount]);

function decodeEvent(event: rpc.Api.EventResponse, route: string): RouteEvent | undefined {
  if (event.type !== "contract" || event.inSuccessfulContractCall === false || event.contractId?.toString() !== route
    || event.topic.length !== 2) return;
  const [tag, subject] = event.topic;
  if (tag.type !== "scvSymbol") return;
  const meta = { txHash: event.txHash, ledger: event.ledger, at: event.ledgerClosedAt };
  switch (tag.sym.toString()) {
    case "PayeeLimitSet": {
      const [cap, expiresAt] = limitData.parse(scValToNative(event.value));
      return { ...meta, kind: "limit-set", payee: z.string().parse(scValToNative(subject)), cap, expiresAt };
    }
    case "RoutePaid": {
      const [paid, totalSpent] = paidData.parse(scValToNative(event.value));
      return { ...meta, kind: "paid", payee: z.string().parse(scValToNative(subject)), amount: paid, totalSpent };
    }
    case "AutoRepaySwept": {
      const [inflow, swept] = sweptData.parse(scValToNative(event.value));
      return { ...meta, kind: "swept", loanId: amount.parse(scValToNative(subject)), inflow, swept };
    }
  }
}

/** Newest first, successful Route events within RPC retention. */
export async function getRouteActivity(
  route: string,
  { limit = 100, server = defaultServer }: { limit?: number; server?: EventScanServer } = {},
): Promise<Result<RouteEvent[], "testnet">> {
  if (!StrKey.isValidContract(route) || !Number.isSafeInteger(limit) || limit <= 0) {
    return readFailure("invalid-input", "Expected a Route C-address and a positive event limit.");
  }
  const symbol = (tag: string) => xdr.ScVal.scvSymbol(tag).toXDR("base64");
  const filters: rpc.Api.EventFilter[] = [{
    type: "contract", contractIds: [route],
    topics: [[symbol("PayeeLimitSet"), "*"], [symbol("RoutePaid"), "*"], [symbol("AutoRepaySwept"), "*"]],
  }];
  try {
    const { events } = await scanEventsNewestFirst(server, filters, manifest.deploymentLedger, limit, (event) => decodeEvent(event, route));
    return { ...testnetSource, kind: "success", value: events };
  } catch (error) {
    return error instanceof z.ZodError
      ? readFailure("simulation-failed", "Testnet RPC returned an unexpected Route event payload.")
      : readFailure("rpc-unavailable", "Testnet RPC could not read Route events.");
  }
}
