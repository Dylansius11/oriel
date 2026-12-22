import type { Autopilot } from "@oriel/sdk";
import { type ProtectionProjection, projectProtection } from "@oriel/sdk/autopilot";
import tier2Receipts from "../../../../../../deployments/testnet-tier2-receipts.json";
import { formatNav, formatUnits, formatUsdc, parseUnits, shortenAddress } from "../../format";
import type { OwnerActionRequest } from "../owner-call-machine";
import { V03_MANIFEST } from "../v03-proofs";
import { computeRepayShortfall, formatAmount7Plain, formatExactUsdcShortfall } from "../wave1-logic";

export const USDC_UNIT = 10_000_000n;
export const DEFAULT_PROTECT_WARNING_BPS = V03_MANIFEST.assetConfig.warning_bps; // 8700
export const PROTECT_MIN_WARNING_BPS = V03_MANIFEST.assetConfig.max_ltv_bps; // 8500
export const PROTECT_LIQUIDATION_BPS = V03_MANIFEST.assetConfig.liquidation_bps; // 9000
export const PROTECT_HELPER_ADDRESS = V03_MANIFEST.roles.keeper;

const SAFE_STRATEGY_ADDRESS = V03_MANIFEST.contracts["safe-strategy"].contractId;
const ZENEX_STRATEGY_ADDRESS = tier2Receipts.contracts["zenex-strategy"];

export type ProtectArmingMode =
  | "unarmed-ready"
  | "unarmed-locked"
  | "armed-editable"
  | "armed-locked";

export function resolveProtectArmingMode(input: {
  hasOpenLoan: boolean;
  policy: Autopilot | null;
}): ProtectArmingMode {
  const isArmed = Boolean(input.policy?.enabled);
  if (isArmed) {
    return input.hasOpenLoan ? "armed-locked" : "armed-editable";
  }
  return input.hasOpenLoan ? "unarmed-locked" : "unarmed-ready";
}

export interface ProtectPrefill {
  bufferInput: string;
  perCallInput: string;
  dailyCapInput: string;
  warningBps: number;
}

/**
 * Prefills sensible Protect limits from the account's live USDC balance.
 * On the standard 6,000 test USDC grant, reserves 4,000 for Protect (2,000 per rescue,
 * 4,000 daily) while leaving 2,000 idle test USDC available for Earn strategies.
 */
export function computeProtectPrefill(accountUsdc: bigint | null): ProtectPrefill {
  const balance = accountUsdc ?? 0n;
  if (balance <= 0n) {
    return {
      bufferInput: "4000",
      perCallInput: "2000",
      dailyCapInput: "4000",
      warningBps: DEFAULT_PROTECT_WARNING_BPS,
    };
  }

  let bufferRaw: bigint;
  if (balance >= 6_000n * USDC_UNIT) {
    // Reserve ~2/3 capped to a clean 4,000 default when around grant size, or half on large accounts
    bufferRaw =
      balance <= 10_000n * USDC_UNIT
        ? 4_000n * USDC_UNIT
        : ((balance / 2n) / (1_000n * USDC_UNIT)) * (1_000n * USDC_UNIT);
  } else if (balance >= 200n * USDC_UNIT) {
    // Round down to nearest 100 USDC, targeting ~2/3 of balance so some idle stays free
    const twoThirds = (balance * 2n) / 3n;
    const rounded = (twoThirds / (100n * USDC_UNIT)) * (100n * USDC_UNIT);
    bufferRaw = rounded > 0n ? rounded : balance;
  } else {
    bufferRaw = balance;
  }

  const perCallRaw =
    bufferRaw >= 200n * USDC_UNIT
      ? ((bufferRaw / 2n) / (100n * USDC_UNIT)) * (100n * USDC_UNIT) || bufferRaw / 2n
      : bufferRaw;
  const dailyCapRaw = bufferRaw;

  return {
    bufferInput: formatAmount7Plain(bufferRaw),
    perCallInput: formatAmount7Plain(perCallRaw > 0n ? perCallRaw : bufferRaw),
    dailyCapInput: formatAmount7Plain(dailyCapRaw),
    warningBps: DEFAULT_PROTECT_WARNING_BPS,
  };
}

export type ArmProtectValidation =
  | {
      canSubmit: true;
      buffer: bigint;
      perCall: bigint;
      dailyCap: bigint;
      warningBps: number;
      shortfall: 0n;
      request: Extract<OwnerActionRequest, { kind: "arm_protect" }>;
    }
  | {
      canSubmit: false;
      reason:
        | "loan-open"
        | "invalid-amount"
        | "daily-below-per-call"
        | "invalid-warning"
        | "insufficient-usdc";
      shortfall: bigint;
      message: string;
    };

