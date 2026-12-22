import type { EarnPosition, EarnPositions, Strategy } from "@oriel/sdk/autopilot";
import { formatBps, formatUnits } from "../../format";

export type EarnRiskMode = "safe-only" | "allow-higher-risk";

export interface EarnStrategyRow {
  rank: number;
  id: string;
  address: string;
  name: Strategy["name"];
  riskLabel: string;
  annualBps: number;
  rateDisplay: string;
  simulated: boolean;
  cap: bigint;
  allocated: bigint;
  value: bigint;
  enabled: boolean;
  remainingCap: bigint;
}

export interface EarnSummary {
  currentMode: EarnRiskMode;
  hasAnyLimitConfigured: boolean;
  currentLimit: bigint;
  totalAllocated: bigint;
  totalValue: bigint;
  rows: ReadonlyArray<EarnStrategyRow>;
}

export interface EarnLimitStep {
  strategy: string;
  strategyName: string;
  cap: bigint;
  totalCap: bigint;
  label: string;
}

export type EarnLimitPlan =
  | {
      ok: true;
      signatureCount: number;
      steps: ReadonlyArray<EarnLimitStep>;
    }
  | {
      ok: false;
      reason:
        | "reads-uncertain"
        | "loan-locked"
        | "invalid-limit"
        | "zenex-has-allocation"
        | "below-allocated"
        | "no-changes"
        | "missing-strategies";
      message: string;
      blockingStrategy?: {
        address: string;
        name: string;
        allocated: bigint;
        value: bigint;
      };
    };

export type StrategyActionValidation =
  | { ok: true }
  | { ok: false; message: string };

/**
 * Formats 7-decimal USDC amounts for Earn positions without ever rounding sub-cent
 * yield or dust (such as 396 raw units = 0.0000396 test USDC) down to 0.00.
 */
export function formatEarnUsdc(amount: bigint): string {
  if (amount <= 0n) return "0.00 test USDC";
  const hasSubCentDust = amount % 100_000n !== 0n;
  if (hasSubCentDust) {
    return `${formatUnits(amount, {
      decimals: 7,
      maxFractionDigits: 7,
      trimTrailingZeros: true,
    })} test USDC`;
  }
  return `${formatUnits(amount, { decimals: 7, maxFractionDigits: 2 })} test USDC`;
}

export function formatEarnInputPlain(amount: bigint): string {
  if (amount <= 0n) return "";
  return formatUnits(amount, {
    decimals: 7,
    maxFractionDigits: 7,
    trimTrailingZeros: true,
  }).replaceAll(",", "");
}

export function formatEarnRate(annualBps: number): string {
  return `${formatBps(annualBps)} APR`;
}

function findPosition(
  positions: ReadonlyArray<EarnPosition>,
  strategyAddress: string,
): EarnPosition | undefined {
  return positions.find((p) => p.strategy === strategyAddress);
}

/**
 * Merges ranked strategies from getStrategies() (preserving rank_best_earn order)
 * with live account positions from getEarnPositions(account).
 */
export function buildEarnSummary(
  strategies: ReadonlyArray<Strategy>,
  earn: EarnPositions | null,
): EarnSummary {
  const positions = earn?.positions ?? [];
  let totalAllocated = 0n;
  let totalValue = 0n;
  let maxCap = 0n;
  let zenexEnabled = false;

  const rows: EarnStrategyRow[] = strategies.map((strat, index) => {
    const pos = findPosition(positions, strat.address);
    const cap = pos?.cap ?? 0n;
    const allocated = pos?.allocated ?? 0n;
    const value = pos?.value ?? 0n;
    const remainingCap = cap > allocated ? cap - allocated : 0n;

    totalAllocated += allocated;
    totalValue += value;
    if (cap > maxCap) maxCap = cap;
    if (strat.id === "zenex-strategy" && cap > 0n) {
      zenexEnabled = true;
    }

    return {
      rank: index + 1,
      id: strat.id,
      address: strat.address,
      name: strat.name,
      riskLabel: strat.riskLabel,
      annualBps: strat.annualBps,
      rateDisplay: formatEarnRate(strat.annualBps),
      simulated: strat.simulated,
      cap,
      allocated,
      value,
      enabled: cap > 0n,
      remainingCap,
    };
  });

  return {
    currentMode: zenexEnabled ? "allow-higher-risk" : "safe-only",
    hasAnyLimitConfigured: maxCap > 0n,
    currentLimit: maxCap,
    totalAllocated,
    totalValue,
    rows,
  };
}

