import type { Autopilot } from "@oriel/sdk";
import type { AutopilotActivity } from "@oriel/sdk/autopilot";
import {
  DEFAULT_PROTECT_WARNING_BPS,
  PROTECT_HELPER_ADDRESS,
  USDC_UNIT,
} from "../../../lib/data/autopilot/protect-logic";
import { V03_RECEIPTS } from "../../../lib/data/v03-proofs";

export type ProtectPreviewMode =
  | "sim-healthy"
  | "sim-warning"
  | "sim-foreclose"
  | "sim-deep"
  | "arm-ready"
  | "arm-shortfall"
  | "loan-unarmed"
  | "armed-unlocked"
  | "armed-locked";

const VALID_MODES: ReadonlyArray<ProtectPreviewMode> = [
  "sim-healthy",
  "sim-warning",
  "sim-foreclose",
  "sim-deep",
  "arm-ready",
  "arm-shortfall",
  "loan-unarmed",
  "armed-unlocked",
  "armed-locked",
];

export interface ProtectPreviewState {
  mode: ProtectPreviewMode;
  policy: Autopilot | null;
  accountUsdc: bigint;
  hasOpenLoan: boolean;
  initialNav: bigint | null;
  activity: AutopilotActivity;
  initialBufferOverride?: string;
  initialPerCallOverride?: string;
  initialDailyCapOverride?: string;
}

const ARMED_POLICY: Autopilot = {
  enabled: true,
  helper: PROTECT_HELPER_ADDRESS,
  warningBps: DEFAULT_PROTECT_WARNING_BPS,
  buffer: 4_000n * USDC_UNIT,
  perCall: 2_000n * USDC_UNIT,
  dailyCap: 4_000n * USDC_UNIT,
  daySpent: 0n,
};

const EMPTY_ACTIVITY: AutopilotActivity = {
  events: [],
  oldestLedgerSearched: 6349309,
};

const SAMPLE_ACTIVITY: AutopilotActivity = {
  oldestLedgerSearched: 6349309,
  events: [
    {
      kind: "armed",
      buffer: 4_000n * USDC_UNIT,
      txHash: V03_RECEIPTS.founderSetup.deployTx,
      ledger: 6349565,
      at: "2026-12-20T12:48:10Z",
    },
  ],
};

export function parseProtectPreviewMode(raw: string | null): ProtectPreviewMode | null {
  if (!raw) return null;
  return VALID_MODES.includes(raw as ProtectPreviewMode) ? (raw as ProtectPreviewMode) : null;
}

/**
 * Deterministic preview snapshots for ?autopilot=... screenshots.
 * Only called when ORIEL_PREVIEW_ENABLED is true.
 */
export function resolveProtectPreviewState(raw: string | null): ProtectPreviewState | null {
  const mode = parseProtectPreviewMode(raw);
  if (!mode) return null;

  switch (mode) {
    case "sim-healthy":
      return {
        mode,
        policy: ARMED_POLICY,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: true,
        initialNav: 10_000_000n,
        activity: EMPTY_ACTIVITY,
      };
    case "sim-warning":
      return {
        mode,
        policy: ARMED_POLICY,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: true,
        initialNav: 8_600_000n,
        activity: SAMPLE_ACTIVITY,
      };
    case "sim-foreclose":
      return {
        mode,
        policy: ARMED_POLICY,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: true,
        initialNav: 8_180_000n,
        activity: SAMPLE_ACTIVITY,
      };
    case "sim-deep":
      return {
        mode,
        policy: ARMED_POLICY,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: true,
        initialNav: 7_700_000n,
        activity: SAMPLE_ACTIVITY,
      };
    case "arm-ready":
      return {
        mode,
        policy: null,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: false,
        initialNav: 8_180_000n,
        activity: EMPTY_ACTIVITY,
      };
    case "arm-shortfall":
      return {
        mode,
        policy: null,
        accountUsdc: 1_250n * USDC_UNIT,
        hasOpenLoan: false,
        initialNav: 10_000_000n,
        activity: EMPTY_ACTIVITY,
        initialBufferOverride: "4000",
        initialPerCallOverride: "2000",
        initialDailyCapOverride: "4000",
      };
    case "loan-unarmed":
      return {
        mode,
        policy: null,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: true,
        initialNav: 8_180_000n,
        activity: EMPTY_ACTIVITY,
      };
    case "armed-unlocked":
      return {
        mode,
        policy: ARMED_POLICY,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: false,
        initialNav: 10_000_000n,
        activity: SAMPLE_ACTIVITY,
      };
    case "armed-locked":
      return {
        mode,
        policy: ARMED_POLICY,
        accountUsdc: 6_000n * USDC_UNIT,
        hasOpenLoan: true,
        initialNav: 8_180_000n,
        activity: SAMPLE_ACTIVITY,
      };
  }
}
