import { routeAddressFor, TEST_PAYEES } from "@oriel/sdk/route";
import { describe, expect, it } from "vitest";
import { UNLISTED_FALLBACK_ADDRESS } from "./client";
import {
  buildQuickTryOverLimit,
  buildQuickTryUnlisted,
  computeRouteFlowMetrics,
  describeRouteAction,
  formatRouteUsdc,
  planTakeMoneyBack,
  resolveActiveSetupStep,
} from "./logic";
import {
  buildRoutePreviewFixture,
  ROUTE_PREVIEW_KEYS,
  resolveRoutePreviewSnapshot,
} from "./preview";
import {
  collectCandidatePayees,
  forgetPayeeAddress,
  isValidStellarAddress,
  loadRememberedPayees,
  rememberPayeeAddress,
  type StorageLike,
} from "./storage";
import type { PayeeRule, RouteState } from "./types";

const OWNER = "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W";
const ROUTE = "CAVHCFFN2GVUNPXH26UCFGGZLPULR6NOD6WRGXLZYRMS3PRWTO6K3YAG";
const ALICE = "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI";
const KEEPER = "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ";
const USDC = 10_000_000n;
const NOW = 1_798_000_000;

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe("Route: flow diagram metrics and full-debt sweep detection", () => {
  it("computes the three hero branch numbers and detects when sweep closes the loan", () => {
    const sweepFull: RouteState = {
      kind: "active",
      address: ROUTE,
      balance: 1_500n * USDC,
      autoRepay: { loanId: 2n, sweepBps: 5000 },
      sweep: { ready: true, inflow: 1_500n * USDC, amount: 750n * USDC, debt: 750n * USDC },
    };

    const m = computeRouteFlowMetrics(sweepFull);
    expect(m.hasRoute).toBe(true);
    expect(m.routeBalance).toBe(1_500n * USDC);
    expect(m.waitingForLoan).toBe(750n * USDC);
    expect(m.availableForPayees).toBe(750n * USDC);
    expect(m.debtAfterSweep).toBe(0n);
    expect(m.closesLoanOnSweep).toBe(true);
    expect(m.sweepReady).toBe(true);

    // Partial sweep leaves debt > 0 and does not close loan
    const sweepPartial: RouteState = {
      ...sweepFull,
      sweep: { ready: true, inflow: 1_000n * USDC, amount: 500n * USDC, debt: 2_000n * USDC },
    };
    const mp = computeRouteFlowMetrics(sweepPartial);
    expect(mp.debtAfterSweep).toBe(1_500n * USDC);
    expect(mp.closesLoanOnSweep).toBe(false);
  });

  it("returns null numbers when route read failed or does not exist (never fabricates 0)", () => {
    const failed = computeRouteFlowMetrics(null);
    expect(failed.hasRoute).toBe(false);
    expect(failed.routeBalance).toBeNull();
    expect(failed.waitingForLoan).toBeNull();
    expect(failed.availableForPayees).toBeNull();
  });

  it("shows the open loan's debt only for the loan the Route is linked to", () => {
    const waiting: RouteState = {
      kind: "active",
      address: ROUTE,
      balance: 100n * USDC,
      autoRepay: { loanId: 2n, sweepBps: 5000 },
      sweep: { ready: false, reason: "no-inflow", inflow: 0n },
    };
    expect(computeRouteFlowMetrics(waiting, { loanId: 2n, debt: 900n }).linkedLoanDebt).toBe(900n);
    expect(computeRouteFlowMetrics(waiting, { loanId: 3n, debt: 900n }).linkedLoanDebt).toBeNull();
  });

  it("formats USDC exactly, including dust below a cent", () => {
    expect(formatRouteUsdc(750n * USDC)).toBe("750.00 test USDC");
    expect(formatRouteUsdc(500n)).toBe("0.00005 test USDC");
  });
});

