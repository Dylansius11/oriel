import { Address, type rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { z } from "zod";
import tier2 from "../../../deployments/testnet-tier2-receipts.json" with { type: "json" };
import { deriveOrielAddress } from "./address.js";
import type { Amount7, BasisPoints, ContractAddress, Result, WalletSession } from "./domain.js";
import { buildOwnerCall, type OwnerCall, type OwnerCallBuildResult, type PreparedOwnerCall } from "./owner-call.js";
import { decodeSacBalance, sacBalanceKey } from "./sac-balances.js";
import { createTestnetReader } from "./testnet.js";
import { actionReadFailure, checkBuildSession, defaultServer, invalidBuild, manifest } from "./transaction-build.js";

export { getAutopilotActivity, type AutopilotActivity, type AutopilotEvent } from "./autopilot-activity.js";
export { projectProtection, type ProtectionInput, type ProtectionProjection } from "./autopilot-projection.js";

const source = { mode: "testnet", source: "testnet" } as const;
const market = manifest.contracts["oriel-market"].contractId;
const factory = manifest.contracts["oriel-factory"].contractId;
const usdc = manifest.assets.usdc;
const zenex = tier2.contracts["zenex-strategy"];
const venues = [
  { id: "safe-strategy", address: manifest.contracts["safe-strategy"].contractId, name: "Safe" },
  { id: "zenex-strategy", address: zenex, name: "Zenex" },
] as const;
const maxAmount = 10n ** 18n;
const amountSchema = z.bigint().nonnegative();
const recordSchema = z.object({ cap: amountSchema, allocated: amountSchema }).nullish();
const policyFloorSchema = z.object({ enabled: z.boolean(), buffer: amountSchema });
const rankSchema = z.array(z.object({
  strategy: z.string(), risk_label: z.string(), annual_bps: z.number().int().nonnegative(), simulated: z.literal(true),
}));

type ReadServer = Pick<rpc.Server, "simulateTransaction" | "getLedgerEntries">;
export interface AutopilotBuildOptions {
  server?: ReadServer & Pick<rpc.Server, "getAccount">;
}
export interface Strategy {
  id: string;
  address: ContractAddress;
  name: "Safe" | "Zenex";
  riskLabel: string;
  annualBps: BasisPoints;
  simulated: boolean;
}
export interface EarnPosition {
  strategy: ContractAddress;
  cap: Amount7;
  allocated: Amount7;
  value: Amount7;
}
export interface EarnPositions {
  idleUsdc: Amount7;
  positions: EarnPosition[];
}

/** Preserve the contract's allowlist-filtered ranking. No local rate estimates. */
export function getStrategies(
  { server = defaultServer }: { server?: Pick<rpc.Server, "simulateTransaction"> } = {},
): Promise<Result<Strategy[], "testnet">> {
  const read = createTestnetReader(manifest, server);
  const candidates = xdr.ScVal.scvVec(venues.map(({ address }) => new Address(address).toScVal()));
  return read(zenex, "rank_best_earn", [candidates], rankSchema, (ranks) => ranks.map((rank) => {
    const venue = venues.find(({ address }) => rank.strategy === address);
    if (!venue) throw new TypeError("Unexpected ranked strategy.");
    return { ...venue, riskLabel: rank.risk_label, annualBps: rank.annual_bps, simulated: rank.simulated };
  }));
}

function readFailure(reason: "invalid-input" | "rpc-unavailable" | "simulation-failed", message: string) {
  return { ...source, kind: "failed", stage: "read", reason, message } as const;
}

type AccountFunds = {
  balance: Amount7;
  buffer: Amount7;
  queued: Amount7;
  locked: boolean;
  totalCap: Amount7;
  totalAllocated: Amount7;
};

// The v0.3 binding has no views for QueuedTotal, LienCount or the aggregate cap/allocation.
async function readFunds(account: ContractAddress, server: ReadServer): Promise<Result<AccountFunds | null, "testnet">> {
  const instanceKey = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(account).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: xdr.ContractDataDurability.fromName("persistent"),
  }));
  const balanceKey = sacBalanceKey(usdc, account);
  let snapshot: rpc.Api.GetLedgerEntriesResponse;
  try {
    snapshot = await server.getLedgerEntries(instanceKey, balanceKey);
  } catch {
    return readFailure("rpc-unavailable", "Testnet RPC did not return the account ledger entries.");
  }
  try {
    const entry = (key: xdr.LedgerKey) => snapshot.entries.find(({ key: actual }) => actual.toXDR("base64") === key.toXDR("base64"))?.val;
    const instance = entry(instanceKey);
    if (instance === undefined) return { ...source, kind: "success", value: null };
    if (instance.type !== "contractData" || instance.value.val.type !== "scvContractInstance") {
      throw new TypeError("Unexpected Oriel account instance entry.");
    }
    const storage = new Map<string, xdr.ScVal>();
    for (const { key, val } of instance.value.val.instance.storage ?? []) {
      if (key.type !== "scvVec" || key.vec?.length !== 1 || key.vec[0].type !== "scvSymbol") continue;
      storage.set(key.vec[0].sym.toString(), val);
    }
    const readAmount = (key: string) => amountSchema.parse(storage.has(key) ? scValToNative(storage.get(key)!) : 0n);
    const policy = storage.get("RescuePolicy");
    const floor = policy ? policyFloorSchema.parse(scValToNative(policy)) : null;
    const liens = storage.get("LienCount");
    if (liens && liens.type !== "scvU32") throw new TypeError("Unexpected Oriel lien count entry.");
    return { ...source, kind: "success", value: {
      balance: decodeSacBalance(entry(balanceKey)).amount ?? 0n,
      buffer: floor?.enabled ? floor.buffer : 0n,
      queued: readAmount("QueuedTotal"),
      locked: !!liens && liens.u32 > 0,
      totalCap: readAmount("TotalStrategyCap"),
      totalAllocated: readAmount("TotalStrategyAlloc"),
    } };
  } catch {
    return readFailure("simulation-failed", "Testnet RPC returned an unexpected Oriel account entry.");
  }
}

