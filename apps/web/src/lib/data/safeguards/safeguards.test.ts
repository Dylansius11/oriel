import type { WalletSession } from "@oriel/sdk";
import type {
  OwnerCallBuildResult,
  OwnerCallSignResult,
  OwnerCallSubmitResult,
  PreparedOwnerCall,
} from "@oriel/sdk/owner-call";
import {
  createGuardianKey,
  exportGuardianKey,
  importGuardianKey,
} from "@oriel/sdk/safeguards";
import { describe, expect, it, vi } from "vitest";
import {
  canRemoveGuardianRule,
  canUnlockGuardianStep2,
  classifyGuardianPayment,
  computeChainCountdown,
  computeTouchstoneScale,
  decodeClawbackRefusal,
  decodeTouchstoneRefusal,
  deriveClawbackStatus,
  deriveQueuedPaymentStatus,
  formatDelayDuration,
  formatFingerprintShort,
  resolveQueueDisplayState,
  resolveTouchstoneMode,
  SafeguardCallController,
  TouchstoneReleaseGate,
  wipeGuardianKey,
} from "./logic";
import { CLAWBACK_RECORDED, OTHER_SAFEGUARD_PROOFS, TOUCHSTONE_RECORDED } from "./receipts";
import type { GuardianKey } from "./types";

const OWNER = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const ACCOUNT = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";

const SESSION: WalletSession = {
  owner: OWNER,
  walletId: "varial",
  networkPassphrase: "Test SDF Network ; September 2015",
};

function mockPrepared(overrides: Partial<PreparedOwnerCall> = {}): PreparedOwnerCall {
  return {
    kind: "ready",
    unsignedXdr: "AAAA_SAFEGUARD_MOCK",
    account: ACCOUNT,
    result: null,
    simulatedLedger: 6_361_500,
    estimate: {
      totalFee: 32_000n,
      minResourceFee: 31_900n,
      instructions: 1_100_000,
      diskReadBytes: 2_100,
      writeBytes: 700,
    },
    ...overrides,
  };
}

describe("Safeguards: countdown from chain executeAfter timestamp", () => {
  it("computes remaining time strictly from executeAfter minus chain/current unix time", () => {
    const executeAfter = 1_800_086_400;
    const nowStart = 1_800_000_000;
    const first = computeChainCountdown(executeAfter, nowStart);
    expect(first.remainingSeconds).toBe(86_400);
    expect(first.isReady).toBe(false);
    expect(first.formatted).toBe("1d 00:00:00");

    const later = computeChainCountdown(executeAfter, nowStart + 36_000);
    expect(later.remainingSeconds).toBe(50_400);
    expect(later.formatted).toBe("14:00:00");

    const nearEnd = computeChainCountdown(executeAfter, executeAfter - 45);
    expect(nearEnd.formatted).toBe("00:00:45");
    expect(nearEnd.isReady).toBe(false);
  });

  it("clamps at zero and marks ready once current time reaches or passes executeAfter", () => {
    const executeAfter = 1_800_000_000;
    expect(computeChainCountdown(executeAfter, executeAfter)).toEqual({
      remainingSeconds: 0,
      isReady: true,
      formatted: "00:00:00",
    });
    expect(computeChainCountdown(executeAfter, executeAfter + 120)).toEqual({
      remainingSeconds: 0,
      isReady: true,
      formatted: "00:00:00",
    });
  });

  it("formats human delay durations and sha256 fingerprints cleanly", () => {
    expect(formatDelayDuration(900)).toBe("15 minutes");
    expect(formatDelayDuration(3_600)).toBe("1 hour");
    expect(formatDelayDuration(21_600)).toBe("6 hours");
    expect(formatDelayDuration(86_400)).toBe("24 hours");
    expect(
      formatFingerprintShort(
        "sha256:7f2a91c4e08b3d1256a4f1b908c7d3e24567890abcdef1234567890abcdef08b",
      ),
    ).toBe("sha256:7f2a91c4...def08b");
  });
});

