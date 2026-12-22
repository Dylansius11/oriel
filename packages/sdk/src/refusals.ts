import { scValToNative, xdr } from "@stellar/stellar-sdk";

export type ContractName = "oriel-account" | "oriel-factory" | "oriel-market" | "nav-feed" | "strategies" | "oriel-route";

export type KnownRefusal = {
  kind: "known";
  code: number;
  name: string;
  contract: ContractName;
  humanTitle: string;
  humanHint: string;
};

export type UnknownRefusal = {
  kind: "unknown";
  code: number;
  name: "UnknownContractError";
  contract: null;
  humanTitle: string;
  humanHint: string;
};

export type Refusal = KnownRefusal | UnknownRefusal;

type RefusalText = readonly [name: string, title: string, hint: string];

// The order and ranges here follow SMART-CONTRACT.md section 5, Encoding, errors and auth.
const groups: readonly [ContractName, number, readonly RefusalText[]][] = [
  ["oriel-account", 100, [
    ["LienActive", "These shares are pledged", "Repay and close the loan before moving its collateral."],
    ["AccountLocked", "Account settings are locked", "Close the active loan before changing protected settings."],
    ["ApprovalDisabled", "Token approvals are restricted", "Only the configured stablecoin is supported, and protected accounts can only revoke allowances."],
    ["NotMarket", "Only the bound market can do this", "Check that the action targets the market linked to this Oriel account."],
    ["LienExceedsBalance", "Not enough shares to pledge", "Check the share balance in the Oriel account or reduce the pledge."],
    ["UnknownDelegate", "Signer is not a delegate", "Use a wallet registered as a delegate on this account."],
    ["NoDelegates", "A delegate is required", "Keep at least one valid delegate on the account."],
    ["InvalidLien", "Lien does not match the loan", "Refresh the loan and its pledged asset before retrying."],
    ["InvalidAmount", "Invalid account amount", "Review the amount and the account balance."],
    ["RescueNotAllowed", "Account rescue is unavailable", "Check the configured rescue policy and its available buffer."],
    ["HelperScopeViolation", "Action is outside the helper's permissions", "Use the owner wallet or choose an allowed rescue action."],
    ["StrategyNotAllowed", "Account strategy is not allowed", "Check the account and market strategy allowlists."],
    ["CapExceeded", "Account policy cap exceeded", "Reduce the requested amount or review the applicable cap."],
    ["GuardianRefused", "Guardian approval is required", "Review the account's guardian and authorization requirements."],
    ["QueueNotReady", "Queued payment is not executable", "Check the payment status and wait for its execution time."],
    ["ProtectedBalance", "This balance is protected", "Leave enough to cover the rescue buffer and outstanding payments."],
    ["UnsupportedContext", "Account cannot authorize this action", "Review the requested calls and use an Oriel-supported action."],
    ["CollateralFrozen", "The issuer froze these shares", "Wait for the asset issuer to restore the account's authorization."],
    ["InvalidAccountConfig", "Invalid account settings", "Review the proposed policy and account settings."],
  ]],
  ["oriel-factory", 200, [
    ["InvalidOwner", "Invalid owner address", "Use a Stellar G-address to derive the Oriel account."],
    ["MarketNotBound", "Factory has no bound market", "Use a deployment whose factory has been bound to its market."],
    ["AlreadyBound", "Factory is already bound", "Use the existing market. The factory cannot be rebound."],
    ["NotAdmin", "Factory admin is required", "Use the configured factory admin for this action."],
    ["InvalidMarket", "Market does not match the factory", "Check the market's factory and stablecoin configuration."],
  ]],
  ["oriel-market", 300, [
    ["UnknownIssuer", "This collateral is not recognized", "Choose the exact fund token and issuer configured in the market."],
    ["AssetDisabled", "New risk is disabled for this asset", "Repayment remains available. Check the market before increasing risk."],
    ["NavStale", "A fresh NAV is required", "Wait for a valid NAV update. Repayment does not require one."],
    ["OverMaxLtv", "Loan would exceed the maximum LTV", "Pledge more shares, borrow less, or release fewer shares."],
    ["PoolCashLow", "Not enough available pool cash", "Reduce the amount or try again when liquidity is available."],
    ["NotForeclosable", "Loan is not eligible for foreclosure", "Refresh its health and check the liquidation threshold."],
    ["LiquidatorNotAllowed", "Liquidator is not authorized", "Use an allowlisted liquidator with authorization to hold the collateral."],
    ["CollateralFrozen", "Collateral transfer is blocked", "Ask the issuer to check the holder's authorization."],
    ["NotOrielAccount", "Account was not deployed by this factory", "Use an Oriel account registered with the market's factory."],
    ["LoanNotFound", "Loan does not exist", "Check the loan ID and the selected deployment."],
    ["InvalidAmount", "Invalid market amount", "Review the amount and the units for this action."],
    ["LoanAlreadyOpen", "This account already has an open loan", "Manage the existing loan rather than opening another."],
    ["LoanClosed", "Loan has already closed", "Refresh the position before taking another action."],
    ["NotAdmin", "Market admin is required", "Use the configured market admin for this action."],
    ["InvalidConfig", "Invalid market configuration", "Check market identities, risk settings and allowed bounds."],
    ["ArithmeticLimit", "Amount exceeds the market's arithmetic limits", "Reduce the amount or ask the market operator to review its configuration."],
    ["LpSharesLow", "Not enough LP shares", "Check the LP balance or reduce the withdrawal."],
    ["RescueNotAllowed", "Market rescue is unavailable", "Check current health, the rescue policy and the available buffer."],
    ["StrategyNotAllowed", "Strategy is not enabled in this market", "Choose an allowed strategy for this market."],
    ["PoolInsolvent", "Pool cannot issue new shares", "Review the pool's outstanding shares and losses before depositing."],
    ["TooFewShares", "Minimum output was not met", "Refresh the pool quote and review the minimum output."],
    ["PayoffChanged", "Loan payoff exceeded the approved amount", "Refresh the full payoff before authorizing a new transaction."],
  ]],
  ["nav-feed", 400, [
    ["NotPublisher", "NAV publisher is required", "Use the configured publisher for this asset."],
    ["StepTooLarge", "NAV update exceeds the step limit", "Review the old and new marks. An authorized publisher must explicitly override the limit."],
    ["NavMissing", "No NAV has been published", "Check the asset's feed and wait for the publisher to post a mark."],
    ["InvalidNav", "NAV is not valid", "Review the published price and its seven-decimal units."],
    ["NotAdmin", "NAV feed admin is required", "Use the configured feed admin to change publisher settings."],
    ["InvalidConfig", "Invalid NAV feed configuration", "Review the asset, publisher and configured step limit."],
  ]],
  ["strategies", 500, [
    ["StrategyNotAllowed", "Strategy action is not allowed", "Check the allowlist and the account policy."],
    ["CapExceeded", "Strategy cap exceeded", "Reduce the size of the strategy position."],
    ["InvalidAmount", "Invalid strategy amount", "Review the requested amount and available balance."],
    ["StrategyLiquidityLow", "Strategy liquidity is too low", "Reduce the withdrawal or wait for liquidity."],
    ["InvalidConfig", "Invalid strategy configuration", "Review the strategy's configured assets, limits and accounts."],
  ]],
  ["oriel-route", 800, [
    ["NotOwner", "Only the Route owner can do this", "Use the wallet that created this Route."],
    ["PayeeNotAllowed", "This payee is not on your list", "Add the payee with a limit before paying."],
    ["PayeeExpired", "This payee's end date has passed", "Set a new end date before paying."],
    ["CapExceeded", "Payment is over this payee's limit", "The limit counts all payments to this payee. Pay less or raise it."],
    ["InvalidAmount", "Invalid amount or not enough USDC in the Route", "Check the amount and the Route's test USDC balance."],
    ["InvalidConfig", "Invalid Route settings", "Check the limit, the end date and the sweep share."],
    ["NothingToSweep", "Nothing to sweep", "A sweep needs new test USDC, a share above zero and a loan with debt."],
  ]],
];

