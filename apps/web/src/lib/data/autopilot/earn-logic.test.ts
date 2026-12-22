import type { EarnPosition, Strategy } from "@oriel/sdk/autopilot";
import { describe, expect, it } from "vitest";
import { buildEarnPreviewFixture, EARN_PREVIEW_STRATEGIES, resolveEarnPreviewSnapshot } from "./earn-client";
import {
  buildEarnSummary,
  detectPostFullExitRemainder,
  formatEarnRate,
  formatEarnUsdc,
  planEarnLimitChange,
  resolveEarnReadState,
  validateStrategyDeposit,
  validateStrategyWithdraw,
} from "./earn-logic";

const SAFE_ADDR = "CC5L7G3TVG6YATNHPEKDFHH4KD2HW3WEKA3BFEHUJZRFLTGJ5R5576T3";
const ZENEX_ADDR = "CCESJWHI5UVQVMHMIEPUVMH3UFMXNYYP6X6Q3ID2KWAMNSQY6LODWU4O";
const USDC = 10_000_000n;

const STRATEGIES: ReadonlyArray<Strategy> = EARN_PREVIEW_STRATEGIES;

describe("Earn router: formatting and ranking projection", () => {
  it("preserves sub-cent dust in formatEarnUsdc and never rounds Carol-scale remainders down to 0.00", () => {
    expect(formatEarnUsdc(0n)).toBe("0.00 test USDC");
    expect(formatEarnUsdc(10_000n * USDC)).toBe("10,000.00 test USDC");
    expect(formatEarnUsdc(396n)).toBe("0.0000396 test USDC");
    expect(formatEarnUsdc(673n)).toBe("0.0000673 test USDC");
    expect(formatEarnRate(850)).toBe("8.50% APR");
    expect(formatEarnRate(500)).toBe("5.00% APR");
  });

  it("preserves rank_best_earn order and marks every strategy simulated", () => {
    const summary = buildEarnSummary(STRATEGIES, {
      idleUsdc: 50_000n * USDC,
      positions: [
        { strategy: SAFE_ADDR, cap: 10_000n * USDC, allocated: 4_000n * USDC, value: 4_010n * USDC },
      ],
    });
    expect(summary.rows.map((r) => [r.rank, r.name, r.simulated])).toEqual([
      [1, "Zenex", true],
      [2, "Safe", true],
    ]);
    expect(summary.currentMode).toBe("safe-only");
    expect(summary.currentLimit).toBe(10_000n * USDC);
    expect(summary.totalAllocated).toBe(4_000n * USDC);
    expect(summary.totalValue).toBe(4_010n * USDC);
    expect(summary.rows[1]?.remainingCap).toBe(6_000n * USDC);
    expect(summary.rows[0]?.enabled).toBe(false);
  });
});

describe("Earn router: upfront signature count and risk limit planning", () => {
  it("plans 1 signature for Safe only from scratch, and 2 signatures for Allow higher risk", () => {
    const safePlan = planEarnLimitChange({
      mode: "safe-only",
      limitAmount: 10_000n * USDC,
      strategies: STRATEGIES,
      positions: [],
      hasOpenLoan: false,
      readsUncertain: false,
    });
    expect(safePlan.ok).toBe(true);
    if (safePlan.ok) {
      expect(safePlan.signatureCount).toBe(1);
      expect(safePlan.steps).toHaveLength(1);
      expect(safePlan.steps[0]?.strategy).toBe(SAFE_ADDR);
      expect(safePlan.steps[0]?.cap).toBe(10_000n * USDC);
      expect(safePlan.steps[0]?.totalCap).toBe(10_000n * USDC);
    }

    const bothPlan = planEarnLimitChange({
      mode: "allow-higher-risk",
      limitAmount: 25_000n * USDC,
      strategies: STRATEGIES,
      positions: [],
      hasOpenLoan: false,
      readsUncertain: false,
    });
    expect(bothPlan.ok).toBe(true);
    if (bothPlan.ok) {
      expect(bothPlan.signatureCount).toBe(2);
      expect(bothPlan.steps.map((s) => s.strategy)).toEqual([SAFE_ADDR, ZENEX_ADDR]);
      expect(bothPlan.steps[0]?.totalCap).toBe(25_000n * USDC);
      expect(bothPlan.steps[1]?.totalCap).toBe(25_000n * USDC);
    }
  });

  it("blocks switching to Safe only while Zenex still has allocated principal and exposes blockingStrategy", () => {
    const positions: EarnPosition[] = [
      { strategy: SAFE_ADDR, cap: 20_000n * USDC, allocated: 5_000n * USDC, value: 5_010n * USDC },
      { strategy: ZENEX_ADDR, cap: 20_000n * USDC, allocated: 3_000n * USDC, value: 3_025n * USDC },
    ];
    const plan = planEarnLimitChange({
      mode: "safe-only",
      limitAmount: 10_000n * USDC,
      strategies: STRATEGIES,
      positions,
      hasOpenLoan: false,
      readsUncertain: false,
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toBe("zenex-has-allocation");
      expect(plan.blockingStrategy?.address).toBe(ZENEX_ADDR);
    }
  });

  it("plans 2 signatures (zero Zenex first, then update Safe) when switching down with zero Zenex allocation", () => {
    const positions: EarnPosition[] = [
      { strategy: SAFE_ADDR, cap: 20_000n * USDC, allocated: 5_000n * USDC, value: 5_010n * USDC },
      { strategy: ZENEX_ADDR, cap: 20_000n * USDC, allocated: 0n, value: 0n },
    ];
    const plan = planEarnLimitChange({
      mode: "safe-only",
      limitAmount: 10_000n * USDC,
      strategies: STRATEGIES,
      positions,
      hasOpenLoan: false,
      readsUncertain: false,
    });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.signatureCount).toBe(2);
      expect(plan.steps[0]?.strategy).toBe(ZENEX_ADDR);
      expect(plan.steps[0]?.cap).toBe(0n);
      expect(plan.steps[1]?.strategy).toBe(SAFE_ADDR);
      expect(plan.steps[1]?.cap).toBe(10_000n * USDC);
    }
  });

  it("locks limit changes while a loan is open or while reads are loading/failed, and rejects caps below allocated", () => {
    const loanLocked = planEarnLimitChange({
      mode: "safe-only",
      limitAmount: 10_000n * USDC,
      strategies: STRATEGIES,
      positions: [],
      hasOpenLoan: true,
      readsUncertain: false,
    });
    expect(loanLocked.ok).toBe(false);
    if (!loanLocked.ok) expect(loanLocked.reason).toBe("loan-locked");

    const uncertain = planEarnLimitChange({
      mode: "safe-only",
      limitAmount: 10_000n * USDC,
      strategies: STRATEGIES,
      positions: [],
      hasOpenLoan: false,
      readsUncertain: true,
    });
    expect(uncertain.ok).toBe(false);
    if (!uncertain.ok) expect(uncertain.reason).toBe("reads-uncertain");

    const belowAlloc = planEarnLimitChange({
      mode: "allow-higher-risk",
      limitAmount: 4_000n * USDC,
      strategies: STRATEGIES,
      positions: [
        { strategy: SAFE_ADDR, cap: 10_000n * USDC, allocated: 3_000n * USDC, value: 3_000n * USDC },
        { strategy: ZENEX_ADDR, cap: 10_000n * USDC, allocated: 2_000n * USDC, value: 2_000n * USDC },
      ],
      hasOpenLoan: false,
      readsUncertain: false,
    });
    expect(belowAlloc.ok).toBe(false);
    if (!belowAlloc.ok) expect(belowAlloc.reason).toBe("below-allocated");
  });
});

