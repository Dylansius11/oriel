import type { WalletSession } from "@oriel/sdk";
import type { OwnerCallBuildResult } from "@oriel/sdk/owner-call";
import type {
  ClawbackClock,
  Guardian,
  GuardianKey,
  GuardianKeyImportFailure,
  QueuedPayment,
  SafeguardsResult,
  TouchstoneInput,
  TouchstoneResult,
  TouchstoneStatus,
} from "@oriel/sdk/safeguards";
import type { ClawbackSimulateResult, SafeguardActionRequest } from "./types";

type SafeguardsModule = typeof import("@oriel/sdk/safeguards");

let sdkModulePromise: Promise<SafeguardsModule> | null = null;

/**
 * Dynamically loads @oriel/sdk/safeguards so @noble/post-quantum and @stellar/stellar-sdk
 * stay cleanly code-split out of unrelated routes.
 */
export function loadSafeguardsSdk(): Promise<SafeguardsModule> {
  if (!sdkModulePromise) {
    sdkModulePromise = import("@oriel/sdk/safeguards");
  }
  return sdkModulePromise;
}

export async function readClawbackClock(): Promise<SafeguardsResult<ClawbackClock>> {
  const sdk = await loadSafeguardsSdk();
  return sdk.getClawbackClock();
}

export async function runClawbackExecuteSimulation(id: string): Promise<ClawbackSimulateResult> {
  const sdk = await loadSafeguardsSdk();
  const res = await sdk.simulateClawbackExecute(id);
  if (res.kind === "success") {
    return {
      actionId: id,
      outcome: "ready",
      ledger: res.value.ledger,
      message: "Simulation passed. The waiting window has ended and this action can execute.",
    };
  }
  if (res.kind === "refused") {
    return {
      actionId: id,
      outcome: "refused",
      code: res.errorNumber,
      name: res.reason.name,
      message: res.reason.humanHint,
    };
  }
  return {
    actionId: id,
    outcome: "failed",
    message: res.message,
  };
}

export async function readGuardianConfig(account: string): Promise<SafeguardsResult<Guardian>> {
  const sdk = await loadSafeguardsSdk();
  return sdk.getGuardian(account);
}

export async function readQueuedPayments(account: string): Promise<SafeguardsResult<QueuedPayment[]>> {
  const sdk = await loadSafeguardsSdk();
  return sdk.getQueuedPayments(account);
}

export async function createBrowserGuardianKey(): Promise<GuardianKey> {
  const sdk = await loadSafeguardsSdk();
  return sdk.createGuardianKey();
}

export async function exportBrowserGuardianKey(key: GuardianKey): Promise<string> {
  const sdk = await loadSafeguardsSdk();
  return sdk.exportGuardianKey(key);
}

export async function importBrowserGuardianKey(
  text: string,
): Promise<GuardianKey | GuardianKeyImportFailure> {
  const sdk = await loadSafeguardsSdk();
  return sdk.importGuardianKey(text);
}

export async function dispatchSafeguardBuild(
  session: WalletSession,
  request: SafeguardActionRequest,
): Promise<OwnerCallBuildResult> {
  const sdk = await loadSafeguardsSdk();
  switch (request.kind) {
    case "set_guardian":
      return sdk.buildSetGuardian(session, {
        publicKey: request.publicKey,
        threshold: request.threshold,
        delaySeconds: request.delaySeconds,
      });
    case "clear_guardian":
      return sdk.buildClearGuardian(session);
    case "queue_payment":
      return sdk.buildQueuePayment(session, {
        to: request.to,
        amount: request.amount,
      });
    case "cancel_payment":
      return sdk.buildCancelPayment(session, {
        account: request.account,
        id: request.id,
        guardianKey: request.guardianKey,
      });
    case "execute_payment":
      return sdk.buildExecutePayment(session, {
        account: request.account,
        id: request.id,
      });
  }
}

/**
 * Fetches GET /api/touchstone. Never fabricates live availability when disabled or unreachable.
 */
export async function fetchTouchstoneConfig(): Promise<TouchstoneStatus> {
  try {
    const res = await fetch("/api/touchstone", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = (await res.json()) as Partial<TouchstoneStatus>;
      if (typeof data.enabled === "boolean") {
        return data as TouchstoneStatus;
      }
    }
    return {
      enabled: false,
      reason: `Touchstone route returned HTTP ${res.status}. Showing recorded receipts.`,
    };
  } catch {
    return {
      enabled: false,
      reason: "Could not reach /api/touchstone. Showing recorded receipts.",
    };
  }
}

/**
 * Sends POST /api/touchstone on slider release. Never computes an answer in the browser.
 */
export async function postTouchstoneCheck(body: TouchstoneInput): Promise<TouchstoneResult> {
  try {
    const res = await fetch("/api/touchstone", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });

    if (res.status === 429) {
      const retryHeader = Number(res.headers.get("retry-after") ?? "15");
      try {
        const json = (await res.json()) as Partial<TouchstoneResult>;
        if (json.kind === "rate-limited" && typeof json.retryAfterSeconds === "number") {
          return { kind: "rate-limited", retryAfterSeconds: json.retryAfterSeconds };
        }
      } catch {
        // Fallback to Retry-After header
      }
      return {
        kind: "rate-limited",
        retryAfterSeconds: Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 15,
      };
    }

    const data = (await res.json()) as TouchstoneResult;
    return data;
  } catch {
    return {
      kind: "failed",
      message: "Network error while checking the quote on Stellar testnet.",
    };
  }
}
