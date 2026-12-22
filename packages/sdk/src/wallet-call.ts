import { Address, Asset, Contract, nativeToScVal, Operation, scValToNative, type xdr } from "@stellar/stellar-sdk";
import { deriveOrielAddress } from "./address.js";
import { parseAmount7 } from "./amounts.js";
import type { WalletSession } from "./domain.js";
import { createTestnetClient, readLpPool } from "./testnet.js";
import {
  actionReadFailure, checkBuildSession, defaultServer, invalidBuild, manifest, type OwnerCallBuildOptions,
  type OwnerCallBuildResult, prepareWalletAction,
} from "./transaction-build.js";

const marketId = manifest.contracts["oriel-market"].contractId;
const market = new Contract(marketId);
const shares = new Contract(manifest.assets.fundShare.contractId);
const amountArg = (value: bigint) => nativeToScVal(value, { type: "i128" });
const addressArg = (value: string) => new Address(value).toScVal();

export type WalletAmountInput = { amount: string };
export type PoolWithdrawInput = WalletAmountInput | { all: true };

/** Set up both test asset trustlines in one classic transaction. */
export function buildAddTestAssets(session: WalletSession, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return Promise.resolve(invalid);
  const { fundShare, usdc } = manifest.assets;
  const operations = [fundShare, usdc].map(({ code, issuer }) => Operation.changeTrust({ asset: new Asset(code, issuer) }));
  return prepareWalletAction(session, deriveOrielAddress(session.owner, manifest), { operations }, options);
}

/** Move test ORSH from the wallet into its own Oriel account. */
export async function buildMoveIn(session: WalletSession, input: WalletAmountInput, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  try {
    const amount = parseAmount7(input.amount);
    const account = deriveOrielAddress(session.owner, manifest);
    if (amount <= 0n) return invalidBuild("Expected a positive share amount.");
    const operation = shares.call("transfer", addressArg(session.owner), addressArg(account), amountArg(amount));
    return prepareWalletAction(session, account, { operation }, options);
  } catch {
    return invalidBuild("Expected a positive share amount with at most seven decimals.");
  }
}

function hasDepositAuthorization(auth: xdr.SorobanAuthorizationEntry[], owner: string, amount: bigint): boolean {
  if (auth.length !== 1) return false;
  const { function: root, subInvocations } = auth[0].rootInvocation;
  if (root.type !== "sorobanAuthorizedFunctionTypeContractFn" || subInvocations.length !== 1) return false;
  if (root.value.functionName.toString() !== "deposit" || Address.fromScAddress(root.value.contractAddress).toString() !== marketId
    || scValToNative(root.value.args[0]) !== owner || scValToNative(root.value.args[1]) !== amount) return false;
  const { function: transfer, subInvocations: nested } = subInvocations[0];
  if (transfer.type !== "sorobanAuthorizedFunctionTypeContractFn" || nested.length) return false;
  const { contractAddress, functionName, args } = transfer.value;
  return functionName.toString() === "transfer" && Address.fromScAddress(contractAddress).toString() === manifest.assets.usdc.contractId
    && scValToNative(args[0]) === owner && scValToNative(args[1]) === marketId && scValToNative(args[2]) === amount;
}

/** Deposit seven-decimal test USDC with a 0.5 percent quote tolerance and a nonzero minimum. */
export async function buildPoolDeposit(session: WalletSession, input: WalletAmountInput, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  let amount: bigint;
  try { amount = parseAmount7(input.amount); } catch { return invalidBuild("Expected a positive test USDC amount with at most seven decimals."); }
  if (amount <= 0n) return invalidBuild("Expected a positive test USDC amount.");
  const pool = await readLpPool(manifest, options?.server ?? defaultServer);
  if (pool.kind !== "success") return actionReadFailure(pool);
  const { assets, supply } = pool.value;
  const quote = supply === 0n ? amount : assets > 0n ? amount * supply / assets : 0n;
  const discounted = quote * 995n / 1000n;
  const minShares = discounted > 0n ? discounted : 1n;
  const operation = market.call("deposit", addressArg(session.owner), amountArg(amount), amountArg(minShares));
  return prepareWalletAction(session, deriveOrielAddress(session.owner, manifest), {
    operation, checkAuth: (auth) => hasDepositAuthorization(auth, session.owner, amount),
  }, options);
}

/** Withdraw a target test USDC amount or redeem the wallet's entire LP position. */
export async function buildPoolWithdraw(session: WalletSession, input: PoolWithdrawInput, options?: OwnerCallBuildOptions): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  const server = options?.server ?? defaultServer;
  const owner = session.owner;
  let target: bigint | undefined;
  if ("amount" in input) {
    try { target = parseAmount7(input.amount); } catch { return invalidBuild("Expected a positive test USDC amount with at most seven decimals."); }
    if (target <= 0n) return invalidBuild("Expected a positive test USDC amount.");
  }
  let burn: bigint;
  let minimum: bigint;
  if (target === undefined) {
    const position = await createTestnetClient(manifest, server).getLenderPosition(owner);
    if (position.kind !== "success") return actionReadFailure(position);
    burn = position.value.lpShares;
    minimum = position.value.value * 995n / 1000n;
    if (minimum === 0n && position.value.value > 0n) minimum = 1n;
  } else {
    const pool = await readLpPool(manifest, server);
    if (pool.kind !== "success") return actionReadFailure(pool);
    const { assets, supply } = pool.value;
    if (assets <= 0n || supply <= 0n) return invalidBuild("There is no redeemable pool liquidity.");
    burn = (target * supply + assets - 1n) / assets;
    minimum = target;
  }
  if (burn <= 0n) return invalidBuild("There are no LP shares to redeem.");
  const operation = market.call("withdraw", addressArg(owner), amountArg(burn), amountArg(minimum));
  return prepareWalletAction(session, deriveOrielAddress(owner, manifest), { operation }, options);
}
