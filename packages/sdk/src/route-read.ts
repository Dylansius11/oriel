import { Address, Contract, scValToNative, StrKey, xdr, type rpc } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { Result } from "./domain.js";
import { routeAddressFor, routeExecutable } from "./route-address.js";
import { ledgerSeconds } from "./safeguards-clock.js";
import { readFailure, readLedgerTime, testnetSource, u64Arg, type SafeguardsReadServer } from "./safeguards-rpc.js";
import { decodeSacBalance, sacBalanceKey } from "./sac-balances.js";
import { createTestnetReader } from "./testnet.js";
import { defaultServer, manifest } from "./transaction-build.js";

const marketId = manifest.contracts["oriel-market"].contractId;
const stableId = manifest.assets.usdc.contractId;
const bpsScale = 10_000n;
const loanNotFound = 310;

const address = z.string().refine((value) => StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value));
const initSchema = z.object({ owner: address, market: address, stablecoin: address });
const autoRepaySchema = z.object({ loan_id: z.bigint().nonnegative(), sweep_bps: z.number().int().min(0).max(10_000) });
const payeeSchema = z.object({ cap: z.bigint(), spent: z.bigint(), expires_at: ledgerSeconds });

export type RouteSweep = { ready: true; inflow: bigint; amount: bigint; debt: bigint }
  | { ready: false; reason: "not-set" | "no-inflow" | "loan-closed" | "no-balance"; inflow: bigint };

export type RouteState =
  | { kind: "none"; address: string }
  | { kind: "active"; address: string; balance: bigint;
      autoRepay: { loanId: bigint; sweepBps: number } | null; sweep: RouteSweep };

export type PayeeRule = { payee: string; cap: bigint; spent: bigint; remaining: bigint; expiresAt: number; expired: boolean };

export interface RouteInstance {
  balance: bigint;
  /** May be negative after a payment that came before a sweep. */
  accounted: bigint;
  autoRepay: { loanId: bigint; sweepBps: number } | null;
}

export interface RouteSnapshot {
  address: string;
  /** Null when no Route was ever created at this address. Archived entries are still returned by RPC. */
  instance: RouteInstance | null;
  entry: (key: xdr.LedgerKey) => xdr.LedgerEntryData | undefined;
}

export function payeeKey(route: string, payee: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract: new Address(route).toScAddress(),
    key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Payee"), new Address(payee).toScVal()]),
    durability: xdr.ContractDataDurability.persistent,
  }));
}

export function parsePayeeRule(data: xdr.LedgerEntryData) {
  if (data.type !== "contractData") throw new TypeError("Unexpected Route payee entry.");
  return payeeSchema.parse(scValToNative(data.value.val));
}

/** Decode the instance entry of any oriel-route contract; trusting it is a separate step. */
export function parseRouteInstance(data: xdr.LedgerEntryData) {
  if (data.type !== "contractData" || data.value.val.type !== "scvContractInstance") {
    throw new TypeError("Unexpected Route instance entry.");
  }
  const { executable, storage } = data.value.val.value;
  const fields = new Map<string, unknown>();
  for (const { key, val } of storage ?? []) {
    const tag = key.type === "scvVec" && key.value?.length === 1 ? key.value[0] : null;
    if (tag?.type === "scvSymbol") fields.set(tag.value.toString(), scValToNative(val));
  }
  const config = fields.has("AutoRepay") ? autoRepaySchema.parse(fields.get("AutoRepay")) : null;
  return {
    executable,
    init: initSchema.parse(fields.get("Init")),
    // Absent means 0 in the contract.
    accounted: fields.has("AccountedBalance") ? z.bigint().parse(fields.get("AccountedBalance")) : 0n,
    autoRepay: config && { loanId: config.loan_id, sweepBps: config.sweep_bps },
  };
}

/**
 * One consistent ledger read of the wallet's Route instance, its USDC balance and any extra keys.
 * An instance that does not belong to this owner and deployment is a failure, never "none".
 */
export async function readRouteSnapshot(
  server: Pick<rpc.Server, "getLedgerEntries">, owner: string, extraKeys: xdr.LedgerKey[] = [],
): Promise<Result<RouteSnapshot, "testnet">> {
  const route = routeAddressFor(owner);
  const instanceKey = new Contract(route).getFootprint();
  const balanceKey = sacBalanceKey(manifest.assets.usdc, route);
  let response: rpc.Api.GetLedgerEntriesResponse;
  try {
    response = await server.getLedgerEntries(instanceKey, balanceKey, ...extraKeys);
  } catch {
    return readFailure("rpc-unavailable", "Testnet RPC could not read the Route.");
  }
  try {
    const found = new Map(response.entries.map((item) => [item.key.toXDR("base64"), item.val]));
    const entry = (key: xdr.LedgerKey) => found.get(key.toXDR("base64"));
    const data = entry(instanceKey);
    if (!data) return { ...testnetSource, kind: "success", value: { address: route, instance: null, entry } };
    const { executable, init, accounted, autoRepay } = parseRouteInstance(data);
    if (!executable.equals(routeExecutable) || init.owner !== owner || init.market !== marketId || init.stablecoin !== stableId) {
      return readFailure("simulation-failed", "The contract at your Route address does not match your wallet and this deployment. It will not be used.");
    }
    // No balance entry on a successful read means the Route never received USDC.
    const balance = decodeSacBalance(entry(balanceKey)).amount ?? 0n;
    return { ...testnetSource, kind: "success", value: { address: route, instance: { balance, accounted, autoRepay }, entry } };
  } catch {
    return readFailure("simulation-failed", "Testnet RPC returned unexpected Route data.");
  }
}