describe("Earn router: deposits, withdrawals, dust remainder, and error states", () => {
  it("validates deposits and withdrawals within existing limits (even while a loan is open)", () => {
    const summary = buildEarnSummary(STRATEGIES, {
      idleUsdc: 6_000n * USDC,
      positions: [
        { strategy: SAFE_ADDR, cap: 10_000n * USDC, allocated: 8_000n * USDC, value: 8_050n * USDC },
      ],
    });
    const safeRow = summary.rows.find((r) => r.id === "safe-strategy");
    const zenexRow = summary.rows.find((r) => r.id === "zenex-strategy");
    expect(safeRow).toBeDefined();
    expect(zenexRow).toBeDefined();
    if (!safeRow || !zenexRow) return;

    // Zenex has cap 0 -> deposit rejected
    expect(
      validateStrategyDeposit({
        amount: 500n * USDC,
        idleUsdc: 6_000n * USDC,
        row: zenexRow,
        totalAllocated: summary.totalAllocated,
        totalCap: summary.currentLimit,
        readsUncertain: false,
      }).ok,
    ).toBe(false);

    // Safe has 2,000 remaining cap -> 3,000 rejected, 2,000 accepted
    expect(
      validateStrategyDeposit({
        amount: 3_000n * USDC,
        idleUsdc: 6_000n * USDC,
        row: safeRow,
        totalAllocated: summary.totalAllocated,
        totalCap: summary.currentLimit,
        readsUncertain: false,
      }).ok,
    ).toBe(false);
    expect(
      validateStrategyDeposit({
        amount: 2_000n * USDC,
        idleUsdc: 6_000n * USDC,
        row: safeRow,
        totalAllocated: summary.totalAllocated,
        totalCap: summary.currentLimit,
        readsUncertain: false,
      }).ok,
    ).toBe(true);

    // Partial and full withdrawals validate against current value
    expect(
      validateStrategyWithdraw({
        mode: "partial",
        amount: 9_000n * USDC,
        row: safeRow,
        readsUncertain: false,
      }).ok,
    ).toBe(false);
    expect(
      validateStrategyWithdraw({
        mode: "all",
        amount: null,
        row: safeRow,
        readsUncertain: false,
      }).ok,
    ).toBe(true);
  });

  it("detects accrued remainder after withdraw all strictly from refreshed positions", () => {
    const withDust = detectPostFullExitRemainder(ZENEX_ADDR, [
      { strategy: ZENEX_ADDR, cap: 50_000n * USDC, allocated: 30_000n * USDC, value: 673n },
    ]);
    expect(withDust).toEqual({ hasRemainder: true, value: 673n });

    const cleared = detectPostFullExitRemainder(ZENEX_ADDR, [
      { strategy: ZENEX_ADDR, cap: 50_000n * USDC, allocated: 0n, value: 0n },
    ]);
    expect(cleared).toEqual({ hasRemainder: false, value: 0n });
  });

  it("returns error read state on failed RPC reads (never ready/empty) and gates previews behind ORIEL_PREVIEW_ENABLED", () => {
    expect(resolveEarnReadState({ loading: false, error: "RPC unavailable" })).toBe("error");
    expect(resolveEarnReadState({ loading: true, error: null })).toBe("loading");
    expect(resolveEarnReadState({ loading: false, error: null })).toBe("ready");

    // In default test env NEXT_PUBLIC_ORIEL_PREVIEW is unset, so preview snapshots stay null
    expect(resolveEarnPreviewSnapshot("earn-dust-remainder")).toBeNull();
    expect(buildEarnPreviewFixture("earn-dust-remainder")?.postFullExitStrategy).toBe(ZENEX_ADDR);
  });
});
