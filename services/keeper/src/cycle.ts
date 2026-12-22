// One keeper pass: Protect, then the Earn router, then named foreclosures.
// Each account gets at most one transaction per pass, so every next step comes from chain state.
import { Address, type Keypair, nativeToScVal, type rpc, xdr } from "@stellar/stellar-sdk";
import {
  type Call,
  type Outcome,
  type Pending,
  lastAllocationAge,
  prepareHelperTx,
  readContract,
  readInstance,
  settle,
  simulateCall,
  submitTracked,
  track,
  unitTag,
} from "./chain.js";
import { type RuntimeConfig, loadStrategies } from "./config.js";
import {
  type Args,
  type AssetLimits,
  type Health,
  type Plan,
  type Policy,
  type Venue,
  foreclosureSkip,
  helperSkip,
  planEarn,
  planProtect,
} from "./decisions.js";
import { forecloseLoan } from "./demo-actors.js";

export interface Context {
  server: rpc.Server;
  cfg: RuntimeConfig;
  args: Args;
  /** Set only for `--execute`. A dry run holds no key and signs nothing. */
  keypair?: Keypair;
  /** The address a policy must name for this bot to act. */
  helper: string;
  pending: Map<string, Pending>;
  log: (line: Record<string, unknown>) => void;
  signal?: AbortSignal;
}

interface LoanRecord {
  account: string;
  asset: string;
  close_reason: unknown;
}

interface HealthRecord {
  state: unknown;
  debt: bigint;
  effective: bigint;
  ltv_bps: number;
  nav: unknown;
  pause_reason?: number | null;
}

interface Loan extends LoanRecord {
  id: bigint;
}

interface Ledger {
  sequence: number;
  closeSecs: number;
}

type StrategyMarket = Pick<Venue, "name" | "address" | "annualBps" | "simulated" | "liquid">;

const PAUSE_REASONS: Record<number, string> = { 302: "NavStale", 307: "CollateralFrozen" };

const u64 = (value: bigint) => nativeToScVal(value, { type: "u64" });
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });
const addr = (value: string) => new Address(value).toScVal();

function enumTag(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && typeof v[0] === "string") return v[0];
  if (v && typeof v === "object" && "tag" in v) return String(v.tag);
  return String(v);
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Read a view that must succeed. A failure aborts only the account or loan being served. */
async function view<T>(ctx: Context, contractId: string, method: string, ...args: xdr.ScVal[]): Promise<T> {
  const res = await readContract<T>(
    ctx.server,
    ctx.cfg.manifest.roles.keeper,
    ctx.cfg.networkPassphrase,
    contractId,
    method,
    ...args
  );
  if (!res.ok) throw new Error(`${method}: ${res.name ?? res.error.split("\n")[0]}`);
  return res.value;
}

async function readHealth(ctx: Context, loanId: bigint): Promise<Health> {
  const raw = await view<HealthRecord>(ctx, ctx.cfg.manifest.contracts["oriel-market"].contractId, "health", u64(loanId));
  const nav = Array.isArray(raw.nav) && raw.nav[0] === "Some" ? (raw.nav[1] as { price: bigint }) : null;
  return {
    state: enumTag(raw.state),
    debt: raw.debt,
    effective: raw.effective,
    price: nav?.price ?? null,
    ltvBps: raw.ltv_bps,
    pauseReason: raw.pause_reason ? (PAUSE_REASONS[raw.pause_reason] ?? `ContractError#${raw.pause_reason}`) : null,
  };
}

/** Loan ids are sequential, so the first `LoanNotFound` ends the set. */
async function scanLoans(ctx: Context): Promise<Loan[]> {
  const loans: Loan[] = [];
  for (let id = 1n; ; id++) {
    const res = await readContract<LoanRecord>(
      ctx.server,
      ctx.cfg.manifest.roles.keeper,
      ctx.cfg.networkPassphrase,
      ctx.cfg.manifest.contracts["oriel-market"].contractId,
      "get_loan",
      u64(id)
    );
    if (!res.ok) {
      if (res.code !== 309) ctx.log({ loanId: id, action: "scan", skipReason: res.name ?? res.error });
      return loans;
    }
    loans.push({ ...res.value, id });
  }
}