/**
 * Plans the exact sequence of SetStrategyCap calls and upfront signature count
 * for the user's chosen risk tier ("Safe only" vs "Allow higher risk") and single USDC limit.
 */
export function planEarnLimitChange(input: {
  mode: EarnRiskMode;
  limitAmount: bigint | null;
  strategies: ReadonlyArray<Strategy>;
  positions: ReadonlyArray<EarnPosition>;
  hasOpenLoan: boolean;
  readsUncertain: boolean;
}): EarnLimitPlan {
  if (input.readsUncertain) {
    return {
      ok: false,
      reason: "reads-uncertain",
      message: "Waiting for strategy and account reads to succeed before changing Earn limits.",
    };
  }

  if (input.hasOpenLoan) {
    return {
      ok: false,
      reason: "loan-locked",
      message:
        "Earn limits are locked while a loan is open (AccountLocked #101). Close the loan to change limits; deposits and withdrawals within existing limits still work.",
    };
  }

  const safeStrategy = input.strategies.find((s) => s.id === "safe-strategy");
  const zenexStrategy = input.strategies.find((s) => s.id === "zenex-strategy");
  if (!safeStrategy) {
    return {
      ok: false,
      reason: "missing-strategies",
      message: "Strategy list is unavailable. Retry to load allowlisted strategies.",
    };
  }

  if (input.limitAmount === null || input.limitAmount <= 0n) {
    return {
      ok: false,
      reason: "invalid-limit",
      message: "Enter a positive USDC limit greater than zero.",
    };
  }

  const limit = input.limitAmount;
  const safePos = findPosition(input.positions, safeStrategy.address);
  const zenexPos = zenexStrategy ? findPosition(input.positions, zenexStrategy.address) : undefined;

  const safeCap = safePos?.cap ?? 0n;
  const safeAllocated = safePos?.allocated ?? 0n;
  const zenexCap = zenexPos?.cap ?? 0n;
  const zenexAllocated = zenexPos?.allocated ?? 0n;
  const zenexValue = zenexPos?.value ?? 0n;
  const totalAllocated = safeAllocated + zenexAllocated;

  if (input.mode === "safe-only") {
    if (zenexStrategy && zenexAllocated > 0n) {
      return {
        ok: false,
        reason: "zenex-has-allocation",
        message: `Withdraw your ${formatEarnUsdc(zenexValue > 0n ? zenexValue : zenexAllocated)} from ${zenexStrategy.name} before switching to Safe only.`,
        blockingStrategy: {
          address: zenexStrategy.address,
          name: zenexStrategy.name,
          allocated: zenexAllocated,
          value: zenexValue,
        },
      };
    }

    if (limit < safeAllocated) {
      return {
        ok: false,
        reason: "below-allocated",
        message: `Limit cannot be below the ${formatEarnUsdc(safeAllocated)} already allocated in ${safeStrategy.name}.`,
      };
    }

    const steps: EarnLimitStep[] = [];
    // If Zenex currently has a nonzero cap (and zero allocated), zero it first.
    if (zenexStrategy && zenexCap > 0n) {
      const interimTotalCap = limit >= totalAllocated ? limit : totalAllocated;
      steps.push({
        strategy: zenexStrategy.address,
        strategyName: zenexStrategy.name,
        cap: 0n,
        totalCap: interimTotalCap,
        label: `Disable ${zenexStrategy.name} (set cap to 0.00 test USDC)`,
      });
    }

    if (safeCap !== limit || steps.length > 0) {
      steps.push({
        strategy: safeStrategy.address,
        strategyName: safeStrategy.name,
        cap: limit,
        totalCap: limit,
        label: `Set ${safeStrategy.name} limit to ${formatEarnUsdc(limit)}`,
      });
    }

    if (steps.length === 0) {
      return {
        ok: false,
        reason: "no-changes",
        message: `Safe only is already active with a ${formatEarnUsdc(limit)} limit.`,
      };
    }

    return {
      ok: true,
      signatureCount: steps.length,
      steps,
    };
  }

  // mode === "allow-higher-risk"
  if (!zenexStrategy) {
    return {
      ok: false,
      reason: "missing-strategies",
      message: "Higher-risk strategy metadata is unavailable. Retry to load strategies.",
    };
  }

  if (limit < totalAllocated) {
    return {
      ok: false,
      reason: "below-allocated",
      message: `Limit cannot be below the ${formatEarnUsdc(totalAllocated)} already allocated across strategies.`,
    };
  }

  const steps: EarnLimitStep[] = [];
  if (safeCap !== limit) {
    steps.push({
      strategy: safeStrategy.address,
      strategyName: safeStrategy.name,
      cap: limit,
      totalCap: limit,
      label: `Set ${safeStrategy.name} cap to ${formatEarnUsdc(limit)}`,
    });
  }
  if (zenexCap !== limit) {
    steps.push({
      strategy: zenexStrategy.address,
      strategyName: zenexStrategy.name,
      cap: limit,
      totalCap: limit,
      label: `Set ${zenexStrategy.name} cap to ${formatEarnUsdc(limit)}`,
    });
  }

  if (steps.length === 0) {
    return {
      ok: false,
      reason: "no-changes",
      message: `Both strategies are already enabled up to ${formatEarnUsdc(limit)}.`,
    };
  }

  return {
    ok: true,
    signatureCount: steps.length,
    steps,
  };
}

