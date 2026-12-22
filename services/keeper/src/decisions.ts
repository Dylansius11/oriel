// Pure decisions of the Autopilot bot. No RPC and no clock: every input comes from chain reads.
// Amounts are 7-decimal integers, rates and LTV are basis points.

export const DUST = 1_0000000n; // below 1 USDC a position is an exit remainder
export const MIN_DEPOSIT = 10_0000000n; // above DUST, so a fresh deposit is never swept
export const MARGIN_BPS = 100;
export const COOLDOWN_SECS = 600;
const NAV_SCALE = 10_000_000n;

export interface Args {
  once: boolean;
  execute: boolean;
  intervalMs: number;
  foreclose: Set<bigint>;
}

export interface Policy {
  helper: string;
  enabled: boolean;
  warning_bps: number;
  buffer: bigint;
  per_call: bigint;
  daily_cap: bigint;
  day_spent: bigint;
  day_index: bigint;
}

export interface Health {
  state: string;
  debt: bigint;
  effective: bigint;
  price: bigint | null;
  ltvBps: number;
  pauseReason: string | null;
}

export interface AssetLimits {
  max_ltv_bps: number;
  warning_bps: number;
  liquidation_bps: number;
}

export interface Venue {
  address: string;
  name: string;
  /** Null when `rank_best_earn` omits the venue, i.e. the market does not allow it. */
  annualBps: number | null;
  simulated: boolean;
  cap: bigint;
  allocated: bigint;
  value: bigint;
  liquid: bigint;
}

export type Plan =
  | { action: "rescue"; amount: bigint }
  | { action: "withdraw" | "deposit"; venue: Venue; amount: bigint }
  | { action: "skip"; reason: string };

// `Math.min` does not take bigint.
const min = (...values: bigint[]) =>
  values.reduce((low, next) => {
    if (next < low) return next;
    return low;
  });
const skip = (reason: string) => ({ action: "skip" as const, reason });

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { once: false, execute: false, intervalMs: 30_000, foreclose: new Set() };
  for (const arg of argv) {
    const list = /^--foreclose=([1-9]\d*(?:,[1-9]\d*)*)$/.exec(arg)?.[1];
    const interval = Number(/^--interval-ms=(\d+)$/.exec(arg)?.[1]);
    if (arg === "--once") args.once = true;
    else if (arg === "--execute") args.execute = true;
    else if (list) for (const id of list.split(",")) args.foreclose.add(BigInt(id));
    else if (interval >= 5_000) args.intervalMs = interval;
    else throw new Error(`Unknown or invalid argument '${arg}'`);
  }
  return args;
}

/** D8: the bot serves only accounts that enabled Protect and named its own key. */
export function helperSkip(policy: Policy | null, helper: string): string | null {
  if (!policy) return "NoPolicy";
  if (!policy.enabled) return "PolicyDisabled";
  if (policy.helper !== helper) return "OtherHelper";
  return null;
}

/** D4. `limit` names the bound that produced `amount`, so a zero result says which one was reached. */
export function rescueAmount(policy: Policy, debt: bigint, today: bigint): { amount: bigint; limit: string } {
  const spent = today > policy.day_index ? 0n : policy.day_spent;
  const left = policy.daily_cap > spent ? policy.daily_cap - spent : 0n;
  const limits: [string, bigint][] = [
    ["PerCallLimit", policy.per_call],
    ["BufferExhausted", policy.buffer],
    ["DailyCapReached", left],
    ["NoDebt", debt],
  ];
  const [limit, amount] = limits.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { amount, limit };
}

export interface ProtectState {
  policy: Policy;
  health: Health;
  limits: AssetLimits;
  balance: bigint;
  venues: readonly Venue[];
  today: bigint;
}