describe("Safeguards: Touchstone recorded mode never looks live", () => {
  it("stays in recorded mode when route is disabled, unreachable, or missing pools", () => {
    const disabled = resolveTouchstoneMode({
      enabled: false,
      reason: "ORIEL_TOUCHSTONE_SIGNER_SECRET missing",
    });
    expect(disabled.kind).toBe("recorded");
    expect(disabled.canQueryLive).toBe(false);

    const unreachable = resolveTouchstoneMode(null, "404");
    expect(unreachable.kind).toBe("recorded");
    expect(unreachable.canQueryLive).toBe(false);

    const emptyPools = resolveTouchstoneMode({
      enabled: true,
      navPrice: "1.0000",
      pools: [],
    });
    expect(emptyPools.kind).toBe("recorded");
    expect(emptyPools.canQueryLive).toBe(false);
  });

  it("exposes both recorded refusals (#600 and #601) with capture date and explorer links", () => {
    expect(TOUCHSTONE_RECORDED.capturedDate).toBe("2026-12-20");
    expect(TOUCHSTONE_RECORDED.refusals.map((r) => r.code)).toEqual([600, 601]);
    expect(TOUCHSTONE_RECORDED.refusals[0]?.name).toBe("DepthTooThin");
    expect(TOUCHSTONE_RECORDED.refusals[1]?.name).toBe("OutsideNavBand");
    expect(TOUCHSTONE_RECORDED.refusals[0]?.contractUrl).toContain(
      "stellar.expert/explorer/testnet/contract/",
    );
    expect(TOUCHSTONE_RECORDED.acceptedQuote.ledger).toBe(6349902);
  });

  it("enters live mode only when enabled with valid navPrice and pools", () => {
    const live = resolveTouchstoneMode({
      enabled: true,
      navPrice: "1.0000",
      pools: [
        { id: "DEEP", label: "deep", minDepthUsdc: "100000", maxBandBps: 500 },
        { id: "THIN", label: "thin", minDepthUsdc: "100000", maxBandBps: 500 },
      ],
    });
    expect(live.kind).toBe("live");
    expect(live.canQueryLive).toBe(true);
    if (live.kind === "live") {
      expect(live.navUnits).toBe(10_000_000n);
      const scale = computeTouchstoneScale(live.navUnits, 500);
      expect(scale.bandLowUnits).toBe(9_500_000n);
      expect(scale.bandHighUnits).toBe(10_500_000n);
      expect(scale.navPercent).toBe(50);
    }
  });

  it("enforces strictly one Touchstone request in flight at a time", async () => {
    const gate = new TouchstoneReleaseGate();
    let releaseFirst!: () => void;
    const firstPromise = gate.run(
      () =>
        new Promise<string>((resolve) => {
          releaseFirst = () => resolve("done-1");
        }),
    );

    expect(gate.isInFlight()).toBe(true);
    const overlapping = await gate.run(async () => "should-not-run");
    expect(overlapping).toEqual({ executed: false });
    expect(gate.getRequestCount()).toBe(1);

    releaseFirst();
    const firstResult = await firstPromise;
    expect(firstResult).toEqual({ executed: true, value: "done-1" });
    expect(gate.isInFlight()).toBe(false);

    const second = await gate.run(async () => "done-2");
    expect(second).toEqual({ executed: true, value: "done-2" });
    expect(gate.getRequestCount()).toBe(2);
  });

  it("decodes Touchstone and Clawback contract error codes into plain rules", () => {
    expect(decodeTouchstoneRefusal(600).name).toBe("DepthTooThin");
    expect(decodeTouchstoneRefusal(601).name).toBe("OutsideNavBand");
    expect(decodeTouchstoneRefusal(602).name).toBe("NavStale");
    expect(decodeClawbackRefusal(701).name).toBe("DelayNotElapsed");
    expect(CLAWBACK_RECORDED.delaySecs).toBe(86_400);
  });
});

describe("Safeguards: Clawback Clock states", () => {
  it("resolves waiting, ready, executed, and cancelled accurately from chain executeAfter", () => {
    const now = 1_800_050_000;
    expect(deriveClawbackStatus({ status: "waiting", executeAfter: now + 3_600 }, now)).toBe(
      "waiting",
    );
    expect(deriveClawbackStatus({ status: "waiting", executeAfter: now }, now)).toBe("ready");
    expect(deriveClawbackStatus({ status: "ready", executeAfter: now + 3_600 }, now)).toBe("ready");
    expect(deriveClawbackStatus({ status: "executed", executeAfter: now + 3_600 }, now)).toBe(
      "executed",
    );
    expect(deriveClawbackStatus({ status: "cancelled", executeAfter: now - 3_600 }, now)).toBe(
      "cancelled",
    );
  });
});