const table = new Map<number, KnownRefusal>();
for (const [contract, start, entries] of groups) {
  for (const [index, [name, humanTitle, humanHint]] of entries.entries()) {
    table.set(start + index, { kind: "known", code: start + index, name, contract, humanTitle, humanHint });
  }
}

export function decodeRefusal(code: number): Refusal {
  return table.get(code) ?? {
    kind: "unknown",
    code,
    name: "UnknownContractError",
    contract: null,
    humanTitle: "Unrecognized contract refusal",
    humanHint: "Check the testnet deployment and contract error number before retrying.",
  };
}

type DiagnosticEvent = InstanceType<typeof xdr.DiagnosticEvent>;

export interface SimulationDiagnostics {
  error?: string;
  events?: readonly (DiagnosticEvent | string)[];
}

/** Accept either the raw RPC base64 events or SDK-decoded diagnostic events. */
export function decodeSimulationRefusal(simulation: SimulationDiagnostics): Refusal | null {
  const direct = simulation.error?.match(/\bError\(Contract,\s*#(\d{1,10})\)|\bContract\(#(\d{1,10})\)/);
  if (direct) {
    const code = Number(direct[1] ?? direct[2]);
    if (code <= 0xffff_ffff) return decodeRefusal(code);
  }

  // Custom-account refusals are emitted before the host wraps them in InvalidAction.
  for (const rawEvent of simulation.events ?? []) {
    try {
      const diagnostic = typeof rawEvent === "string" ? xdr.DiagnosticEvent.fromXDR(rawEvent, "base64") : rawEvent;
      if (diagnostic.event.type.name !== "diagnostic") continue;
      const [label, error] = diagnostic.event.body.value.topics;
      if (label?.type !== "scvSymbol" || scValToNative(label) !== "error") continue;
      if (error?.type === "scvError" && error.error.type === "sceContract") {
        return decodeRefusal(error.error.contractCode);
      }
    } catch {
      // A malformed event is not a refusal; keep looking for a valid one.
    }
  }
  return null;
}