/**
 * Validates Protect arming inputs against contract rules (contracts/oriel-account/src/tier1.rs):
 * - No active loan (AccountLocked)
 * - buffer > 0, perCall > 0, dailyCap >= perCall
 * - warningBps integer in [8500, 8999] (market uses max(warningBps, 8700))
 * - accountUsdc >= buffer
 */
export function validateArmProtectInput(input: {
  bufferInput: string;
  perCallInput: string;
  dailyCapInput: string;
  warningBps: number;
  accountUsdc: bigint | null;
  hasOpenLoan: boolean;
  checkBalance: boolean;
}): ArmProtectValidation {
  if (input.hasOpenLoan) {
    return {
      canSubmit: false,
      reason: "loan-open",
      shortfall: 0n,
      message: "Protect must be armed before borrowing. Close this loan to change Protect.",
    };
  }

  const buffer = parseUnits(input.bufferInput, 7);
  const perCall = parseUnits(input.perCallInput, 7);
  const dailyCap = parseUnits(input.dailyCapInput, 7);

  if (buffer === null || buffer <= 0n || perCall === null || perCall <= 0n || dailyCap === null || dailyCap <= 0n) {
    return {
      canSubmit: false,
      reason: "invalid-amount",
      shortfall: 0n,
      message: "Buffer, limit per rescue, and daily limit must each be greater than 0 test USDC.",
    };
  }

  if (dailyCap < perCall) {
    return {
      canSubmit: false,
      reason: "daily-below-per-call",
      shortfall: 0n,
      message: "Daily limit must be at least as large as the limit per rescue.",
    };
  }

  if (
    !Number.isInteger(input.warningBps) ||
    input.warningBps < PROTECT_MIN_WARNING_BPS ||
    input.warningBps >= PROTECT_LIQUIDATION_BPS
  ) {
    return {
      canSubmit: false,
      reason: "invalid-warning",
      shortfall: 0n,
      message: "Warning line must be between 85.00% and 89.99%.",
    };
  }

  if (input.checkBalance) {
    const shortfall = computeRepayShortfall(buffer, input.accountUsdc);
    if (shortfall > 0n) {
      return {
        canSubmit: false,
        reason: "insufficient-usdc",
        shortfall,
        message: `Missing ${formatExactUsdcShortfall(shortfall)} in your Oriel account to reserve a ${formatUsdc(buffer, 2)} buffer.`,
      };
    }
  }

  return {
    canSubmit: true,
    buffer,
    perCall,
    dailyCap,
    warningBps: input.warningBps,
    shortfall: 0n,
    request: {
      kind: "arm_protect",
      buffer,
      perCall,
      dailyCap,
      warningBps: input.warningBps,
    },
  };
}

export interface SimulatorNavPreset {
  id: "today" | "warning" | "survival" | "deep";
  label: string;
  nav: bigint;
}

export interface SimulatorNavBounds {
  minNav: bigint;
  maxNav: bigint;
  presets: ReadonlyArray<SimulatorNavPreset>;
}

/**
 * Computes the slider domain from today's NAV downward past both foreclosure lines,
 * plus deterministic scenario presets (Today, Warning, Survival line, Past Protect).
 */