/** Ranking and liquidity are the same for every account, so one read per pass is enough. */
async function readStrategyMarkets(ctx: Context): Promise<StrategyMarket[]> {
  const strategies = loadStrategies(ctx.cfg.manifest);
  const [, zenex] = strategies; // only Zenex implements `rank_best_earn`
  // Without a ranking the router stays put, but positions stay readable for Protect.
  const ranks = await view<{ strategy: string; annual_bps: number; simulated: boolean }[]>(
    ctx,
    zenex.address,
    "rank_best_earn",
    xdr.ScVal.scvVec(strategies.map((s) => addr(s.address)))
  ).catch((err) => {
    ctx.log({ action: "earn", skipReason: "RankUnavailable", error: message(err) });
    return [];
  });
  return Promise.all(
    strategies.map(async ({ name, address }) => {
      const rank = ranks.find((r) => r.strategy === address);
      return {
        name,
        address,
        annualBps: rank?.annual_bps ?? null,
        simulated: rank?.simulated ?? true,
        liquid: await view<bigint>(ctx, ctx.cfg.manifest.assets.usdc.contractId, "balance", addr(address)),
      };
    })
  );
}

function readVenues(ctx: Context, account: string, markets: StrategyMarket[]): Promise<Venue[]> {
  return Promise.all(
    markets.map(async (market) => {
      const record = await view<{ cap: bigint; allocated: bigint } | null | undefined>(
        ctx,
        account,
        "strategy_record",
        addr(market.address)
      );
      return {
        ...market,
        cap: record?.cap ?? 0n,
        allocated: record?.allocated ?? 0n,
        value: record ? await view<bigint>(ctx, market.address, "value", addr(account)) : 0n,
      };
    })
  );
}

function strategyCall(account: string, plan: Extract<Plan, { venue: Venue }>): Call {
  return {
    contractId: plan.venue.address,
    method: plan.action,
    args: [addr(account), i128(plan.amount)],
    padResources: plan.action === "withdraw",
  };
}

/** Simulate, and only with a key sign, enforce and submit. */
async function act(
  ctx: Context,
  ledger: Ledger,
  account: string,
  call: Call,
  line: Record<string, unknown>
): Promise<void> {
  const source = ctx.cfg.manifest.roles.keeper;
  const sim = await simulateCall(ctx.server, source, ctx.cfg.networkPassphrase, account, call);
  if (!sim.ok) return ctx.log({ ...line, skipReason: sim.reason });
  if (!ctx.keypair) return ctx.log({ ...line, status: "DRY_RUN" });

  const prepared = await prepareHelperTx(
    ctx.server,
    ctx.keypair,
    ctx.cfg.networkPassphrase,
    call,
    sim.entry,
    ledger.sequence
  );
  if (!prepared.ok) return ctx.log({ ...line, skipReason: prepared.reason });
  ctx.log({ ...line, ...(await submitTracked(ctx.server, ctx.pending, account, prepared.tx)) });
}

/** True while an earlier submission for `key` can still land; nothing new is sent until then. */
async function awaiting(ctx: Context, key: string, line: Record<string, unknown>): Promise<boolean> {
  const outcome: Outcome | null = await settle(ctx.server, ctx.pending, key);
  if (outcome) ctx.log({ ...line, action: "settle", ...outcome });
  return outcome?.status === "AWAITING";
}

async function serveAccount(
  ctx: Context,
  ledger: Ledger,
  account: string,
  loans: Loan[],
  markets: () => Promise<StrategyMarket[]>
): Promise<void> {
  if (await awaiting(ctx, account, { account })) return;

  const policy = (await view<Policy | null | undefined>(ctx, account, "autopilot_status")) ?? null;
  const notServed = helperSkip(policy, ctx.helper);
  if (!policy || notServed) return ctx.log({ account, action: "skip", skipReason: notServed });

  const balance = await view<bigint>(ctx, ctx.cfg.manifest.assets.usdc.contractId, "balance", addr(account));
  // Protect outranks Earn: a failing strategy read must not block a rescue from liquid USDC.
  let venues: Venue[] = [];
  let venueError: string | undefined;
  try {
    venues = await readVenues(ctx, account, await markets());
  } catch (err) {
    venueError = message(err);
  }

  let hold = false;
  for (const loan of loans) {
    const limits = await view<AssetLimits>(
      ctx,
      ctx.cfg.manifest.contracts["oriel-market"].contractId,
      "asset_config",
      addr(loan.asset)
    );
    const health = await readHealth(ctx, loan.id);
    const today = BigInt(Math.floor(ledger.closeSecs / 86_400));
    const plan = planProtect({ policy, health, limits, balance, venues, today });
    const line = { loanId: loan.id, account, action: "protect", ltvBps: health.ltvBps };
    hold ||= plan.hold;
    if (plan.action === "skip") {
      ctx.log({ ...line, skipReason: plan.reason });
      continue;
    }
    if (plan.action === "rescue") {
      const repay: Call = {
        contractId: ctx.cfg.manifest.contracts["oriel-market"].contractId,
        method: "repay",
        args: [u64(loan.id), addr(account), i128(plan.amount), unitTag("Rescue")],
      };
      return act(ctx, ledger, account, repay, { ...line, action: "protect_rescue", amount: plan.amount });
    }
    return act(ctx, ledger, account, strategyCall(account, plan), {
      ...line,
      action: "protect_withdraw",
      amount: plan.amount,
      strategy: plan.venue.name,
      simulated: plan.venue.simulated,
    });
  }

  if (venueError) return ctx.log({ account, action: "earn", skipReason: "StrategyReadFailed", error: venueError });
  const instance = await readInstance(ctx.server, account);
  const stored = (field: string) => (instance.get(field) as bigint | undefined) ?? 0n;
  const plan = planEarn({
    venues,
    balance,
    buffer: policy.buffer,
    queued: stored("QueuedTotal"),
    totalCap: stored("TotalStrategyCap"),
    totalAllocated: stored("TotalStrategyAlloc"),
    hold,
    movedSecondsAgo: venues.some((v) => v.allocated > 0n)
      ? await lastAllocationAge(ctx.server, account, ledger.sequence, ledger.closeSecs)
      : null,
  });
  if (plan.action === "skip") {
    return ctx.log({ account, action: "earn", skipReason: plan.reason, simulated: venues.some((v) => v.simulated) });
  }
  await act(ctx, ledger, account, strategyCall(account, plan), {
    account,
    action: `earn_${plan.action}`,
    strategy: plan.venue.name,
    annualBps: plan.venue.annualBps,
    amount: plan.amount,
    simulated: plan.venue.simulated,
  });
}

