const SCALE_7 = 10_000_000n;

function insertCommas(intPart: string): string {
  const negative = intPart.startsWith("-");
  const digits = negative ? intPart.slice(1) : intPart;
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return negative ? `-${formatted}` : formatted;
}

/**
 * Formats a 7-decimal Stellar bigint amount into an exact decimal string without floating point.
 */
export function formatUnits(
  amount: bigint,
  options: { decimals?: number; maxFractionDigits?: number; trimTrailingZeros?: boolean } = {},
): string {
  const decimals = options.decimals ?? 7;
  const maxFrac = options.maxFractionDigits ?? 2;
  const trim = options.trimTrailingZeros ?? false;

  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const factor = 10n ** BigInt(decimals);
  const whole = abs / factor;
  const remainder = abs % factor;

  const prefix = negative ? "-" : "";
  if (maxFrac === 0) {
    return `${prefix}${insertCommas(whole.toString())}`;
  }

  const rawFrac = remainder.toString().padStart(decimals, "0");
  let shownFrac =
    maxFrac >= decimals
      ? rawFrac.padEnd(maxFrac, "0")
      : rawFrac.slice(0, maxFrac);

  if (trim) {
    shownFrac = shownFrac.replace(/0+$/, "");
  }

  if (shownFrac.length === 0) {
    return `${prefix}${insertCommas(whole.toString())}`;
  }

  return `${prefix}${insertCommas(whole.toString())}.${shownFrac}`;
}

export function formatUsdc(amount: bigint, fractionDigits = 2): string {
  return `${formatUnits(amount, { decimals: 7, maxFractionDigits: fractionDigits })} USDC`;
}

export function formatShares(amount: bigint, fractionDigits = 0): string {
  return formatUnits(amount, {
    decimals: 7,
    maxFractionDigits: fractionDigits,
    trimTrailingZeros: fractionDigits > 0,
  });
}

export function formatNav(price: bigint): string {
  return formatUnits(price, { decimals: 7, maxFractionDigits: 4 });
}

export function formatBps(bps: number, fractionDigits = 2): string {
  const scaled = BigInt(Math.round(bps));
  const whole = scaled / 100n;
  const frac = (scaled % 100n).toString().padStart(2, "0").slice(0, fractionDigits);
  if (fractionDigits === 0) {
    return `${whole.toString()}%`;
  }
  return `${whole.toString()}.${frac}%`;
}

export function parseUnits(input: string, decimals = 7): bigint | null {
  const cleaned = input.replaceAll(",", "").trim();
  if (!cleaned) return 0n;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const [wholeStr, fracStr = ""] = cleaned.split(".");
  if (fracStr.length > decimals) {
    const truncated = fracStr.slice(0, decimals);
    return BigInt(wholeStr) * 10n ** BigInt(decimals) + BigInt(truncated);
  }
  const padded = fracStr.padEnd(decimals, "0");
  return BigInt(wholeStr) * 10n ** BigInt(decimals) + BigInt(padded || "0");
}

export function shortenAddress(address: string, head = 6, tail = 4): string {
  if (address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}...${address.slice(-tail)}`;
}

export function shortenHash(hash: string, head = 8, tail = 6): string {
  if (!hash) return "Simulation only";
  if (hash.length <= head + tail + 3) return hash;
  return `${hash.slice(0, head)}...${hash.slice(-tail)}`;
}

export function computeLtvBps(debt: bigint, collateralShares: bigint, navPrice: bigint): number {
  if (collateralShares <= 0n || navPrice <= 0n) return 0;
  const collateralValue = (collateralShares * navPrice) / SCALE_7;
  if (collateralValue <= 0n) return 0;
  const bps = (debt * 10_000n) / collateralValue;
  return Number(bps);
}

export function computeLiquidationNav(
  debt: bigint,
  collateralShares: bigint,
  liquidationBps = 9000,
): bigint {
  if (collateralShares <= 0n || debt <= 0n) return 0n;
  return (debt * 10_000n * SCALE_7) / (collateralShares * BigInt(liquidationBps));
}

export function computeMaxBorrow(
  collateralShares: bigint,
  navPrice: bigint,
  maxLtvBps = 8500,
  originationBps = 25,
): bigint {
  if (collateralShares <= 0n || navPrice <= 0n) return 0n;
  const collateralValue = (collateralShares * navPrice) / SCALE_7;
  const maxDebt = (collateralValue * BigInt(maxLtvBps)) / 10_000n;
  return (maxDebt * 10_000n) / BigInt(10_000 + originationBps);
}

export function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}
