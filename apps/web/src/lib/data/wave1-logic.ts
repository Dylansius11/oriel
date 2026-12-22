import {
  type OnboardNext,
  type OnboardResult,
  type OnboardStatus,
  type OnboardStep,
  onboardGrant,
} from "@oriel/sdk/demo";
import { computeLiquidationNav, computeLtvBps, formatUnits, parseUnits } from "../format";
import type { OwnerActionRequest } from "./owner-call-machine";

export { onboardGrant };
export type { OnboardNext, OnboardResult, OnboardStatus, OnboardStep };
export type OnboardGrant = typeof onboardGrant;

/** Preview query parameters (?movein=, ?sheet=, ?state=, ?connect=) are enabled only under this flag. */
export const ORIEL_PREVIEW_ENABLED = process.env.NEXT_PUBLIC_ORIEL_PREVIEW === "1";

export function formatGrantAmount(raw: string): string {
  const n = Number(raw);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : raw;
}

/** Exact 7-decimal plain decimal string (no commas, trimmed trailing zeros) to avoid rounding dust. */
export function formatAmount7Plain(amount: bigint): string {
  if (amount <= 0n) return "0";
  return formatUnits(amount, {
    decimals: 7,
    maxFractionDigits: 7,
    trimTrailingZeros: true,
  }).replaceAll(",", "");
}

/** Exact shortfall in 7-decimal raw USDC units when available balance is below target. */
export function computeRepayShortfall(targetAmount: bigint, accountUsdc: bigint | null): bigint {
  if (targetAmount <= 0n) return 0n;
  const available = accountUsdc ?? 0n;
  return targetAmount > available ? targetAmount - available : 0n;
}

/**
 * Formats a positive USDC shortfall so sub-cent dust is never rounded down to "0.00 test USDC".
 * Uses 2 decimals when clean to cents, or up to 7 trimmed decimals when sub-cent dust exists.
 */
export function formatExactUsdcShortfall(shortfall: bigint): string {
  if (shortfall <= 0n) return "0.00 test USDC";
  const hasSubCentDust = shortfall % 100_000n !== 0n;
  if (hasSubCentDust) {
    return `${formatUnits(shortfall, {
      decimals: 7,
      maxFractionDigits: 7,
      trimTrailingZeros: true,
    })} test USDC`;
  }
  return `${formatUnits(shortfall, { decimals: 7, maxFractionDigits: 2 })} test USDC`;
}

function formatBufferAmount(buffer: bigint): string {
  const isWhole = buffer % 10_000_000n === 0n;
  const formatted = formatUnits(buffer, {
    decimals: 7,
    maxFractionDigits: isWhole ? 0 : 2,
    trimTrailingZeros: !isWhole,
  });
  return `${formatted} test USDC`;
}

export type RepaySubmissionPlan =
  | {
      canSubmit: true;
      mode: "full" | "partial";
      shortfall: 0n;
      bufferCaused: false;
      request: Extract<OwnerActionRequest, { kind: "repay_in_full" | "repay" }>;
    }
  | {
      canSubmit: false;
      reason: "zero-amount" | "insufficient-usdc";
      shortfall: bigint;
      bufferCaused: boolean;
      message: string;
    };

/**
 * Pure decision logic for Vault repayment:
 * - "full" mode submits buildRepayInFull (never a 2-decimal rounded number that leaves dust).
 * - Accounts for the active Protect buffer (ProtectedBalance #115):
 *   requires accountUsdc >= payment + protectedBuffer for both full and partial repays.
 */