function idleFunds({ balance, buffer, queued }: AccountFunds) {
  const idle = balance - buffer - queued;
  return idle > 0n ? idle : 0n;
}

function readStrategyRecord(read: ReturnType<typeof createTestnetReader>, account: ContractAddress, strategy: ContractAddress) {
  return read(account, "strategy_record", [new Address(strategy).toScVal()], recordSchema, (record) => record ?? null);
}

function readStrategyValue(read: ReturnType<typeof createTestnetReader>, account: ContractAddress, strategy: ContractAddress) {
  return read(strategy, "value", [new Address(account).toScVal()], amountSchema, (value, ledger) => ({ value, ledger }));
}

/** Only configured records are listed, even when their cap or position value is zero. */
export async function getEarnPositions(
  account: ContractAddress, { server = defaultServer }: { server?: ReadServer } = {},
): Promise<Result<EarnPositions, "testnet">> {
  if (!StrKey.isValidContract(account)) return readFailure("invalid-input", "Expected a Stellar C-address account.");
  const read = createTestnetReader(manifest, server);
  const registered = await read(factory, "is_oriel_account", [new Address(account).toScVal()], z.boolean(), (value) => value);
  if (registered.kind !== "success") return registered;
  const empty: EarnPositions = { idleUsdc: 0n, positions: [] };
  if (!registered.value) return { ...source, kind: "success", value: empty };
  const funds = await readFunds(account, server);
  if (funds.kind !== "success") return funds;
  if (!funds.value) return readFailure("simulation-failed", "The registered Oriel account ledger entry is unavailable.");
  const results = await Promise.all(venues.map(async ({ address: strategy }) => {
    const record = await readStrategyRecord(read, account, strategy);
    if (record.kind !== "success") return record;
    if (!record.value) return { ...source, kind: "success", value: null } as const;
    const value = await readStrategyValue(read, account, strategy);
    if (value.kind !== "success") return value;
    return { ...source, kind: "success", value: { strategy, ...record.value, value: value.value.value } } as const;
  }));
  const positions: EarnPosition[] = [];
  for (const result of results) {
    if (result.kind !== "success") return result;
    if (result.value) positions.push(result.value);
  }
  return { ...source, kind: "success", value: { idleUsdc: idleFunds(funds.value), positions } };
}

export interface ArmProtectInput {
  buffer: Amount7;
  perCall: Amount7;
  dailyCap: Amount7;
  warningBps: BasisPoints;
}

