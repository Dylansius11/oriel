import "server-only";

import { formatAmount7 } from "@oriel/sdk";
import type { ForecloseResult, FundResult, SetNavInput, SetNavResult } from "@oriel/sdk/demo";
import { Address, Contract, type Keypair, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { Client as NavClient } from "nav-feed";
import { Client as MarketClient, type ForeclosureReceipt } from "oriel-market";
import type { DemoConfig } from "./config";
import { prepareDemoTransaction, submitDemoTransaction, withDemoAccounts } from "./transactions";

const shareGrant = 12_000_000_000_000n;
const address = (value: string) => new Address(value).toScVal();

// The generated specs use SDK v16 XDR classes. Bridge the ABI values as XDR
// before handing them to the SDK v17 transaction builder.
function boundCall(binding: NavClient | MarketClient, id: string, method: string, args: object) {
  const values = binding.spec.funcArgsToScVals(method, args);
  return new Contract(id).call(method, ...values.map((value) => xdr.ScVal.fromXDR(value.toXDR("base64"), "base64")));
}

function bindingOptions(config: DemoConfig, contractId: string) {
  return { contractId, rpcUrl: config.rpcUrl, networkPassphrase: config.manifest.networkPassphrase };
}

async function execute(config: DemoConfig, signer: Keypair, operation: xdr.Operation) {
  const ready = await prepareDemoTransaction(config.server, signer.publicKey(), operation);
  return ready.kind === "ready" ? submitDemoTransaction(config.server, ready, signer) : ready;
}

export async function applyNav(config: DemoConfig, input: SetNavInput, price: bigint): Promise<SetNavResult> {
  const id = config.manifest.contracts["nav-feed"].contractId;
  const binding = new NavClient(bindingOptions(config, id));
  const args: Parameters<NavClient["set_nav"]>[0] = {
    publisher: config.issuer.publicKey(),
    asset: config.manifest.assets.fundShare.contractId,
    price,
    override_step: input.override ?? false,
  };
  const result = await withDemoAccounts([config.issuer.publicKey()], () =>
    execute(config, config.issuer, boundCall(binding, id, "set_nav", args)));
  if (result.kind !== "landed") return result;
  return { kind: "success", hash: result.hash, ledger: result.ledger, nav: input.nav };
}

function foreclosureReceipt(value?: xdr.ScVal): Pick<ForeclosureReceipt, "proceeds" | "debt" | "bad_debt" | "fee_collected" | "shares_sold" | "shares_unsold"> {
  const receipt = value && scValToNative(value);
  const { proceeds, debt, bad_debt, fee_collected, shares_sold, shares_unsold } = receipt ?? {};
  if (typeof proceeds !== "bigint" || typeof debt !== "bigint" || typeof bad_debt !== "bigint"
    || typeof fee_collected !== "bigint" || typeof shares_sold !== "bigint" || typeof shares_unsold !== "bigint") {
    throw new Error("Invalid foreclosure receipt");
  }
  return { proceeds, debt, bad_debt, fee_collected, shares_sold, shares_unsold };
}

export function closeLoan(config: DemoConfig, loanId: bigint): Promise<ForecloseResult> {
  return withDemoAccounts([config.keeper.publicKey(), config.liquidator.publicKey()], () => settleForeclosure(config, loanId));
}

async function settleForeclosure(config: DemoConfig, loanId: bigint): Promise<ForecloseResult> {
  const { server, manifest, keeper, liquidator } = config;
  const id = manifest.contracts["oriel-market"].contractId;
  const binding = new MarketClient(bindingOptions(config, id));
  const args: Parameters<MarketClient["foreclose"]>[0] = { loan_id: loanId, liquidator: liquidator.publicKey() };
  const operation = boundCall(binding, id, "foreclose", args);
  let ready = await prepareDemoTransaction(server, keeper.publicKey(), operation);
  if (ready.kind !== "ready") return ready;

  // A direct transfer embeds the quote in the liquidator's auth entry. A
  // short-lived allowance lets the market settle through transfer_from even
  // if interest changes the quote between simulation and the landing ledger.
  const { proceeds } = foreclosureReceipt(ready.simulation.result.retval);
  if (proceeds > 0n) {
    const usdc = new Contract(manifest.assets.usdc.contractId);
    const from = address(liquidator.publicKey());
    const spender = address(id);
    const allowanceRead = await prepareDemoTransaction(server, liquidator.publicKey(), usdc.call("allowance", from, spender));
    if (allowanceRead.kind !== "ready") return allowanceRead;
    const allowance: unknown = scValToNative(allowanceRead.simulation.result.retval);
    if (typeof allowance !== "bigint") return { kind: "failed", message: "Unexpected liquidator allowance response." };
    const budget = proceeds + (proceeds + 9_999n) / 10_000n;
    if (allowance < budget) {
      const expiry = nativeToScVal(allowanceRead.simulation.latestLedger + 100, { type: "u32" });
      const approve = usdc.call("approve", from, spender, nativeToScVal(budget, { type: "i128" }), expiry);
      const approved = await execute(config, liquidator, approve);
      if (approved.kind !== "landed") return approved;
      ready = await prepareDemoTransaction(server, keeper.publicKey(), operation);
      if (ready.kind !== "ready") return ready;
    }
  }

  const result = await submitDemoTransaction(server, ready, keeper, liquidator);
  if (result.kind !== "landed") return result;
  const receipt = foreclosureReceipt(result.returnValue);
  return {
    kind: "success",
    hash: result.hash,
    ledger: result.ledger,
    sharesSold: formatAmount7(receipt.shares_sold),
    repaid: formatAmount7(receipt.debt - receipt.bad_debt),
    fee: formatAmount7(receipt.fee_collected),
    badDebt: formatAmount7(receipt.bad_debt),
    sharesReturned: formatAmount7(receipt.shares_unsold),
  };
}

export function fundHolder(config: DemoConfig, owner: string): Promise<FundResult> {
  return withDemoAccounts([config.issuer.publicKey()], () => grantShares(config, owner));
}

async function grantShares(config: DemoConfig, owner: string): Promise<FundResult> {
  const token = new Contract(config.manifest.assets.fundShare.contractId);
  const holder = address(owner);
  const authorized = await execute(config, config.issuer, token.call("set_authorized", holder, nativeToScVal(true)));
  if (authorized.kind !== "landed") return authorized;
  const partial = { kind: "failed", message: "The share trustline was authorized, but minting was not confirmed. Check the holder balance before retrying." } as const;
  try {
    const mint = token.call("mint", holder, nativeToScVal(shareGrant, { type: "i128" }));
    const minted = await execute(config, config.issuer, mint);
    if (minted.kind !== "landed") return partial;
    // The seeded USDC is minted separately by the deployer, never by this issuer route.
    return { kind: "success", hash: minted.hash, ledger: minted.ledger, shares: formatAmount7(shareGrant), usdc: "0" };
  } catch {
    return partial;
  }
}