describe("Route: one-step-at-a-time setup and localStorage address book", () => {
  it("opens only the next unfinished setup step and lets users skip step 2 when no loan exists", () => {
    expect(resolveActiveSetupStep({ route: null, payeesCount: 0, skippedLoanStep: false })).toBe(1);
    expect(
      resolveActiveSetupStep({
        route: { kind: "none", address: ROUTE },
        payeesCount: 0,
        skippedLoanStep: false,
      }),
    ).toBe(1);

    const activeNoLoan: RouteState = {
      kind: "active",
      address: ROUTE,
      balance: 0n,
      autoRepay: null,
      sweep: { ready: false, reason: "not-set", inflow: 0n },
    };
    expect(resolveActiveSetupStep({ route: activeNoLoan, payeesCount: 0, skippedLoanStep: false })).toBe(2);
    expect(resolveActiveSetupStep({ route: activeNoLoan, payeesCount: 0, skippedLoanStep: true })).toBe(3);
    expect(resolveActiveSetupStep({ route: activeNoLoan, payeesCount: 1, skippedLoanStep: true })).toBe(
      "complete",
    );
  });

  it("remembers and forgets payee addresses per Route in localStorage (addresses only)", () => {
    const storage = makeMemoryStorage();
    expect(isValidStellarAddress(ALICE)).toBe(true);
    expect(isValidStellarAddress("not-an-address")).toBe(false);

    rememberPayeeAddress(ROUTE, ALICE, storage);
    rememberPayeeAddress(ROUTE, KEEPER, storage);
    rememberPayeeAddress(ROUTE, "invalid", storage);
    expect(loadRememberedPayees(ROUTE, storage)).toEqual([ALICE, KEEPER]);

    forgetPayeeAddress(ROUTE, ALICE, storage);
    expect(loadRememberedPayees(ROUTE, storage)).toEqual([KEEPER]);

    const candidates = collectCandidatePayees({
      remembered: [KEEPER],
      fromEvents: [ALICE],
      owner: OWNER,
      testPayees: TEST_PAYEES,
    });
    expect(candidates).toContain(KEEPER);
    expect(candidates).toContain(ALICE);
    expect(candidates).toContain(OWNER);
    expect(routeAddressFor(OWNER).startsWith("C")).toBe(true);
  });
});

describe("Route: quick tries, Take money back and previews", () => {
  const payees: PayeeRule[] = [
    {
      payee: ALICE,
      cap: 1_000n * USDC,
      spent: 350n * USDC,
      remaining: 650n * USDC,
      expiresAt: NOW + 86_400,
      expired: false,
    },
  ];

  it("builds zero-typing Over the limit and Someone not on the list quick tries", () => {
    expect(buildQuickTryOverLimit({ payees })).toEqual({ to: ALICE, amount: "750" });
    // With nobody who can be paid there is no limit to go over.
    expect(buildQuickTryOverLimit({ payees: [] })).toBeNull();
    expect(buildQuickTryOverLimit({ payees: [{ ...payees[0], expired: true }] })).toBeNull();

    const unlisted = buildQuickTryUnlisted({
      payees,
      owner: OWNER,
      testPayees: TEST_PAYEES,
      fallbackAddress: UNLISTED_FALLBACK_ADDRESS,
    });
    expect(unlisted.to).not.toBe(ALICE);
    expect(unlisted.amount).toBe("100");
  });


  it("plans 2 signatures for Take money back and needs 1 if the own wallet is already listed", () => {
    const twoSig = planTakeMoneyBack({
      owner: OWNER,
      amountInput: "500",
      routeBalance: 1_000n * USDC,
      payees,
      nowUnix: NOW,
    });
    expect(twoSig.ok).toBe(true);
    if (twoSig.ok) {
      expect(twoSig.signatureCount).toBe(2);
      expect(twoSig.steps.map((s) => s.kind)).toEqual(["set_payee", "route_pay"]);
    }

    // Signature 1 already landed, the second was cancelled: only the payment is left.
    const resumed = planTakeMoneyBack({
      owner: OWNER,
      amountInput: "500",
      routeBalance: 1_000n * USDC,
      payees: [
        ...payees,
        {
          payee: OWNER,
          cap: 600n * USDC,
          spent: 0n,
          remaining: 600n * USDC,
          expiresAt: NOW + 3_600,
          expired: false,
        },
      ],
      nowUnix: NOW,
    });
    expect(resumed.ok).toBe(true);
    if (resumed.ok) {
      expect(resumed.signatureCount).toBe(1);
      expect(resumed.steps.map((s) => s.kind)).toEqual(["route_pay"]);
    }
  });


  it("says before signing that a full payment closes the loan", () => {
    const desc = describeRouteAction(
      {
        kind: "route_sweep",
        amountDisplay: "750.00 test USDC",
        loanId: 2n,
        debtBeforeDisplay: "750.00 test USDC",
        debtAfterDisplay: "0.00 test USDC",
        closesLoan: true,
      },
      OWNER,
    );
    expect(desc.title).toBe("Loan payoff");
    expect(desc.note).toContain("closes the loan");
  });

  it("has preview data for every state and none when the preview flag is off", () => {
    expect(resolveRoutePreviewSnapshot("sweep")).toBeNull();
    for (const key of ROUTE_PREVIEW_KEYS) {
      expect(buildRoutePreviewFixture(key)).not.toBeNull();
    }
    expect(buildRoutePreviewFixture("error")?.routeError).toBeTruthy();
  });
});