export function resolveRepaySubmission(input: {
  mode: "full" | "partial";
  loanId: string;
  debt: bigint;
  partialAmountInput: string;
  accountUsdc: bigint | null;
  protectedBuffer: bigint;
  checkBalance: boolean;
}): RepaySubmissionPlan {
  const buffer = input.protectedBuffer > 0n ? input.protectedBuffer : 0n;

  if (input.mode === "full") {
    if (input.debt <= 0n) {
      return {
        canSubmit: false,
        reason: "zero-amount",
        shortfall: 0n,
        bufferCaused: false,
        message: "There is no outstanding debt to repay.",
      };
    }
    if (input.checkBalance) {
      const rawShortfall = computeRepayShortfall(input.debt, input.accountUsdc);
      const totalShortfall = computeRepayShortfall(input.debt + buffer, input.accountUsdc);
      if (totalShortfall > 0n) {
        const bufferCaused = buffer > 0n && totalShortfall > rawShortfall;
        const message = bufferCaused
          ? `Your Protect buffer of ${formatBufferAmount(buffer)} stays reserved while this loan is open. Add ${formatExactUsdcShortfall(totalShortfall)} to your Oriel account to repay.`
          : `Missing ${formatExactUsdcShortfall(totalShortfall)} in your Oriel account to repay in full.`;
        return {
          canSubmit: false,
          reason: "insufficient-usdc",
          shortfall: totalShortfall,
          bufferCaused,
          message,
        };
      }
    }
    return {
      canSubmit: true,
      mode: "full",
      shortfall: 0n,
      bufferCaused: false,
      request: {
        kind: "repay_in_full",
        loanId: input.loanId,
        debtDisplay: `${formatUnits(input.debt, { decimals: 7, maxFractionDigits: 2 })} test USDC`,
      },
    };
  }

  const parsed = parseUnits(input.partialAmountInput, 7) ?? 0n;
  const effective = parsed > input.debt ? input.debt : parsed;
  if (effective <= 0n) {
    return {
      canSubmit: false,
      reason: "zero-amount",
      shortfall: 0n,
      bufferCaused: false,
      message: "Enter an amount above 0.",
    };
  }
  if (input.checkBalance) {
    const rawShortfall = computeRepayShortfall(effective, input.accountUsdc);
    const totalShortfall = computeRepayShortfall(effective + buffer, input.accountUsdc);
    if (totalShortfall > 0n) {
      const bufferCaused = buffer > 0n && totalShortfall > rawShortfall;
      const message = bufferCaused
        ? `Your Protect buffer of ${formatBufferAmount(buffer)} stays reserved while this loan is open. Add ${formatExactUsdcShortfall(totalShortfall)} to your Oriel account to repay.`
        : `Missing ${formatExactUsdcShortfall(totalShortfall)} in your Oriel account for this repayment.`;
      return {
        canSubmit: false,
        reason: "insufficient-usdc",
        shortfall: totalShortfall,
        bufferCaused,
        message,
      };
    }
  }
  return {
    canSubmit: true,
    mode: "partial",
    shortfall: 0n,
    bufferCaused: false,
    request: {
      kind: "repay",
      loanId: input.loanId,
      amount: formatAmount7Plain(effective),
    },
  };
}

export interface BorrowMoreProjection {
  draw: bigint;
  fee: bigint;
  projectedDebt: bigint;
  projectedLtvBps: number;
  projectedLiqNav: bigint;
  maxAdditionalDraw: bigint;
  overMaxLtv: boolean;
  overPoolCash: boolean;
}

/**
 * Pure projection for Vault "Borrow more":
 * Always pass real anchored NAV (never scrubbed preview NAV).
 * Includes the 25 bps (0.25%) ceiling origination fee matching oriel-market/src/loans.rs.
 */
export function computeBorrowMoreProjection(input: {
  currentDebt: bigint;
  pledgedShares: bigint;
  navPrice: bigint;
  additionalDraw: bigint;
  originationBps?: number;
  maxLtvBps?: number;
  liquidationLtvBps?: number;
  availableCash: bigint;
}): BorrowMoreProjection {
  const origBps = BigInt(input.originationBps ?? 25);
  const maxLtvBps = input.maxLtvBps ?? 8500;
  const liqLtvBps = input.liquidationLtvBps ?? 9000;

  const collateralValue = (input.pledgedShares * input.navPrice) / 10_000_000n;
  const maxTotalDebt = (collateralValue * BigInt(maxLtvBps)) / 10_000n;
  const debtHeadroom = maxTotalDebt > input.currentDebt ? maxTotalDebt - input.currentDebt : 0n;
  const maxByLtv = (debtHeadroom * 10_000n) / (10_000n + origBps);
  let maxAdditionalDraw = input.availableCash;
  if (maxByLtv < input.availableCash) {
    maxAdditionalDraw = maxByLtv;
  }

  const draw = input.additionalDraw > 0n ? input.additionalDraw : 0n;
  const fee = draw > 0n ? (draw * origBps + 9_999n) / 10_000n : 0n;
  const projectedDebt = input.currentDebt + draw + fee;
  const projectedLtvBps = computeLtvBps(projectedDebt, input.pledgedShares, input.navPrice);
  const projectedLiqNav = computeLiquidationNav(projectedDebt, input.pledgedShares, liqLtvBps);

  return {
    draw,
    fee,
    projectedDebt,
    projectedLtvBps,
    projectedLiqNav,
    maxAdditionalDraw,
    overMaxLtv: draw > 0n && (projectedLtvBps > maxLtvBps || draw > maxByLtv),
    overPoolCash: draw > input.availableCash,
  };
}

