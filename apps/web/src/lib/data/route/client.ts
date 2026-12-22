import type { Result, WalletSession } from "@oriel/sdk";
import type { OwnerCallBuildResult } from "@oriel/sdk/owner-call";
import type {
  PayeeRule,
  RouteEvent,
  RoutePaymentCheck,
  RouteState,
} from "@oriel/sdk/route";
import { V03_MANIFEST } from "../v03-proofs";
import type { RouteActionRequest, TestPayee } from "./types";

type RouteModule = typeof import("@oriel/sdk/route");

let routeSdkPromise: Promise<RouteModule> | null = null;

/**
 * Dynamically imports @oriel/sdk/route so @stellar/stellar-sdk stays code-split.
 */
export function loadRouteSdk(): Promise<RouteModule> {
  if (!routeSdkPromise) {
    routeSdkPromise = import("@oriel/sdk/route");
  }
  return routeSdkPromise;
}

export const UNLISTED_FALLBACK_ADDRESS = V03_MANIFEST.roles.lookalikeIssuer;

export async function getTestPayees(): Promise<readonly TestPayee[]> {
  const sdk = await loadRouteSdk();
  return sdk.TEST_PAYEES;
}

export async function readRouteState(owner: string): Promise<Result<RouteState, "testnet">> {
  const sdk = await loadRouteSdk();
  return sdk.getRoute(owner);
}

export async function readPayeeRules(
  route: string,
  payees: string[],
): Promise<Result<PayeeRule[], "testnet">> {
  const sdk = await loadRouteSdk();
  return sdk.getPayeeRules(route, payees);
}

export async function readRouteActivity(
  route: string,
): Promise<Result<RouteEvent[], "testnet">> {
  const sdk = await loadRouteSdk();
  return sdk.getRouteActivity(route);
}

export async function simulateRoutePayment(
  owner: string,
  input: { to: string; amount: string },
): Promise<RoutePaymentCheck> {
  const sdk = await loadRouteSdk();
  return sdk.checkRoutePayment(owner, input);
}

export async function dispatchRouteBuild(
  session: WalletSession,
  request: RouteActionRequest,
): Promise<OwnerCallBuildResult> {
  const sdk = await loadRouteSdk();
  switch (request.kind) {
    case "create_route":
      return sdk.buildCreateRoute(session);
    case "set_payee":
      return sdk.buildSetPayee(session, {
        payee: request.payee,
        cap: request.cap,
        expiresAt: request.expiresAt,
      });
    case "remove_payee":
      return sdk.buildRemovePayee(session, { payee: request.payee });
    case "set_auto_repay":
      return sdk.buildSetAutoRepay(session, {
        loanId: request.loanId,
        sweepBps: request.sweepBps,
      });
    case "send_to_route":
      return sdk.buildSendToRoute(session, { amount: request.amount });
    case "route_pay":
      return sdk.buildRoutePayment(session, {
        to: request.to,
        amount: request.amount,
      });
    case "route_sweep":
      return sdk.buildSweep(session);
  }
}

