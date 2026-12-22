import type { EarnPositions, Strategy } from "@oriel/sdk/autopilot";
import { ORIEL_PREVIEW_ENABLED } from "../wave1-logic";

type AutopilotModule = typeof import("@oriel/sdk/autopilot");

let autopilotSdkPromise: Promise<AutopilotModule> | null = null;

export function loadAutopilotSdk(): Promise<AutopilotModule> {
  if (!autopilotSdkPromise) {
    autopilotSdkPromise = import("@oriel/sdk/autopilot");
  }
  return autopilotSdkPromise;
}

export async function fetchRankedStrategies(): Promise<Strategy[]> {
  const sdk = await loadAutopilotSdk();
  const res = await sdk.getStrategies();
  if (res.kind !== "success") {
    throw new Error(
      res.kind === "failed"
        ? res.message
        : `${res.reason.humanTitle} (${res.reason.name} #${res.errorNumber})`,
    );
  }
  return res.value;
}

export async function fetchEarnPositions(account: string): Promise<EarnPositions> {
  const sdk = await loadAutopilotSdk();
  const res = await sdk.getEarnPositions(account);
  if (res.kind !== "success") {
    throw new Error(
      res.kind === "failed"
        ? res.message
        : `${res.reason.humanTitle} (${res.reason.name} #${res.errorNumber})`,
    );
  }
  return res.value;
}

const PREVIEW_SAFE_ADDRESS = "CC5L7G3TVG6YATNHPEKDFHH4KD2HW3WEKA3BFEHUJZRFLTGJ5R5576T3";
const PREVIEW_ZENEX_ADDRESS = "CCESJWHI5UVQVMHMIEPUVMH3UFMXNYYP6X6Q3ID2KWAMNSQY6LODWU4O";

export const EARN_PREVIEW_STRATEGIES: ReadonlyArray<Strategy> = [
  {
    id: "zenex-strategy",
    address: PREVIEW_ZENEX_ADDRESS,
    name: "Zenex",
    riskLabel: "Hedge",
    annualBps: 850,
    simulated: true,
  },
  {
    id: "safe-strategy",
    address: PREVIEW_SAFE_ADDRESS,
    name: "Safe",
    riskLabel: "Safe",
    annualBps: 500,
    simulated: true,
  },
];

export interface EarnPreviewSnapshot {
  strategies: ReadonlyArray<Strategy>;
  strategiesError: string | null;
  earn: EarnPositions | null;
  positionsError: string | null;
  hasOpenLoan?: boolean;
  protectArmed: boolean | null;
  walletConnected: boolean;
  canExecuteLive: boolean;
  postFullExitStrategy: string | null;
  initialRiskMode?: "safe-only" | "allow-higher-risk";
  initialLimitInput?: string;
}

/**
 * Preview state catalog strictly gated behind ORIEL_PREVIEW_ENABLED (NEXT_PUBLIC_ORIEL_PREVIEW === "1").
 * Uses verified testnet strategy addresses and Carol's observed testnet rates/dust scale.
 */
export function resolveEarnPreviewSnapshot(previewState: string | null): EarnPreviewSnapshot | null {
  if (!ORIEL_PREVIEW_ENABLED || !previewState) return null;
  return buildEarnPreviewFixture(previewState);
}

/**
 * Pure preview fixture factory for visual verification harnesses and unit tests.
 * Never called in EarnRouterPanel unless ORIEL_PREVIEW_ENABLED is true.
 */
export function buildEarnPreviewFixture(previewState: string): EarnPreviewSnapshot | null {
  switch (previewState) {
    case "earn-ready":
      return {
        strategies: EARN_PREVIEW_STRATEGIES,
        strategiesError: null,
        earn: {
          idleUsdc: 300_375_018_463n,
          positions: [],
        },
        positionsError: null,
        hasOpenLoan: false,
        protectArmed: true,
        walletConnected: true,
        canExecuteLive: true,
        postFullExitStrategy: null,
        initialRiskMode: "safe-only",
        initialLimitInput: "10000",
      };
    case "earn-higher-risk":
      return {
        strategies: EARN_PREVIEW_STRATEGIES,
        strategiesError: null,
        earn: {
          idleUsdc: 185_000_000_000n,
          positions: [
            {
              strategy: PREVIEW_SAFE_ADDRESS,
              cap: 250_000_000_000n,
              allocated: 100_000_000_000n,
              value: 100_420_000_000n,
            },
            {
              strategy: PREVIEW_ZENEX_ADDRESS,
              cap: 250_000_000_000n,
              allocated: 150_000_000_000n,
              value: 151_125_000_000n,
            },
          ],
        },
        positionsError: null,
        hasOpenLoan: false,
        protectArmed: true,
        walletConnected: true,
        canExecuteLive: true,
        postFullExitStrategy: null,
        initialRiskMode: "allow-higher-risk",
        initialLimitInput: "30000",
      };
    case "earn-loan-locked":
      return {
        strategies: EARN_PREVIEW_STRATEGIES,
        strategiesError: null,
        earn: {
          idleUsdc: 120_000_000_000n,
          positions: [
            {
              strategy: PREVIEW_SAFE_ADDRESS,
              cap: 200_000_000_000n,
              allocated: 80_000_000_000n,
              value: 80_190_000_000n,
            },
          ],
        },
        positionsError: null,
        hasOpenLoan: true,
        protectArmed: true,
        walletConnected: true,
        canExecuteLive: true,
        postFullExitStrategy: null,
      };
    case "earn-dust-remainder":
      return {
        strategies: EARN_PREVIEW_STRATEGIES,
        strategiesError: null,
        earn: {
          idleUsdc: 300_375_018_463n,
          positions: [
            {
              strategy: PREVIEW_SAFE_ADDRESS,
              cap: 1_000_000_000_000n,
              allocated: 100_000_000_000n,
              value: 396n,
            },
            {
              strategy: PREVIEW_ZENEX_ADDRESS,
              cap: 500_000_000_000n,
              allocated: 300_000_000_000n,
              value: 673n,
            },
          ],
        },
        positionsError: null,
        hasOpenLoan: false,
        protectArmed: false,
        walletConnected: true,
        canExecuteLive: true,
        postFullExitStrategy: PREVIEW_ZENEX_ADDRESS,
      };
    case "earn-read-error":
      return {
        strategies: EARN_PREVIEW_STRATEGIES,
        strategiesError: null,
        earn: null,
        positionsError: "Testnet RPC did not return the account ledger entries.",
        hasOpenLoan: false,
        protectArmed: null,
        walletConnected: true,
        canExecuteLive: true,
        postFullExitStrategy: null,
      };
    default:
      return null;
  }
}