export function computeSimulatorNavBounds(input: {
  anchoredNav: bigint;
  shares: bigint;
  debt: bigint;
  buffer: bigint;
  perCall: bigint;
  dailyCap: bigint;
  warningBps: number;
  liquidationBps: number;
}): SimulatorNavBounds {
  const maxNav = input.anchoredNav > 0n ? input.anchoredNav : 10_000_000n;
  const baseProj = projectProtection({
    shares: input.shares,
    debt: input.debt,
    nav: maxNav,
    warningBps: input.warningBps,
    liquidationBps: input.liquidationBps,
    buffer: input.buffer,
    perCall: input.perCall,
    dailyCap: input.dailyCap,
  });

  const liqWithout = baseProj.liquidationNavWithout;
  const liqWith = baseProj.liquidationNavWith;
  const lowestInteresting =
    liqWith > 0n
      ? liqWith
      : liqWithout > 0n
        ? liqWithout
        : (maxNav * 75n) / 100n;

  // Give ~6% room below the lower foreclosure threshold, clamped cleanly
  let minNav = (lowestInteresting * 93n) / 100n;
  const floorCap = (maxNav * 50n) / 100n;
  if (minNav < floorCap) minNav = floorCap;
  const maxFloor = (maxNav * 82n) / 100n;
  if (minNav > maxFloor) minNav = maxFloor;
  if (minNav < 1_000_000n) minNav = 1_000_000n;

  const clampNav = (candidate: bigint) => {
    if (candidate > maxNav) return maxNav;
    if (candidate < minNav) return minNav;
    return candidate;
  };

  // Warning preset: just below rescueNav (or 95.5% of maxNav)
  const warningNav =
    baseProj.rescueNav !== null && baseProj.rescueNav < maxNav
      ? clampNav(baseProj.rescueNav > 50_000n ? baseProj.rescueNav - 50_000n : baseProj.rescueNav)
      : clampNav((maxNav * 955n) / 1000n);

  // Survival preset: strictly between liqWith and liqWithout so Without is lost and With survives
  let survivalNav: bigint;
  if (liqWithout > 0n && liqWithout > liqWith) {
    if (liqWith > 0n) {
      survivalNav = clampNav((liqWithout + liqWith) / 2n);
    } else {
      // Buffer clears the entire loan; drop ~2% below liqWithout
      survivalNav = clampNav((liqWithout * 98n) / 100n);
    }
  } else if (liqWithout > 0n) {
    survivalNav = clampNav((liqWithout * 98n) / 100n);
  } else {
    survivalNav = clampNav((maxNav * 90n) / 100n);
  }

  // Deep drop preset: past liqWith so both loans cross foreclosure
  const deepNav =
    liqWith > 0n
      ? clampNav((liqWith * 96n) / 100n)
      : liqWithout > 0n
        ? clampNav((liqWithout * 94n) / 100n)
        : minNav;

  return {
    minNav,
    maxNav,
    presets: [
      { id: "today", label: "Today", nav: maxNav },
      { id: "warning", label: "Warning", nav: warningNav },
      { id: "survival", label: "Past foreclosure", nav: survivalNav },
      { id: "deep", label: "Past Protect", nav: deepNav },
    ],
  };
}

export type ProtectSimVerdict =
  | "no-loan"
  | "no-buffer"
  | "healthy"
  | "rescuing"
  | "saved"
  | "both-foreclosed";

export interface ProtectSimSummary {
  verdict: ProtectSimVerdict;
  headline: string;
  subline: string;
  withoutForeclosed: boolean;
  withForeclosed: boolean;
  withoutStatus: { label: string; tone: "ok" | "ochre" | "oxblood" };
  withStatus: { label: string; tone: "ok" | "ochre" | "oxblood" };
  totalSpent: bigint;
  bufferRemaining: bigint;
}

/**
 * Translates projectProtection output into plain-English verdicts that anyone can grasp
 * in five seconds without knowing LTV, while staying brutally honest when Protect cannot save it.
 */