/** Mirrors `sweep_repay`: floor(inflow * bps / 10000), capped by the live debt and the balance. */
async function previewSweep(
  server: Pick<rpc.Server, "simulateTransaction">, { balance, accounted, autoRepay }: RouteInstance,
): Promise<Result<RouteSweep, "testnet">> {
  const inflow = balance - accounted;
  const blocked = (reason: Extract<RouteSweep, { ready: false }>["reason"]) =>
    ({ ...testnetSource, kind: "success", value: { ready: false, reason, inflow } }) as const;
  if (!autoRepay || autoRepay.sweepBps === 0) return blocked("not-set");
  const share = inflow > 0n ? inflow * BigInt(autoRepay.sweepBps) / bpsScale : 0n;
  if (share <= 0n) return blocked("no-inflow");
  const debt = await createTestnetReader(manifest, server)(
    marketId, "loan_debt", [u64Arg(autoRepay.loanId)], z.bigint(), (amount) => amount,
  );
  if (debt.kind !== "success") {
    // The market's own answer that there is no such loan: the contract treats it as nothing to repay.
    return debt.kind === "refused" && debt.errorNumber === loanNotFound ? blocked("loan-closed") : debt;
  }
  if (debt.value <= 0n) return blocked("loan-closed");
  let amount = share < debt.value ? share : debt.value;
  if (balance < amount) amount = balance;
  if (amount <= 0n) return blocked("no-balance");
  return { ...testnetSource, kind: "success", value: { ready: true, inflow, amount, debt: debt.value } };
}

export async function getRoute(
  owner: string,
  { server = defaultServer }: { server?: Pick<rpc.Server, "getLedgerEntries" | "simulateTransaction"> } = {},
): Promise<Result<RouteState, "testnet">> {
  if (!StrKey.isValidEd25519PublicKey(owner)) return readFailure("invalid-input", "Expected a Stellar G-address owner.");
  const snapshot = await readRouteSnapshot(server, owner);
  if (snapshot.kind !== "success") return snapshot;
  const { address: route, instance } = snapshot.value;
  if (!instance) return { ...testnetSource, kind: "success", value: { kind: "none", address: route } };
  const sweep = await previewSweep(server, instance);
  if (sweep.kind !== "success") return sweep;
  const { balance, autoRepay } = instance;
  return { ...testnetSource, kind: "success", value: { kind: "active", address: route, balance, autoRepay, sweep: sweep.value } };
}

/** Payees without a rule are omitted. The chain is the source of every limit shown. */
export async function getPayeeRules(
  route: string, payees: string[],
  { server = defaultServer }: { server?: Pick<SafeguardsReadServer, "getLedgerEntries" | "getLatestLedger"> } = {},
): Promise<Result<PayeeRule[], "testnet">> {
  if (!StrKey.isValidContract(route) || !payees.every((payee) => address.safeParse(payee).success)) {
    return readFailure("invalid-input", "Expected a Route C-address and Stellar payee addresses.");
  }
  const unique = [...new Set(payees)];
  if (!unique.length) return { ...testnetSource, kind: "success", value: [] };
  const keys = unique.map((payee) => payeeKey(route, payee));
  let response: rpc.Api.GetLedgerEntriesResponse;
  try {
    response = await server.getLedgerEntries(...keys);
  } catch {
    return readFailure("rpc-unavailable", "Testnet RPC could not read the payee limits.");
  }
  const now = await readLedgerTime(server);
  if (now.kind !== "success") return now;
  try {
    const found = new Map(response.entries.map((item) => [item.key.toXDR("base64"), item.val]));
    const rules: PayeeRule[] = [];
    for (const [index, payee] of unique.entries()) {
      const data = found.get(keys[index].toXDR("base64"));
      if (!data) continue;
      const { cap, spent, expires_at: expiresAt } = parsePayeeRule(data);
      rules.push({ payee, cap, spent, remaining: cap > spent ? cap - spent : 0n, expiresAt, expired: now.value > expiresAt });
    }
    return { ...testnetSource, kind: "success", value: rules };
  } catch {
    return readFailure("simulation-failed", "Testnet RPC returned unexpected payee data.");
  }
}
