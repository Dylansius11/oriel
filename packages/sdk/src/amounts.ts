import type { Amount7, BasisPoints, Nav7 } from "./domain.js";

const scale = 10_000_000n;
const maxI128 = (1n << 127n) - 1n;

/** Parse nonnegative display units without rounding or floating-point arithmetic. */
export function parseAmount7(input: string): Amount7 {
  if (!/^\d{1,32}(?:\.\d{1,7})?$/.test(input)) {
    throw new RangeError("Expected a decimal amount with at most seven fractional digits");
  }
  const [whole, fraction = ""] = input.split(".");
  const amount = BigInt(whole) * scale + BigInt(fraction.padEnd(7, "0"));
  if (amount > maxI128) throw new RangeError("Amount exceeds the Soroban i128 limit");
  return amount;
}

function formatDecimal(amount: bigint, places: number, unit: bigint): string {
  const absolute = amount < 0n ? -amount : amount;
  const whole = absolute / unit;
  const fraction = (absolute % unit).toString().padStart(places, "0").replace(/0+$/, "");
  return `${amount < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** Format all significant decimal digits in a seven-decimal amount. */
export function formatAmount7(amount: Amount7): string {
  return formatDecimal(amount, 7, scale);
}

export const formatNav7: (price: Nav7) => string = formatAmount7;

/** Format integer basis points as an exact percentage. */
export function formatBps(bps: BasisPoints): string {
  return `${formatDecimal(BigInt(bps), 2, 100n)}%`;
}
