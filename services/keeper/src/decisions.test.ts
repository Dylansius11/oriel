import assert from "node:assert/strict";
import test from "node:test";
import {
  type EarnState,
  type Health,
  type Policy,
  type ProtectState,
  type Venue,
  foreclosureSkip,
  helperSkip,
  parseArgs,
  planEarn,
  planProtect,
  rescueAmount,
} from "./decisions.js";

const USDC = 10_000_000n;
const policy: Policy = {
  helper: "GHELPER",
  enabled: true,
  warning_bps: 8700,
  buffer: 20_000n * USDC,
  per_call: 20_000n * USDC,
  daily_cap: 40_000n * USDC,
  day_spent: 0n,
  day_index: 100n,
};
const limits = { max_ltv_bps: 8500, warning_bps: 8700, liquidation_bps: 9000 };
// 600,000 shares at NAV 0.9550 are worth 573,000 USDC; this debt is 87.49% of that.
const health: Health = {
  state: "AtRisk",
  debt: 501_312n * USDC,
  effective: 600_000n * USDC,
  price: 9_550_000n,
  ltvBps: 8749,
  pauseReason: null,
};
const protect: ProtectState = { policy, health, limits, balance: 30_000n * USDC, venues: [], today: 100n };

const safe: Venue = {
  address: "CSAFE",
  name: "safe",
  annualBps: 500,
  simulated: true,
  cap: 50_000n * USDC,
  allocated: 0n,
  value: 0n,
  liquid: 100_000n * USDC,
};
const zenex: Venue = { ...safe, address: "CZENEX", name: "zenex", annualBps: 850 };
const inSafe: Venue = { ...safe, allocated: 10_000n * USDC, value: 10_001n * USDC };
const earn: EarnState = {
  venues: [safe, zenex],
  balance: 30_000n * USDC,
  buffer: 20_000n * USDC,
  queued: 1_000n * USDC,
  totalCap: 100_000n * USDC,
  totalAllocated: 0n,
  hold: false,
  movedSecondsAgo: null,
};

test("rescue amount is bound by each limit in turn", () => {
  const amount = (change: Partial<Policy>, debt = 500_000n) =>
    rescueAmount({ ...policy, per_call: 100n, buffer: 100n, daily_cap: 100n, ...change }, debt, 100n);
  assert.deepEqual(amount({ per_call: 7n }), { amount: 7n, limit: "PerCallLimit" });
  assert.deepEqual(amount({ buffer: 8n }), { amount: 8n, limit: "BufferExhausted" });
  assert.deepEqual(amount({ day_spent: 91n }), { amount: 9n, limit: "DailyCapReached" });
  assert.deepEqual(amount({}, 6n), { amount: 6n, limit: "NoDebt" });
});

test("a new day resets the spent counter", () => {
  const spent = { ...policy, day_spent: policy.daily_cap };
  assert.equal(rescueAmount(spent, health.debt, 100n).amount, 0n);
  assert.equal(rescueAmount(spent, health.debt, 101n).amount, policy.per_call);
});

test("a zero rescue names the limit and holds the router", () => {
  const exhausted = planProtect({ ...protect, policy: { ...policy, buffer: 0n } });
  assert.deepEqual(exhausted, { action: "skip", reason: "BufferExhausted", hold: true });
  const spent = planProtect({ ...protect, policy: { ...policy, day_spent: policy.daily_cap } });
  assert.deepEqual(spent, { action: "skip", reason: "DailyCapReached", hold: true });
});

test("only an enabled policy naming this helper is served", () => {
  assert.equal(helperSkip(null, "GHELPER"), "NoPolicy");
  assert.equal(helperSkip({ ...policy, enabled: false }, "GHELPER"), "PolicyDisabled");
  assert.equal(helperSkip(policy, "GOTHER"), "OtherHelper");
  assert.equal(helperSkip(policy, "GHELPER"), null);
});

test("protect repays at the warning line and skips otherwise", () => {
  assert.deepEqual(planProtect(protect), { action: "rescue", amount: policy.per_call, hold: true });
  const reason = (change: Partial<ProtectState>) => {
    const plan = planProtect({ ...protect, ...change });
    return plan.action === "skip" ? plan.reason : plan.action;
  };
  assert.equal(reason({ health: { ...health, price: 10_000_000n } }), "BelowWarning");
  assert.equal(reason({ policy: { ...policy, warning_bps: 8800 } }), "BelowWarning");
  assert.equal(reason({ health: { ...health, state: "Paused", pauseReason: "NavStale" } }), "NavStale");
  assert.equal(reason({ health: { ...health, state: "Closed" } }), "LoanClosed");
  assert.equal(
    reason({ limits: { ...limits, max_ltv_bps: 8800 }, health: { ...health, price: 9_500_000n } }),
    "RescueNotAllowed(policy.warning_bps)"
  );
  assert.equal(reason({ balance: 0n }), "InsufficientBalance");
});