/** `hold` means the loan needs attention, so the router must not move funds in this cycle. */
export function planProtect(s: ProtectState): Plan & { hold: boolean } {
  const { policy, health, limits, balance } = s;
  const wait = (reason: string) => ({ action: "skip" as const, reason, hold: true });
  if (health.state === "Closed") return { action: "skip", reason: "LoanClosed", hold: false };
  if (health.state === "Paused" || health.price === null) return wait(health.pauseReason ?? "Paused");

  // Same inequality as the market's `check_ltv_ge`; `health.ltv_bps` is rounded for display.
  const value = (health.effective * health.price) / NAV_SCALE;
  const threshold = Math.max(policy.warning_bps, limits.warning_bps);
  if (health.debt <= 0n || health.debt * 10_000n < value * BigInt(threshold)) {
    return { action: "skip", reason: "BelowWarning", hold: false };
  }
  if (policy.warning_bps < limits.max_ltv_bps || policy.warning_bps >= limits.liquidation_bps) {
    return wait("RescueNotAllowed(policy.warning_bps)");
  }

  const { amount, limit } = rescueAmount(policy, health.debt, s.today);
  if (amount <= 0n) return wait(limit);
  if (balance >= amount) return { action: "rescue", amount, hold: true };

  const [venue] = s.venues.filter((v) => v.value > 0n && v.liquid > 0n).sort((a, b) => (a.value < b.value ? 1 : -1));
  if (!venue) return wait("InsufficientBalance");
  return { action: "withdraw", venue, amount: min(amount - balance, venue.value, venue.liquid), hold: true };
}

export interface EarnState {
  venues: readonly Venue[];
  balance: bigint;
  /** Reserved for rescue: the router never deposits it. */
  buffer: bigint;
  /** Queued payments: the router never deposits them either. */
  queued: bigint;
  totalCap: bigint;
  totalAllocated: bigint;
  hold: boolean;
  /** Age of the newest StrategyAllocation event of this account, or null when none is recent. */
  movedSecondsAgo: number | null;
}

/** D5 to D7. One step per call: the next cycle derives the following step from chain state. */
export function planEarn(s: EarnState): Exclude<Plan, { action: "rescue" }> {
  if (s.hold) return skip("LoanNeedsAttention");

  const withdrawAll = (venue: Venue): Exclude<Plan, { action: "rescue" }> =>
    venue.liquid < venue.value ? skip("StrategyLiquidityLow") : { action: "withdraw", venue, amount: venue.value };

  // D6: finish an exit before anything else.
  const dust = s.venues.find((v) => v.allocated > 0n && v.value > 0n && v.value < DUST);
  if (dust) return withdrawAll(dust);

  // D5: a strategy is allowed by the owner (cap above zero) and by the market (ranked).
  const [best] = s.venues
    .flatMap((v) => (v.cap > 0n && v.annualBps !== null ? [{ venue: v, annualBps: v.annualBps }] : []))
    .sort((a, b) => b.annualBps - a.annualBps);

  const held = s.venues.filter((v) => v.value >= DUST);
  if (held.length > 0) {
    const worse = held.find(
      (v) => best && v.annualBps !== null && best.annualBps - v.annualBps >= MARGIN_BPS
    );
    if (!best || !worse) return skip("NoBetterRate");
    // A smaller cap on the target would leave part of the position idle after the move.
    if (best.venue.cap < worse.allocated) return skip("TargetCapTooSmall");
    if (s.movedSecondsAgo !== null && s.movedSecondsAgo < COOLDOWN_SECS) return skip("Cooldown");
    return withdrawAll(worse);
  }
  if (s.venues.some((v) => v.allocated > 0n)) return skip("AllocationNotCleared");

  if (!best) return skip("NoAllowedStrategy");
  const room = min(best.venue.cap, s.totalCap - s.totalAllocated);
  const amount = min(s.balance - s.buffer - s.queued, room);
  if (amount < MIN_DEPOSIT) return skip(room < MIN_DEPOSIT ? "CapReached" : "NoIdleFunds");
  return { action: "deposit", venue: best.venue, amount };
}

/** Foreclosure needs a loan id named on the command line. No list, no foreclosure. */
export function foreclosureSkip(loanId: bigint, health: Health, listed: ReadonlySet<bigint>): string | null {
  if (health.state === "Paused") return `Paused(${health.pauseReason ?? "unknown"})`;
  if (health.state !== "Foreclosable") return `NotForeclosable(${health.state})`;
  return listed.has(loanId) ? null : "NotListed";
}
