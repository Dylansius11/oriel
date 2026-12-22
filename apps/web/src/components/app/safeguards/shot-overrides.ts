/** Preview-only fixtures for the `?shot=` screenshots of the contract checks and the Guardian. */
import { CLAWBACK_RECORDED } from "../../../lib/data/safeguards/receipts";
import type {
  ClawbackClock,
  ClawbackSimulateResult,
  Guardian,
  QueuedPayment,
  TouchstoneStatus,
} from "../../../lib/data/safeguards/types";
import { ORIEL_PREVIEW_ENABLED } from "../../../lib/data/wave1-logic";
import type { TouchstoneAnswerState } from "./TouchstoneInstrument";

export const DEV_PREVIEW_NOW = 1_798_000_000;

interface DevShotOverride {
  touchstoneConfig?: TouchstoneStatus;
  touchstoneAnswer?: TouchstoneAnswerState;
  touchstonePoolLabel?: "deep" | "thin";
  touchstoneSpotPrice?: string;
  clawback?: ClawbackClock;
  clawbackSims?: Record<string, ClawbackSimulateResult>;
  guardianWalletConnected?: boolean;
  guardianCanExecuteLive?: boolean;
  guardianHasOpenLoan?: boolean;
  guardianConfig?: Guardian;
  guardianQueue?: ReadonlyArray<QueuedPayment>;
  guardianStepState?: { generatedFingerprint?: string; downloaded?: boolean };
}

export function resolveDevShotOverride(shot: string | null): DevShotOverride | null {
  if (!ORIEL_PREVIEW_ENABLED || !shot) return null;

  const liveTouchstoneConfig: TouchstoneStatus = {
    enabled: true,
    navPrice: "1.0000",
    pools: [
      { id: "DEEP", label: "deep", minDepthUsdc: "100000", maxBandBps: 500 },
      { id: "THIN", label: "thin", minDepthUsdc: "100000", maxBandBps: 500 },
    ],
  };

  const sampleClawbackActions: ClawbackClock = {
    delaySeconds: 86_400,
    tokenAddress: CLAWBACK_RECORDED.demoTokenSac,
    actions: [
      {
        id: "1",
        kind: "Freeze",
        target: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
        amount: 0n,
        reason: "Compliance review requested for demo holder account.",
        proposedAt: DEV_PREVIEW_NOW - 14_400,
        executeAfter: DEV_PREVIEW_NOW + 72_000,
        status: "waiting",
      },
      {
        id: "2",
        kind: "Clawback",
        target: "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ",
        amount: 250_000_000_000n,
        reason: "Court-ordered recovery window elapsed on demo token.",
        proposedAt: DEV_PREVIEW_NOW - 90_000,
        executeAfter: DEV_PREVIEW_NOW - 3_600,
        status: "ready",
      },
      {
        id: "3",
        kind: "Unfreeze",
        target: "GDY66MLGUNONTQ5R4A536MBA6TIFUN7UPRFB5E3MBM2HVUM52DMSKVKU",
        amount: 0n,
        reason: "Review cleared and holder authorization restored.",
        proposedAt: DEV_PREVIEW_NOW - 180_000,
        executeAfter: DEV_PREVIEW_NOW - 93_600,
        status: "executed",
      },
      {
        id: "4",
        kind: "Freeze",
        target: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
        amount: 0n,
        reason: "Superseded announcement withdrawn by demo issuer.",
        proposedAt: DEV_PREVIEW_NOW - 120_000,
        executeAfter: DEV_PREVIEW_NOW - 33_600,
        status: "cancelled",
      },
    ],
  };

  const sampleQueue: ReadonlyArray<QueuedPayment> = [
    {
      id: "11",
      recipient: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
      amount: 120_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW + 2_745,
      status: "waiting",
    },
    {
      id: "10",
      recipient: "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ",
      amount: 75_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW - 600,
      status: "ready",
    },
    {
      id: "9",
      recipient: "GDY66MLGUNONTQ5R4A536MBA6TIFUN7UPRFB5E3MBM2HVUM52DMSKVKU",
      amount: 20_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW - 7_200,
      status: "executed",
    },
    {
      id: "8",
      recipient: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
      amount: 500_000_000_000n,
      executeAfter: DEV_PREVIEW_NOW - 3_600,
      status: "cancelled",
    },
  ];

  switch (shot) {
    case "live-refused-band":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0850",
        touchstoneAnswer: {
          kind: "refused",
          code: 601,
          name: "OutsideNavBand",
          ledger: 6_361_420,
        },
        clawback: sampleClawbackActions,
        clawbackSims: {
          "1": {
            actionId: "1",
            outcome: "refused",
            code: 701,
            name: "DelayNotElapsed",
            ledger: 6_361_421,
            message: "DelayNotElapsed #701",
          },
        },
        guardianWalletConnected: true,
        guardianCanExecuteLive: true,
        guardianHasOpenLoan: false,
        guardianConfig: {
          enabled: true,
          threshold: 50_000_000_000n,
          delaySeconds: 3_600,
          keyFingerprint:
            "sha256:7f2a91c4e08b3d1256a4f1b908c7d3e24567890abcdef1234567890abcdef08b",
        },
        guardianQueue: sampleQueue,
      };
    case "live-accepted":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0050",
        touchstoneAnswer: {
          kind: "accepted",
          navPrice: "1.0000",
          spotPrice: "1.0050",
          deviationBps: 50,
          ledger: 6_361_418,
        },
      };
    case "live-thin-refused":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "thin",
        touchstoneSpotPrice: "1.0025",
        touchstoneAnswer: {
          kind: "refused",
          code: 600,
          name: "DepthTooThin",
          ledger: 6_361_422,
        },
      };
    case "live-rate-limited":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0600",
        touchstoneAnswer: {
          kind: "rate-limited",
          retryAfterSeconds: 24,
        },
      };
    case "live-waiting":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0750",
        touchstoneAnswer: {
          kind: "waiting",
          submittedSpot: "1.0750",
          poolLabel: "deep",
        },
      };
    case "live-failed":
      return {
        touchstoneConfig: liveTouchstoneConfig,
        touchstonePoolLabel: "deep",
        touchstoneSpotPrice: "1.0100",
        touchstoneAnswer: {
          kind: "failed",
          message: "Testnet RPC did not respond in time. Try checking again.",
        },
      };
    case "clawback-empty":
      return {
        clawback: {
          delaySeconds: 86_400,
          tokenAddress: CLAWBACK_RECORDED.demoTokenSac,
          actions: [],
        },
      };
    case "guardian-open-loan":
      return {
        guardianWalletConnected: true,
        guardianCanExecuteLive: true,
        guardianHasOpenLoan: true,
        guardianConfig: { enabled: false },
        guardianQueue: [],
      };
    case "guardian-step2-open":
      return {
        guardianWalletConnected: true,
        guardianCanExecuteLive: true,
        guardianHasOpenLoan: false,
        guardianConfig: { enabled: false },
        guardianQueue: [],
        guardianStepState: {
          generatedFingerprint:
            "sha256:4c812a0f9d3e71b234567890abcdef1234567890abcdef1234567890abcd9d3e",
          downloaded: true,
        },
      };
    default:
      return null;
  }
}