async function prepareContext(session: WalletSession, options: AutopilotBuildOptions | undefined) {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  const account = deriveOrielAddress(session.owner, manifest);
  const server = options?.server ?? defaultServer;
  const funds = await readFunds(account, server);
  if (funds.kind !== "success") return actionReadFailure(funds);
  if (!funds.value) return invalidBuild("Deploy your Oriel account first.");
  return { kind: "context", account, funds: funds.value, read: createTestnetReader(manifest, server) } as const;
}

async function setPolicy(session: WalletSession, input: ArmProtectInput | null, options?: AutopilotBuildOptions): Promise<OwnerCallBuildResult> {
  const helper = manifest.roles.keeper;
  if (helper === session.owner) return invalidBuild("The Protect helper must be different from the account owner.");
  if (input) {
    const { buffer, perCall, dailyCap, warningBps } = input;
    if (buffer <= 0n || perCall <= 0n || dailyCap < perCall || buffer > maxAmount || dailyCap > maxAmount) {
      return invalidBuild("Protect buffer and per-rescue limit must be positive, and the daily cap must cover one rescue. Amounts must not exceed the contract maximum.");
    }
    if (!Number.isInteger(warningBps) || warningBps < manifest.assetConfig.max_ltv_bps || warningBps >= manifest.assetConfig.liquidation_bps) {
      return invalidBuild(`Protect warning must be at least ${manifest.assetConfig.max_ltv_bps} bps and below ${manifest.assetConfig.liquidation_bps} bps for this market.`);
    }
  }
  const context = await prepareContext(session, options);
  if (context.kind !== "context") return context;
  const { balance, queued, locked } = context.funds;
  if (locked) return invalidBuild("Close the active loan before changing Protect.");
  if (input && balance < input.buffer + queued) return invalidBuild("The Protect buffer plus queued payments exceeds the account's current USDC balance.");
  const call: OwnerCall = { tag: "SetAutopilotPolicy", values: [{
    helper, enabled: input !== null, warning_bps: input?.warningBps ?? 0,
    buffer: input?.buffer ?? 0n, per_call: input?.perCall ?? 0n, daily_cap: input?.dailyCap ?? 0n,
    day_spent: 0n, day_index: 0n,
  }] };
  return buildOwnerCall(session, call, options);
}

export function buildArmProtect(session: WalletSession, input: ArmProtectInput, options?: AutopilotBuildOptions): Promise<OwnerCallBuildResult> {
  return setPolicy(session, input, options);
}

export function buildDisarmProtect(session: WalletSession, options?: AutopilotBuildOptions): Promise<OwnerCallBuildResult> {
  return setPolicy(session, null, options);
}

export interface EarnLimitInput { strategy: string; cap: Amount7; totalCap: Amount7 }
export interface StrategyAmountInput { strategy: string; amount: Amount7 }
export type StrategyWithdrawInput = StrategyAmountInput | { strategy: string; all: true };

function strategyAddress(input: string) {
  return venues.find(({ id }) => id === input)?.address ?? (StrKey.isValidContract(input) ? input : null);
}

function allowedStrategy(read: ReturnType<typeof createTestnetReader>, strategy: ContractAddress) {
  return read(market, "strategy_allowed", [new Address(strategy).toScVal()], z.boolean(), (value) => value);
}

export async function buildSetEarnLimit(session: WalletSession, input: EarnLimitInput, options?: AutopilotBuildOptions): Promise<OwnerCallBuildResult> {
  const strategy = strategyAddress(input.strategy);
  if (!strategy) return invalidBuild("Expected a strategy ID or Stellar C-address.");
  const { cap, totalCap } = input;
  if (cap < 0n || cap > maxAmount || totalCap < 0n || totalCap > maxAmount) return invalidBuild("Earn caps must be nonnegative and within the contract maximum.");
  const context = await prepareContext(session, options);
  if (context.kind !== "context") return context;
  const { account, funds, read } = context;
  if (funds.locked) return invalidBuild("Close the active loan before changing Earn limits.");
  if (totalCap < funds.totalAllocated) return invalidBuild("The total Earn cap cannot be below the amount already allocated across strategies.");
  const record = await readStrategyRecord(read, account, strategy);
  if (record.kind !== "success") return actionReadFailure(record);
  if (cap < (record.value?.allocated ?? 0n)) return invalidBuild("The strategy cap cannot be below the amount already allocated to it.");
  if (cap > 0n) {
    const allowed = await allowedStrategy(read, strategy);
    if (allowed.kind !== "success") return actionReadFailure(allowed);
    if (!allowed.value) return invalidBuild("This strategy is not on the market allowlist.");
  }
  return buildOwnerCall(session, { tag: "SetStrategyCap", values: [strategy, cap, totalCap] }, options);
}