export interface WithdrawLimitSummary {
  maxWithdrawableNow: bigint;
  cashLimited: boolean;
  exceedsPosition: boolean;
  exceedsPoolCash: boolean;
}

export function computeWithdrawLimits(input: {
  requested: bigint;
  allMode: boolean;
  positionValue: bigint;
  availableCash: bigint;
}): WithdrawLimitSummary {
  const target = input.allMode ? input.positionValue : input.requested;
  let maxWithdrawableNow = input.availableCash;
  if (input.positionValue < input.availableCash) {
    maxWithdrawableNow = input.positionValue;
  }
  const cashLimited = input.positionValue > input.availableCash;
  const exceedsPosition = !input.allMode && target > input.positionValue;
  const exceedsPoolCash = target > input.availableCash;

  return {
    maxWithdrawableNow,
    cashLimited,
    exceedsPosition,
    exceedsPoolCash,
  };
}

/** Shows the declined message only for wallet-rejected; otherwise preserves the actual error message. */
export function resolveSignFailureNotice(reason: string, message: string): string {
  if (reason === "wallet-rejected") {
    return "Wallet signature was declined. Nothing moved.";
  }
  return message;
}

export type MoveInDisplayPhase =
  | "checking"
  | "wrong-network"
  | "server-disabled"
  | "rate-limited"
  | "funding"
  | "fund"
  | "sign-trustlines"
  | "move-in"
  | "landed"
  | "done";

export interface MoveInStateInput {
  wrongNetwork: boolean;
  checking: boolean;
  fundingInProgress: boolean;
  rateLimitSeconds: number;
  justLanded: boolean;
  explicitAddMore: boolean;
  onboardStatus: OnboardStatus | undefined;
  accountDeployed: boolean;
  walletShares: bigint | null;
  accountShares: bigint | null;
  hasActiveLoan: boolean;
  hasTriggeredPostThisSession: boolean;
}

export interface ResolvedMoveInState {
  phase: MoveInDisplayPhase;
  resumed: boolean;
  skippedFundingBecauseWalletFunded: boolean;
}

/**
 * Pure state resolver for Part B (Move in):
 * - An owner who already has ORSH in their wallet skips funding and lands on move-in, EXCEPT
 *   when the server is enabled, reports next === "fund", and the Oriel account is not deployed yet
 *   (so the server deploys and authorizes the account without minting a second grant).
 * - An owner who already has shares in Oriel (or an active loan) sees Vault ("done") unless they
 *   just landed a Move in tx or explicitly opened Move in to add more shares.
 * - Detects when a user refreshed partway through setup ("resumed").
 */