export function summarizeProtectSimulation(input: {
  nav: bigint;
  debt: bigint;
  buffer: bigint;
  projection: ProtectionProjection;
  warningBps: number;
  liquidationBps: number;
}): ProtectSimSummary {
  const { nav, debt, buffer, projection, warningBps, liquidationBps } = input;
  const effectiveWarning = Math.max(warningBps, DEFAULT_PROTECT_WARNING_BPS);
  const totalSpent = projection.steps.reduce((acc, s) => acc + s.paid, 0n);
  const bufferRemaining = buffer > totalSpent ? buffer - totalSpent : 0n;

  if (debt <= 0n) {
    return {
      verdict: "no-loan",
      headline: "Enter a borrow amount to test a price drop.",
      subline: "With no active debt, neither path is exposed to foreclosure.",
      withoutForeclosed: false,
      withForeclosed: false,
      withoutStatus: { label: "No debt", tone: "ok" },
      withStatus: { label: "No debt", tone: "ok" },
      totalSpent: 0n,
      bufferRemaining: buffer,
    };
  }

  const withoutForeclosed = projection.ltvWithoutBps >= liquidationBps;
  const withForeclosed = projection.ltvWithBps >= liquidationBps;
  const withoutWarning = !withoutForeclosed && projection.ltvWithoutBps >= effectiveWarning;
  const withWarning = !withForeclosed && projection.ltvWithBps >= effectiveWarning;

  const withoutStatus = withoutForeclosed
    ? { label: "Foreclosed", tone: "oxblood" as const }
    : withoutWarning
      ? { label: "At risk", tone: "ochre" as const }
      : { label: "Healthy", tone: "ok" as const };

  const withStatus = withForeclosed
    ? { label: "Foreclosed", tone: "oxblood" as const }
    : totalSpent > 0n
      ? withWarning
        ? { label: "Rescued · Tight", tone: "ochre" as const }
        : { label: "Survives", tone: "ok" as const }
      : withWarning
        ? { label: "At risk", tone: "ochre" as const }
        : { label: "Healthy", tone: "ok" as const };

  const navText = `$${formatNav(nav)}`;
  const liqWithoutText =
    projection.liquidationNavWithout > 0n ? `$${formatNav(projection.liquidationNavWithout)}` : "None";
  const liqWithText =
    projection.liquidationNavWith > 0n
      ? `$${formatNav(projection.liquidationNavWith)}`
      : "cleared by buffer";

  if (buffer <= 0n) {
    return {
      verdict: "no-buffer",
      headline: withoutForeclosed
        ? `At ${navText}, a $0 buffer cannot stop foreclosure.`
        : "Set a Protect buffer above $0 to see the difference.",
      subline: `Without a reserved USDC buffer, both paths reach foreclosure at ${liqWithoutText}.`,
      withoutForeclosed,
      withForeclosed,
      withoutStatus,
      withStatus,
      totalSpent: 0n,
      bufferRemaining: 0n,
    };
  }

  if (withoutForeclosed && !withForeclosed) {
    return {
      verdict: "saved",
      headline: "The same price drop. One loan is lost, one survives.",
      subline:
        projection.liquidationNavWith > 0n
          ? `At ${navText}, the unprotected loan crosses foreclosure (${liqWithoutText}). Protect spent ${formatUsdc(totalSpent, 2)} from your buffer, keeping this loan open down to ${liqWithText}.`
          : `At ${navText}, the unprotected loan crosses foreclosure (${liqWithoutText}). Protect spent ${formatUsdc(totalSpent, 2)} to clear the debt before foreclosure.`,
      withoutForeclosed,
      withForeclosed,
      withoutStatus,
      withStatus,
      totalSpent,
      bufferRemaining,
    };
  }

  if (withoutForeclosed && withForeclosed) {
    return {
      verdict: "both-foreclosed",
      headline: `Past Protect's limit. Both loans would be foreclosed at ${navText}.`,
      subline:
        totalSpent > 0n
          ? `Protect spent ${formatUsdc(totalSpent, 2)} and pushed foreclosure from ${liqWithoutText} down to ${liqWithText}, but a deeper price drop still reaches foreclosure.`
          : `At ${navText}, the loan still crosses foreclosure at ${liqWithText}. Protect lowers risk only as far as your buffer and daily cap reach.`,
      withoutForeclosed,
      withForeclosed,
      withoutStatus,
      withStatus,
      totalSpent,
      bufferRemaining,
    };
  }

  if (totalSpent > 0n) {
    return {
      verdict: "rescuing",
      headline: `At ${navText}, Protect already repaid ${formatUsdc(totalSpent, 2)}.`,
      subline: `Both loans are still open, but the unprotected loan is approaching foreclosure (${liqWithoutText}) while Protect moved your floor to ${liqWithText}.`,
      withoutForeclosed,
      withForeclosed,
      withoutStatus,
      withStatus,
      totalSpent,
      bufferRemaining,
    };
  }

  return {
    verdict: "healthy",
    headline: `At ${navText}, both loans stay healthy.`,
    subline:
      projection.rescueNav !== null
        ? `Drag the price downward. Protect first triggers at $${formatNav(projection.rescueNav)}, before foreclosure at ${liqWithoutText}.`
        : `Drag the price downward to test against foreclosure at ${liqWithoutText}.`,
    withoutForeclosed,
    withForeclosed,
    withoutStatus,
    withStatus,
    totalSpent,
    bufferRemaining,
  };
}

export function formatStrategyName(address: string): string {
  if (address === SAFE_STRATEGY_ADDRESS) return "Safe";
  if (address === ZENEX_STRATEGY_ADDRESS) return "Zenex";
  return shortenAddress(address, 6, 4);
}

export function formatActivityTimestamp(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  const d = new Date(parsed);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const h = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  return `${y}-${mo}-${day} ${h}:${mi} UTC`;
}

export function formatShortUsdc(amount: bigint): string {
  const isWhole = amount % USDC_UNIT === 0n;
  return `$${formatUnits(amount, {
    decimals: 7,
    maxFractionDigits: isWhole ? 0 : 2,
    trimTrailingZeros: !isWhole,
  })}`;
}