test("protect first withdraws what the raw balance is missing", () => {
  const plan = planProtect({ ...protect, balance: 5_000n * USDC, venues: [safe, { ...inSafe, value: 25_000n * USDC }] });
  assert.equal(plan.action, "withdraw");
  assert.equal(plan.action === "withdraw" && plan.amount, 15_000n * USDC);
});

test("foreclosure without a list does nothing", () => {
  const foreclosable = { ...health, state: "Foreclosable" };
  const none = parseArgs(["--once", "--execute"]).foreclose;
  assert.equal(none.size, 0);
  assert.equal(foreclosureSkip(2n, foreclosable, none), "NotListed");

  const listed = parseArgs(["--foreclose=3,5"]).foreclose;
  assert.equal(foreclosureSkip(2n, foreclosable, listed), "NotListed");
  assert.equal(foreclosureSkip(3n, foreclosable, listed), null);
  assert.equal(foreclosureSkip(3n, health, listed), "NotForeclosable(AtRisk)");
});

test("malformed arguments are refused instead of ignored", () => {
  for (const argv of [["--foreclose", "3"], ["--foreclose="], ["--foreclose=0"], ["--interval-ms=10"], ["--excute"]]) {
    assert.throws(() => parseArgs(argv), /Unknown or invalid argument/, argv.join(" "));
  }
});

test("Safe only never touches Zenex even when it pays more", () => {
  const venues = [safe, { ...zenex, cap: 0n }];
  assert.deepEqual(planEarn({ ...earn, venues }), { action: "deposit", venue: safe, amount: 9_000n * USDC });
  const holding = planEarn({ ...earn, venues: [inSafe, { ...zenex, cap: 0n }] });
  assert.deepEqual(holding, { action: "skip", reason: "NoBetterRate" });
});

test("both allowed exits the lower rate, and only past the margin and cooldown", () => {
  const venues = [inSafe, zenex];
  assert.deepEqual(planEarn({ ...earn, venues }), { action: "withdraw", venue: inSafe, amount: inSafe.value });
  assert.deepEqual(planEarn({ ...earn, venues, movedSecondsAgo: 599 }), { action: "skip", reason: "Cooldown" });
  assert.equal(planEarn({ ...earn, venues, movedSecondsAgo: 600 }).action, "withdraw");
  const close = planEarn({ ...earn, venues: [inSafe, { ...zenex, annualBps: 599 }] });
  assert.deepEqual(close, { action: "skip", reason: "NoBetterRate" });
  const small = planEarn({ ...earn, venues: [inSafe, { ...zenex, cap: 9_999n * USDC }] });
  assert.deepEqual(small, { action: "skip", reason: "TargetCapTooSmall" });
});

test("an interrupted move continues from chain state", () => {
  // Exit landed but left a remainder: sweep it, regardless of the cooldown.
  const dust = { ...safe, allocated: 10_000n * USDC, value: 396n };
  const sweep = planEarn({ ...earn, venues: [dust, zenex], movedSecondsAgo: 1 });
  assert.deepEqual(sweep, { action: "withdraw", venue: dust, amount: 396n });
  // Sweep landed, so `allocated` reads zero: deposit into the better venue.
  const deposit = planEarn({ ...earn, movedSecondsAgo: 1 });
  assert.deepEqual(deposit, { action: "deposit", venue: zenex, amount: 9_000n * USDC });
  // Units left that are worth nothing yet: no deposit while the allocation stands.
  const stuck = planEarn({ ...earn, venues: [{ ...dust, value: 0n }, zenex] });
  assert.deepEqual(stuck, { action: "skip", reason: "AllocationNotCleared" });
});

test("no deposit while a loan is at its warning LTV", () => {
  assert.deepEqual(planEarn({ ...earn, hold: true }), { action: "skip", reason: "LoanNeedsAttention" });
});

test("the rescue buffer and queued payments are never deposited", () => {
  const reserved = planEarn({ ...earn, balance: earn.buffer + earn.queued });
  assert.deepEqual(reserved, { action: "skip", reason: "NoIdleFunds" });
  const capped = planEarn({ ...earn, totalCap: 5_000n * USDC });
  assert.deepEqual(capped, { action: "deposit", venue: zenex, amount: 5_000n * USDC });
});