describe("Safeguards: Guardian step gating, queue states, and real ML-DSA-44 key hygiene", () => {
  it("keeps Step 2 strictly closed before key download and unlocks only after download", () => {
    expect(
      canUnlockGuardianStep2({
        hasGeneratedKey: false,
        hasDownloadedKey: false,
        hasOpenLoan: false,
        hasPendingQueue: false,
      }).unlocked,
    ).toBe(false);

    const beforeDownload = canUnlockGuardianStep2({
      hasGeneratedKey: true,
      hasDownloadedKey: false,
      hasOpenLoan: false,
      hasPendingQueue: false,
    });
    expect(beforeDownload.unlocked).toBe(false);
    expect(beforeDownload.reason).toContain("Download");

    const afterDownload = canUnlockGuardianStep2({
      hasGeneratedKey: true,
      hasDownloadedKey: true,
      hasOpenLoan: false,
      hasPendingQueue: false,
    });
    expect(afterDownload.unlocked).toBe(true);
    expect(afterDownload.reason).toBeNull();

    const loanBlocked = canUnlockGuardianStep2({
      hasGeneratedKey: true,
      hasDownloadedKey: true,
      hasOpenLoan: true,
      hasPendingQueue: false,
    });
    expect(loanBlocked.unlocked).toBe(false);
    expect(loanBlocked.reason).toContain("active loan");

    const queueBlocked = canUnlockGuardianStep2({
      hasGeneratedKey: true,
      hasDownloadedKey: true,
      hasOpenLoan: false,
      hasPendingQueue: true,
    });
    expect(queueBlocked.unlocked).toBe(false);
    expect(queueBlocked.reason).toContain("queued payment");
  });

  it("shows queue read error instead of empty state and blocks Remove or Change while reads are loading or failed", () => {
    expect(
      resolveQueueDisplayState({
        loading: false,
        error: "Testnet RPC unavailable",
        count: 0,
      }),
    ).toBe("error");
    expect(resolveQueueDisplayState({ loading: true, error: null, count: 0 })).toBe("loading");
    expect(resolveQueueDisplayState({ loading: false, error: null, count: 0 })).toBe("empty");
    expect(resolveQueueDisplayState({ loading: false, error: null, count: 2 })).toBe("items");

    const changeBlocked = canUnlockGuardianStep2({
      hasGeneratedKey: true,
      hasDownloadedKey: true,
      hasOpenLoan: false,
      hasPendingQueue: false,
      readsUncertain: true,
    });
    expect(changeBlocked.unlocked).toBe(false);
    expect(changeBlocked.reason).toContain("Waiting for loan, Guardian, and payment queue reads");

    const removeBlocked = canRemoveGuardianRule({
      guardianActive: true,
      hasOpenLoan: false,
      hasPendingQueue: false,
      canExecuteLive: true,
      readsUncertain: true,
    });
    expect(removeBlocked.allowed).toBe(false);
    expect(removeBlocked.reason).toContain("Verify loan, Guardian, and queue status");

    const removeAllowed = canRemoveGuardianRule({
      guardianActive: true,
      hasOpenLoan: false,
      hasPendingQueue: false,
      canExecuteLive: true,
      readsUncertain: false,
    });
    expect(removeAllowed.allowed).toBe(true);
    expect(removeAllowed.reason).toBeNull();
  });

  it("classifies USDC amounts against Guardian threshold honestly", () => {
    const threshold = 50_000_000_000n;
    expect(classifyGuardianPayment(49_999_999_999n, threshold).waitsInQueue).toBe(false);
    expect(classifyGuardianPayment(50_000_000_000n, threshold).waitsInQueue).toBe(true);
    expect(classifyGuardianPayment(100_000_000_000n, threshold).waitsInQueue).toBe(true);
  });

  it("resolves every Guardian queue state: waiting, ready, executed, cancelled", () => {
    const now = 1_800_010_000;
    expect(deriveQueuedPaymentStatus({ status: "waiting", executeAfter: now + 600 }, now)).toBe(
      "waiting",
    );
    expect(deriveQueuedPaymentStatus({ status: "waiting", executeAfter: now - 1 }, now)).toBe(
      "ready",
    );
    expect(deriveQueuedPaymentStatus({ status: "ready", executeAfter: now - 10 }, now)).toBe(
      "ready",
    );
    expect(deriveQueuedPaymentStatus({ status: "executed", executeAfter: now - 100 }, now)).toBe(
      "executed",
    );
    expect(deriveQueuedPaymentStatus({ status: "cancelled", executeAfter: now + 600 }, now)).toBe(
      "cancelled",
    );
  });

  it("uses real @oriel/sdk/safeguards ML-DSA-44 keygen/export/import and wipes secret bytes cleanly", () => {
    const key = createGuardianKey();
    expect(key.publicKey.length).toBe(1312);
    expect(key.secretKey.length).toBe(2560);
    expect(key.fingerprint.startsWith("sha256:")).toBe(true);
    expect(key.secretKey.some((b) => b !== 0)).toBe(true);

    const exported = exportGuardianKey(key);
    const parsedJson = JSON.parse(exported) as { version: number; algorithm: string };
    expect(parsedJson.version).toBe(1);
    expect(parsedJson.algorithm).toBe("ML-DSA-44");

    const imported = importGuardianKey(exported);
    expect("kind" in imported).toBe(false);
    if (!("kind" in imported)) {
      expect(imported.fingerprint).toBe(key.fingerprint);
      wipeGuardianKey(imported);
      expect(imported.secretKey.every((b) => b === 0)).toBe(true);
    }

    const badJson = importGuardianKey("{not json");
    expect("kind" in badJson && badJson.kind === "failed").toBe(true);

    const badVer = importGuardianKey(JSON.stringify({ version: 99 }));
    expect("kind" in badVer && badVer.kind === "failed").toBe(true);

    wipeGuardianKey(key);
    expect(key.secretKey.every((b) => b === 0)).toBe(true);
  });

  it("wipes guardianKey secret bytes immediately after buildCancelPayment and lands receipt", async () => {
    const key: GuardianKey = createGuardianKey();
    expect(key.secretKey.some((b) => b !== 0)).toBe(true);

    const controller = new SafeguardCallController({
      build: vi.fn(async (): Promise<OwnerCallBuildResult> => mockPrepared()),
      sign: vi.fn(async (): Promise<OwnerCallSignResult> => ({
        kind: "signed",
        signedXdr: "SIGNED_CANCEL_XDR",
      })),
      submit: vi.fn(async (): Promise<OwnerCallSubmitResult> => ({
        kind: "landed",
        hash: "c".repeat(64),
        ledger: 6_361_600,
        events: [],
      })),
    });

    const review = await controller.simulate(SESSION, {
      kind: "cancel_payment",
      account: ACCOUNT,
      id: "11",
      amountDisplay: "12,000.00 USDC",
      guardianKey: key,
    });

    expect(key.secretKey.every((b) => b === 0)).toBe(true);
    expect(review.phase).toBe("review");

    const landed = await controller.approveAndSubmit();
    expect(landed.phase).toBe("landed");
    if (landed.phase === "landed") {
      expect(landed.ledger).toBe(6_361_600);
    }
  });
});

describe("Safeguards: Other recorded proofs (Route & Zenex)", () => {
  it("loads verified Route and Zenex entries from deployments/testnet-tier2-receipts.json", () => {
    expect(OTHER_SAFEGUARD_PROOFS).toHaveLength(3);
    expect(OTHER_SAFEGUARD_PROOFS[0]?.recordedResult).toContain("#803");
    expect(OTHER_SAFEGUARD_PROOFS[1]?.recordedResult).toContain("750.00 USDC");
    expect(OTHER_SAFEGUARD_PROOFS[2]?.name).toContain("Zenex");
    for (const row of OTHER_SAFEGUARD_PROOFS) {
      expect(row.capturedDate).toBe("2026-12-20");
      expect(row.links.length).toBeGreaterThanOrEqual(2);
    }
  });
});