export function resolveMoveInState(input: MoveInStateInput): ResolvedMoveInState {
  if (input.wrongNetwork) {
    return { phase: "wrong-network", resumed: false, skippedFundingBecauseWalletFunded: false };
  }
  if (input.justLanded) {
    return { phase: "landed", resumed: false, skippedFundingBecauseWalletFunded: false };
  }
  if (input.fundingInProgress) {
    return { phase: "funding", resumed: false, skippedFundingBecauseWalletFunded: false };
  }
  if (input.checking) {
    return { phase: "checking", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  const walletShares = input.walletShares ?? 0n;
  const accountShares = input.accountShares ?? 0n;

  if (!input.explicitAddMore && (accountShares > 0n || input.hasActiveLoan)) {
    return { phase: "done", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  // If wallet holds ORSH, check whether the Oriel account still needs deploy/auth via server first
  const needsAccountPrep =
    Boolean(input.onboardStatus?.enabled) &&
    input.onboardStatus?.enabled &&
    input.onboardStatus.next === "fund" &&
    !input.accountDeployed;

  if (input.rateLimitSeconds > 0 && (walletShares <= 0n || needsAccountPrep)) {
    return { phase: "rate-limited", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  if (walletShares > 0n && !needsAccountPrep) {
    const serverNext = input.onboardStatus?.enabled ? input.onboardStatus.next : null;
    const skippedFundingBecauseWalletFunded = !input.explicitAddMore && serverNext !== "move-in";
    const resumed =
      !input.explicitAddMore && !input.hasTriggeredPostThisSession && serverNext === "move-in";
    return {
      phase: "move-in",
      resumed,
      skippedFundingBecauseWalletFunded,
    };
  }

  if (walletShares > 0n && needsAccountPrep) {
    return { phase: "fund", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  if (input.explicitAddMore) {
    return { phase: "move-in", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  if (!input.onboardStatus) {
    return { phase: "checking", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  if (!input.onboardStatus.enabled) {
    return { phase: "server-disabled", resumed: false, skippedFundingBecauseWalletFunded: false };
  }

  const next = input.onboardStatus.next;
  if (next === "done") {
    return { phase: "done", resumed: false, skippedFundingBecauseWalletFunded: false };
  }
  if (next === "sign-trustlines") {
    return {
      phase: "sign-trustlines",
      resumed: !input.hasTriggeredPostThisSession,
      skippedFundingBecauseWalletFunded: false,
    };
  }
  if (next === "move-in") {
    return {
      phase: "move-in",
      resumed: !input.hasTriggeredPostThisSession,
      skippedFundingBecauseWalletFunded: false,
    };
  }
  return { phase: "fund", resumed: false, skippedFundingBecauseWalletFunded: false };
}

export function labelForOnboardStep(stepId: string, grant?: OnboardGrant): string {
  const key = stepId.toLowerCase();
  if (key === "fund-wallet" || key === "friendbot") {
    return "Fund wallet with testnet XLM";
  }
  if (key === "deploy-account" || key === "deploy") {
    return "Deploy your Oriel account";
  }
  if (key === "authorize-account" || key === "auth-account") {
    return "Authorize Oriel account for test ORSH";
  }
  if (key === "record-existing-grant") {
    return "Record existing test asset grant";
  }
  if (key === "trustlines") {
    return "Wallet trustlines confirmed";
  }
  if (key === "grant-account-usdc") {
    return grant
      ? `Send ${formatGrantAmount(grant.accountUsdc)} test USDC to your Oriel account`
      : "Send test USDC to your Oriel account";
  }
  if (key === "grant-wallet-assets") {
    return grant
      ? `Authorize wallet, mint ${formatGrantAmount(grant.shares)} test ORSH & send ${formatGrantAmount(grant.walletUsdc)} test USDC`
      : "Authorize wallet, mint test ORSH & send test USDC";
  }
  return stepId
    .replaceAll("-", " ")
    .replaceAll("_", " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

export interface PoolRateModelParams {
  baseBps: number;
  slope1Bps: number;
  slope2Bps: number;
  kinkBps: number;
}

/**
 * Matches contracts/oriel-market/src/math.rs `compute_rate_bps`:
 * `base_bps + ceil(slope1_bps * min(u, k) + slope2_bps * max(u - k, 0))`
 * with utilization `u` and kink `k` as fractions of 1.
 */
export function computeBorrowAprBps(
  utilizationPct: number,
  params: PoolRateModelParams,
): number {
  const u = Math.min(1, Math.max(0, utilizationPct / 100));
  if (u <= 0) return params.baseBps;
  const k = Math.min(1, Math.max(0, params.kinkBps / 10_000));
  const rawVariable =
    u <= k ? params.slope1Bps * u : params.slope1Bps * k + params.slope2Bps * (u - k);
  const variableBps = Math.ceil(rawVariable - 1e-9);
  return params.baseBps + Math.max(0, variableBps);
}

export function computeBorrowAprPct(
  utilizationPct: number,
  params: PoolRateModelParams,
): number {
  return computeBorrowAprBps(utilizationPct, params) / 100;
}

export function computeSupplyAprBps(
  borrowAprBps: number,
  utilizationBps: number,
  reserveFactorBps: number,
): number {
  return Math.floor(
    (borrowAprBps * utilizationBps * (10_000 - reserveFactorBps)) / 100_000_000,
  );
}

export function formatWaitSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  if (clamped < 60) return `${clamped}s`;
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export async function fetchOnboardStatus(owner: string): Promise<OnboardStatus> {
  const response = await fetch(`/api/onboard?owner=${encodeURIComponent(owner)}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    try {
      const payload = (await response.json()) as OnboardStatus;
      if (typeof payload === "object" && payload !== null && "enabled" in payload) {
        return payload;
      }
    } catch {
      // Fall through to generic status message
    }
    return {
      enabled: false,
      reason: `Onboarding status unavailable (HTTP ${response.status}).`,
    };
  }
  return (await response.json()) as OnboardStatus;
}

export async function postOnboard(owner: string): Promise<OnboardResult> {
  try {
    const response = await fetch("/api/onboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ owner }),
    });
    return (await response.json()) as OnboardResult;
  } catch {
    return {
      kind: "failed",
      message: "Could not reach the onboarding service. Check your connection and retry.",
    };
  }
}
