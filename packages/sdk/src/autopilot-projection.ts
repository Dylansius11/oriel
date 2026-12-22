import type { Amount7, BasisPoints, Nav7 } from "./domain.js";
import { manifest } from "./transaction-build.js";

const scale = 10_000_000n;
const bps = 10_000n;
const maxU32 = 0xffff_ffffn;
const min = (a: bigint, b: bigint) => a < b ? a : b;

export interface ProtectionInput {
  shares: Amount7;
  debt: Amount7;
  nav: Nav7;
  warningBps: BasisPoints;
  liquidationBps: BasisPoints;
  buffer: Amount7;
  perCall: Amount7;
  dailyCap: Amount7;
}

export interface ProtectionProjection {
  rescueNav: Nav7 | null;
  liquidationNavWithout: Nav7;
  liquidationNavWith: Nav7;
  ltvWithoutBps: BasisPoints;
  ltvWithBps: BasisPoints;
  steps: { nav: Nav7; paid: Amount7; ltvBeforeBps: BasisPoints; ltvAfterBps: BasisPoints }[];
}

/** Project the current NAV reading and the one-day rescue path, ignoring interest accrual. */
export function projectProtection({
  shares, debt, nav, warningBps, liquidationBps, buffer, perCall, dailyCap,
}: ProtectionInput): ProtectionProjection {
  if ([shares, debt, nav, buffer, perCall, dailyCap].some((value) => value < 0n)
    || !Number.isInteger(liquidationBps) || liquidationBps <= 0 || liquidationBps > 10_000
    || !Number.isInteger(warningBps) || warningBps < 0 || warningBps > 10_000) {
    throw new RangeError("Expected nonnegative raw amounts and valid basis points.");
  }
  const liquidation = BigInt(liquidationBps);
  const warning = BigInt(Math.max(warningBps, manifest.assetConfig.warning_bps));
  const valueAt = (price: Nav7) => shares * price / scale;
  const ltv = (principal: Amount7, value: Amount7) => principal === 0n ? 0
    : Number(value === 0n ? maxU32 : min(principal * bps / value, maxU32));
  // Invert floor(shares * NAV / scale), as the market does for liquidation_nav.
  const trigger = (principal: Amount7, threshold: bigint) => principal === 0n || shares === 0n ? 0n
    : ((principal * bps / threshold + 1n) * scale - 1n) / shares;

  let remaining = debt;
  let debtAtNav = debt;
  let budget = min(buffer, dailyCap);
  const steps: ProtectionProjection["steps"] = [];
  let rescueNav: Nav7 | null = null;
  // Assume a continuous fall from above warning and immediate bot action at each warning line.
  if (warningBps >= manifest.assetConfig.max_ltv_bps && warning < liquidation && perCall > 0n) {
    while (remaining > 0n && budget > 0n) {
      const price = trigger(remaining, warning);
      if (price <= trigger(remaining, liquidation)) break;
      rescueNav ??= price;
      const value = valueAt(price);
      const debtBefore = remaining;
      // Calls at the same NAV can be combined until they move LTV strictly below warning.
      const toLeaveWarning = remaining - (value * warning + bps - 1n) / bps + 1n;
      const paid = min(min(budget, remaining), (toLeaveWarning + perCall - 1n) / perCall * perCall);
      remaining -= paid;
      budget -= paid;
      if (price >= nav) {
        debtAtNav = remaining;
        steps.push({ nav: price, paid, ltvBeforeBps: ltv(debtBefore, value), ltvAfterBps: ltv(remaining, value) });
      }
    }
  }
  return {
    rescueNav,
    liquidationNavWithout: trigger(debt, liquidation),
    liquidationNavWith: trigger(remaining, liquidation),
    ltvWithoutBps: ltv(debt, valueAt(nav)),
    ltvWithBps: ltv(debtAtNav, valueAt(nav)),
    steps,
  };
}