export async function buildStrategyDeposit(session: WalletSession, input: StrategyAmountInput, options?: AutopilotBuildOptions): Promise<OwnerCallBuildResult> {
  const strategy = strategyAddress(input.strategy);
  if (!strategy) return invalidBuild("Expected a strategy ID or Stellar C-address.");
  const { amount } = input;
  if (amount <= 0n || amount > maxAmount) return invalidBuild("Deposit must be positive and within the contract maximum.");
  const context = await prepareContext(session, options);
  if (context.kind !== "context") return context;
  const { account, funds, read } = context;
  if (amount > idleFunds(funds)) return invalidBuild("Deposit exceeds idle USDC after reserving Protect and queued payments.");
  const record = await readStrategyRecord(read, account, strategy);
  if (record.kind !== "success") return actionReadFailure(record);
  if (!record.value?.cap) return invalidBuild("Set a positive Earn cap before depositing in this strategy.");
  if (amount + record.value.allocated > record.value.cap) return invalidBuild("Deposit would exceed the strategy cap.");
  if (amount + funds.totalAllocated > funds.totalCap) return invalidBuild("Deposit would exceed the total Earn cap.");
  const allowed = await allowedStrategy(read, strategy);
  if (allowed.kind !== "success") return actionReadFailure(allowed);
  if (!allowed.value) return invalidBuild("This strategy is not on the market allowlist.");
  return buildOwnerCall(session, { tag: "StrategyDeposit", values: [strategy, amount] }, options);
}

export type StrategyWithdrawResult = Exclude<OwnerCallBuildResult, PreparedOwnerCall> | (PreparedOwnerCall & {
  withdrawal: { strategy: ContractAddress; requested: Amount7; fullExit: boolean; quotedValue: Amount7; quoteLedger: number };
});

/** After a full exit lands, re-read getEarnPositions before offering to withdraw any remainder. */
export async function buildStrategyWithdraw(session: WalletSession, input: StrategyWithdrawInput, options?: AutopilotBuildOptions): Promise<StrategyWithdrawResult> {
  const strategy = strategyAddress(input.strategy);
  if (!strategy) return invalidBuild("Expected a strategy ID or Stellar C-address.");
  if ("amount" in input && (input.amount <= 0n || input.amount > maxAmount)) return invalidBuild("Withdrawal must be positive and within the contract maximum.");
  const context = await prepareContext(session, options);
  if (context.kind !== "context") return context;
  const { account, read } = context;
  const record = await readStrategyRecord(read, account, strategy);
  if (record.kind !== "success") return actionReadFailure(record);
  if (!record.value) return invalidBuild("There is no Earn record for this strategy.");
  const quote = await readStrategyValue(read, account, strategy);
  if (quote.kind !== "success") return actionReadFailure(quote);
  const { value: quotedValue, ledger: quoteLedger } = quote.value;
  if (quotedValue === 0n) return invalidBuild("There is no USDC value to withdraw from this strategy.");
  const fullExit = "all" in input;
  const requested = "amount" in input ? input.amount : quotedValue;
  if (requested > quotedValue) return invalidBuild("Withdrawal exceeds the strategy's current position value.");
  if (requested > maxAmount) return invalidBuild("Withdrawal exceeds the contract maximum. Enter a smaller amount.");
  const liquid = await read(usdc.contractId, "balance", [new Address(strategy).toScVal()], amountSchema, (value) => value);
  if (liquid.kind !== "success") return actionReadFailure(liquid);
  if (requested > liquid.value) return invalidBuild("This strategy does not have enough liquid USDC for the withdrawal.");
  const result = await buildOwnerCall(session, { tag: "StrategyWithdraw", values: [strategy, requested] }, options);
  return result.kind === "ready" ? { ...result, withdrawal: { strategy, requested, fullExit, quotedValue, quoteLedger } } : result;
}