async function serveForeclosure(ctx: Context, loan: Loan): Promise<void> {
  const key = `loan:${loan.id}`;
  const base = { loanId: loan.id, account: loan.account, action: "foreclose" };
  if (await awaiting(ctx, key, base)) return;

  const health = await readHealth(ctx, loan.id);
  const line = { ...base, ltvBps: health.ltvBps, amount: health.debt };
  const reason = foreclosureSkip(loan.id, health, ctx.args.foreclose);
  if (reason) return ctx.log({ ...line, skipReason: reason });

  if (!ctx.args.execute) {
    const liquidatorUsdc = await view<bigint>(
      ctx,
      ctx.cfg.manifest.assets.usdc.contractId,
      "balance",
      addr(ctx.cfg.manifest.roles.liquidator)
    );
    return ctx.log({ ...line, status: "DRY_RUN", liquidatorUsdc });
  }

  try {
    const outcome = await forecloseLoan(ctx.cfg, loan.id, (tx) => track(ctx.pending, key, tx));
    ctx.pending.delete(key);
    ctx.log({
      ...line,
      status: outcome.status,
      txHash: outcome.txHash,
      skipReason: outcome.refusalName,
      receipt: outcome.returnValue,
    });
  } catch (err) {
    const sent = ctx.pending.get(key);
    ctx.log({ ...line, status: sent ? "UNKNOWN" : "FAILED", txHash: sent?.hash, error: message(err) });
  }
}

export async function runCycle(ctx: Context): Promise<void> {
  const latest = await ctx.server.getLatestLedger();
  const ledger = { sequence: latest.sequence, closeSecs: Number(latest.closeTime) };
  const log = ctx.log;
  const scoped: Context = {
    ...ctx,
    log: (line) => log({ mode: ctx.args.execute ? "execute" : "dry_run", ledger: ledger.sequence, ...line }),
  };

  const loans = await scanLoans(scoped);
  const open = loans.filter((loan) => enumTag(loan.close_reason) === "None");
  for (const loan of loans) {
    const closed = enumTag(loan.close_reason);
    if (closed !== "None") {
      scoped.log({ loanId: loan.id, account: loan.account, action: "skip", skipReason: `AlreadyClosed(${closed})` });
    }
  }

  let cached: Promise<StrategyMarket[]> | undefined;
  const markets = () => (cached ??= readStrategyMarkets(scoped));

  // D8: every account that ever borrowed; an account with only closed loans can still be routed.
  for (const account of new Set(loans.map((loan) => loan.account))) {
    if (ctx.signal?.aborted) return;
    try {
      await serveAccount(scoped, ledger, account, open.filter((loan) => loan.account === account), markets);
    } catch (err) {
      scoped.log({ account, action: "error", error: message(err) });
    }
  }

  // Protect ran first, so a rescuable loan is judged for foreclosure after its rescue.
  for (const loan of open) {
    if (ctx.signal?.aborted) return;
    try {
      await serveForeclosure(scoped, loan);
    } catch (err) {
      scoped.log({ loanId: loan.id, account: loan.account, action: "error", error: message(err) });
    }
  }

  for (const id of ctx.args.foreclose) {
    if (!open.some((loan) => loan.id === id)) {
      scoped.log({ loanId: id, action: "foreclose", skipReason: "ListedLoanNotOpen" });
    }
  }
}