/**
 * Validates a deposit against idle USDC, strategy cap, and aggregate cap before opening the review sheet.
 */
export function validateStrategyDeposit(input: {
  amount: bigint | null;
  idleUsdc: bigint;
  row: EarnStrategyRow;
  totalAllocated: bigint;
  totalCap: bigint;
  readsUncertain: boolean;
}): StrategyActionValidation {
  if (input.readsUncertain) {
    return { ok: false, message: "Wait for account positions to load before depositing." };
  }
  if (!input.row.enabled || input.row.cap <= 0n) {
    return {
      ok: false,
      message: `Enable ${input.row.name} in Earn limits above before depositing.`,
    };
  }
  if (input.amount === null || input.amount <= 0n) {
    return { ok: false, message: "Enter a positive USDC deposit amount." };
  }
  if (input.amount > input.idleUsdc) {
    return {
      ok: false,
      message: `Exceeds idle USDC (${formatEarnUsdc(input.idleUsdc)} available after Protect buffer and queued payments).`,
    };
  }
  if (input.amount > input.row.remainingCap) {
    return {
      ok: false,
      message: `Exceeds remaining ${input.row.name} limit (${formatEarnUsdc(input.row.remainingCap)} left).`,
    };
  }
  const remainingTotal = input.totalCap > input.totalAllocated ? input.totalCap - input.totalAllocated : 0n;
  if (input.totalCap > 0n && input.amount > remainingTotal) {
    return {
      ok: false,
      message: `Exceeds remaining total Earn limit (${formatEarnUsdc(remainingTotal)} left).`,
    };
  }
  return { ok: true };
}

/**
 * Validates a partial or full withdrawal against the strategy's live current value.
 */
export function validateStrategyWithdraw(input: {
  mode: "partial" | "all";
  amount: bigint | null;
  row: EarnStrategyRow;
  readsUncertain: boolean;
}): StrategyActionValidation {
  if (input.readsUncertain) {
    return { ok: false, message: "Wait for account positions to load before withdrawing." };
  }
  if (input.row.value <= 0n) {
    return { ok: false, message: `No USDC value is currently held in ${input.row.name}.` };
  }
  if (input.mode === "all") {
    return { ok: true };
  }
  if (input.amount === null || input.amount <= 0n) {
    return { ok: false, message: "Enter a positive USDC withdrawal amount." };
  }
  if (input.amount > input.row.value) {
    return {
      ok: false,
      message: `Exceeds current ${input.row.name} value (${formatEarnUsdc(input.row.value)}).`,
    };
  }
  return { ok: true };
}

/**
 * After a full exit ("withdraw all") lands, checks the refreshed getEarnPositions result
 * for any accrued remainder. Never subtracts quoted amounts locally to guess dust.
 */
export function detectPostFullExitRemainder(
  strategyAddress: string | null,
  positions: ReadonlyArray<EarnPosition>,
): { hasRemainder: boolean; value: bigint } {
  if (!strategyAddress) return { hasRemainder: false, value: 0n };
  const row = findPosition(positions, strategyAddress);
  if (!row || row.value <= 0n) {
    return { hasRemainder: false, value: 0n };
  }
  return { hasRemainder: true, value: row.value };
}

export type EarnReadDisplayState = "loading" | "error" | "ready";

export function resolveEarnReadState(params: {
  loading: boolean;
  error: string | null | undefined;
}): EarnReadDisplayState {
  if (params.loading) return "loading";
  if (params.error) return "error";
  return "ready";
}
