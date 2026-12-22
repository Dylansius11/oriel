import { Account, Address, nativeToScVal, Operation, rpc, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { deriveOrielAddress } from "./address.js";
import { formatAmount7, parseAmount7 } from "./amounts.js";
import type { WalletSession } from "./domain.js";
import { decodeSimulationRefusal } from "./refusals.js";
import { routeAddressFor, routeCreateArgs } from "./route-address.js";
import { parsePayeeRule, payeeKey, readRouteSnapshot, type RouteSnapshot } from "./route-read.js";
import { addressArg, i128Arg, readLedgerTime, u64Arg, type SafeguardsReadServer } from "./safeguards-rpc.js";
import { decodeSacBalance, sacBalanceKey } from "./sac-balances.js";
import { createTestnetClient, loanIdArg } from "./testnet.js";
import {
  actionReadFailure, checkBuildSession, defaultServer, invalidBuild, manifest, type OwnerCallBuildResult,
  prepareWalletAction, type PreparedOwnerCall,
} from "./transaction-build.js";

export { routeAddressFor } from "./route-address.js";
export { getRouteActivity, type RouteEvent } from "./route-activity.js";
export { getPayeeRules, getRoute, type PayeeRule, type RouteState, type RouteSweep } from "./route-read.js";

const stableId = manifest.assets.usdc.contractId;
/** The contract's largest limit and payment. */
const maxAmount = 1_000_000_000_000_000_000n;

/** Funded testnet role accounts that hold the test USDC trustline. */
export const TEST_PAYEES: readonly { address: string; label: string }[] = [
  { address: manifest.roles.lp, label: "Oriel testnet lender" },
  { address: manifest.roles.liquidator, label: "Oriel testnet liquidator" },
];

export type RouteCheckServer = Pick<rpc.Server, "getLedgerEntries" | "simulateTransaction">;
export interface RouteBuildOptions {
  server?: Pick<rpc.Server, "getAccount"> & RouteCheckServer & Pick<SafeguardsReadServer, "getLatestLedger">;
}

export type RoutePaymentCheck =
  | { kind: "allowed"; ledger: number }
  | { kind: "refused"; code: number; name: string; message: string; ledger: number }
  | { kind: "failed"; message: string };

type BuildStop = Exclude<OwnerCallBuildResult, PreparedOwnerCall>;

const isPayee = (address: string) => StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);
const badPayee = "Enter a Stellar G-address or C-address that is not your Route.";

function positiveAmount(input: string): bigint | undefined {
  try {
    const amount = parseAmount7(input);
    return amount > 0n && amount <= maxAmount ? amount : undefined;
  } catch {
    return undefined;
  }
}
const badAmount = "Enter a positive test USDC amount with at most seven decimals.";

/** A G-address needs the classic trustline; a contract holds the token in its own storage. */
const trustlineKeys = (address: string) =>
  StrKey.isValidEd25519PublicKey(address) ? [sacBalanceKey(manifest.assets.usdc, address)] : [];

function trustlineProblem(snapshot: RouteSnapshot, address: string): string | undefined {
  const [key] = trustlineKeys(address);
  if (key && !decodeSacBalance(snapshot.entry(key)).authorized) {
    return "This address has no authorized test USDC trustline, so it cannot receive test USDC.";
  }
}

/** A contract call signed by the wallet, and the only authorization the simulation may ask for. */
function contractCall(target: string, method: string, args: xdr.ScVal[]) {
  const invocation = new xdr.InvokeContractArgs({ contractAddress: new Address(target).toScAddress(), functionName: method, args });
  return {
    operation: Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(invocation) }),
    checkAuth: onlyRoot(xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invocation)),
  };
}

function onlyRoot(expected: xdr.SorobanAuthorizedFunction) {
  return (auth: xdr.SorobanAuthorizationEntry[]) => auth.length === 1
    && !auth[0].rootInvocation.subInvocations.length && auth[0].rootInvocation.function.equals(expected);
}

/** Read the wallet's Route before building anything; a missing Route is a named failure. */
async function openRoute(
  session: WalletSession, server: Pick<rpc.Server, "getLedgerEntries">, extraKeys: (route: string) => xdr.LedgerKey[] = () => [],
) {
  const invalid = checkBuildSession(session);
  if (invalid) return { stop: invalid as BuildStop };
  const route = routeAddressFor(session.owner);
  const read = await readRouteSnapshot(server, session.owner, extraKeys(route));
  if (read.kind !== "success") return { stop: actionReadFailure(read) };
  const { instance } = read.value;
  if (!instance) return { stop: invalidBuild("Create your Route first.") };
  return { route, instance, snapshot: read.value };
}

export async function buildCreateRoute(
  session: WalletSession, { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const invalid = checkBuildSession(session);
  if (invalid) return invalid;
  const read = await readRouteSnapshot(server, session.owner);
  if (read.kind !== "success") return actionReadFailure(read);
  const { address: route, instance } = read.value;
  if (instance) return invalidBuild("You already have a Route. Use it instead of creating another one.");
  const args = routeCreateArgs(session.owner);
  return prepareWalletAction(session, route, {
    operation: Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeCreateContractV2(args) }),
    checkAuth: onlyRoot(xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(args)),
    createdAddress: route,
  }, { server });
}

/** `cap` is cumulative over all payments to this payee; updating it keeps what was already spent. */
export async function buildSetPayee(
  session: WalletSession, input: { payee: string; cap: string; expiresAt: number },
  { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const { payee, expiresAt } = input;
  const cap = positiveAmount(input.cap);
  if (cap === undefined) return invalidBuild("Enter a positive test USDC limit with at most seven decimals.");
  if (!isPayee(payee)) return invalidBuild(badPayee);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) return invalidBuild("Choose an end date in the future.");
  const opened = await openRoute(session, server, (route) => [payeeKey(route, payee), ...trustlineKeys(payee)]);
  if (opened.stop) return opened.stop;
  const { route, snapshot } = opened;
  if (payee === route) return invalidBuild(badPayee);
  try {
    const rule = snapshot.entry(payeeKey(route, payee));
    const spent = rule ? parsePayeeRule(rule).spent : 0n;
    if (cap < spent) {
      return invalidBuild(`You already paid ${formatAmount7(spent)} test USDC to this payee. Set a limit of at least that much.`);
    }
    const problem = trustlineProblem(snapshot, payee);
    if (problem) return invalidBuild(problem);
  } catch {
    return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Testnet RPC returned unexpected payee data." };
  }
  const now = await readLedgerTime(server);
  if (now.kind !== "success") return actionReadFailure(now);
  if (expiresAt <= now.value) return invalidBuild("Choose an end date in the future.");
  return prepareWalletAction(session, route,
    contractCall(route, "set_payee_limit", [addressArg(payee), i128Arg(cap), u64Arg(BigInt(expiresAt))]), { server });
}

/** Removing a payee also resets what was spent. */
export async function buildRemovePayee(
  session: WalletSession, input: { payee: string }, { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const { payee } = input;
  if (!isPayee(payee)) return invalidBuild(badPayee);
  const opened = await openRoute(session, server, (route) => [payeeKey(route, payee)]);
  if (opened.stop) return opened.stop;
  const { route, snapshot } = opened;
  if (!snapshot.entry(payeeKey(route, payee))) return invalidBuild("This payee is not on your list.");
  return prepareWalletAction(session, route,
    contractCall(route, "set_payee_limit", [addressArg(payee), i128Arg(0n), u64Arg(0n)]), { server });
}

/** `sweepBps` 0 turns the sweep off; any other share needs an open loan of this wallet's Oriel account. */
export async function buildSetAutoRepay(
  session: WalletSession, input: { loanId: bigint; sweepBps: number }, { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const { sweepBps } = input;
  const loanId = loanIdArg(input.loanId);
  if (loanId === null) return invalidBuild("Expected a positive u64 loan ID.");
  if (!Number.isInteger(sweepBps) || sweepBps < 0 || sweepBps > 10_000) {
    return invalidBuild("Choose a share between 0% and 100%.");
  }
  const opened = await openRoute(session, server);
  if (opened.stop) return opened.stop;
  if (sweepBps > 0) {
    const loan = await createTestnetClient(manifest, server).getLoan(loanId);
    if (loan.kind !== "success") {
      return loan.kind === "refused" && loan.errorNumber === 310 ? invalidBuild("That loan does not exist.") : actionReadFailure(loan);
    }
    if (loan.value.account !== deriveOrielAddress(session.owner, manifest)) {
      return invalidBuild("That loan does not belong to this wallet's Oriel account.");
    }
    if (loan.value.closeReason !== null) return invalidBuild("That loan is already closed.");
  }
  return prepareWalletAction(session, opened.route,
    contractCall(opened.route, "set_auto_repay", [u64Arg(loanId), nativeToScVal(sweepBps, { type: "u32" })]), { server });
}

/** Test USDC from the wallet into its Route. */
export async function buildSendToRoute(
  session: WalletSession, input: { amount: string }, { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const amount = positiveAmount(input.amount);
  if (amount === undefined) return invalidBuild(badAmount);
  const opened = await openRoute(session, server, () => trustlineKeys(session.owner));
  if (opened.stop) return opened.stop;
  const { route, snapshot } = opened;
  let balance: bigint | null;
  try {
    balance = decodeSacBalance(snapshot.entry(sacBalanceKey(manifest.assets.usdc, session.owner))).amount;
  } catch {
    return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Testnet RPC returned an unexpected wallet balance." };
  }
  if (balance === null) return invalidBuild("Your wallet has no test USDC trustline.");
  if (balance < amount) return invalidBuild(`Your wallet holds ${formatAmount7(balance)} test USDC, less than this amount.`);
  return prepareWalletAction(session, route,
    contractCall(stableId, "transfer", [addressArg(session.owner), addressArg(route), i128Arg(amount)]), { server });
}

/** Pay a listed payee. To take money back, list your own wallet and pay it. */
export async function buildRoutePayment(
  session: WalletSession, input: { to: string; amount: string }, { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const { to } = input;
  const amount = positiveAmount(input.amount);
  if (amount === undefined) return invalidBuild(badAmount);
  if (!isPayee(to)) return invalidBuild(badPayee);
  const opened = await openRoute(session, server, () => trustlineKeys(to));
  if (opened.stop) return opened.stop;
  const { route, instance, snapshot } = opened;
  if (to === route) return invalidBuild(badPayee);
  try {
    const problem = trustlineProblem(snapshot, to);
    if (problem) return invalidBuild(problem);
  } catch {
    return { kind: "failed", stage: "simulate", reason: "simulation-failed", message: "Testnet RPC returned unexpected payee data." };
  }
  if (instance.balance < amount) {
    return invalidBuild(`Your Route holds ${formatAmount7(instance.balance)} test USDC, less than this payment.`);
  }
  return prepareWalletAction(session, route, contractCall(route, "pay", [addressArg(to), i128Arg(amount)]), { server });
}

/** Repay the linked loan with the configured share of new USDC. The contract needs no owner authorization. */
export async function buildSweep(
  session: WalletSession, { server = defaultServer }: RouteBuildOptions = {},
): Promise<OwnerCallBuildResult> {
  const opened = await openRoute(session, server);
  if (opened.stop) return opened.stop;
  const { operation } = contractCall(opened.route, "sweep_repay", []);
  // Debt accrues between simulation and landing, and the call passes through the market and the token.
  return prepareWalletAction(session, opened.route, { operation, authMode: "fee-only", padForAccrual: true }, { server });
}

/** Ask the contract whether a payment would pass. Simulation only: nothing is signed or sent. */
export async function checkRoutePayment(
  owner: string, input: { to: string; amount: string }, { server = defaultServer }: { server?: RouteCheckServer } = {},
): Promise<RoutePaymentCheck> {
  const { to } = input;
  if (!StrKey.isValidEd25519PublicKey(owner)) return { kind: "failed", message: "Expected a Stellar G-address owner." };
  if (!isPayee(to)) return { kind: "failed", message: badPayee };
  let amount: bigint;
  try { amount = parseAmount7(input.amount); } catch { return { kind: "failed", message: badAmount }; }
  const read = await readRouteSnapshot(server, owner, trustlineKeys(to));
  if (read.kind !== "success") {
    return { kind: "failed", message: read.kind === "failed" ? read.message : "Testnet RPC could not read the Route." };
  }
  const { address: route, instance } = read.value;
  if (!instance) return { kind: "failed", message: "Create your Route first." };
  const transaction = new TransactionBuilder(new Account(owner, "0"), { fee: "100", networkPassphrase: manifest.networkPassphrase })
    .addOperation(contractCall(route, "pay", [addressArg(to), i128Arg(amount)]).operation).setTimeout(30).build();
  let simulation: rpc.Api.SimulateTransactionResponse;
  try {
    simulation = await server.simulateTransaction(transaction, undefined, "record");
  } catch {
    return { kind: "failed", message: "Testnet RPC could not check this payment." };
  }
  const ledger = simulation.latestLedger;
  if (rpc.Api.isSimulationError(simulation)) {
    const refusal = decodeSimulationRefusal(simulation);
    if (refusal?.kind === "known" && refusal.contract === "oriel-route") {
      return { kind: "refused", code: refusal.code, name: refusal.name, message: `${refusal.humanTitle}. ${refusal.humanHint}`, ledger };
    }
    // The token transfer comes after every Route check, so its failure is not a Route refusal.
    let problem: string | undefined;
    try { problem = trustlineProblem(read.value, to); } catch { /* The simulation failure below still stands. */ }
    return { kind: "failed", message: problem ?? "The Testnet payment check failed." };
  }
  if (rpc.Api.isSimulationRestore(simulation) || !simulation.result) {
    return { kind: "failed", message: "Restore the archived contract state before trying again." };
  }
  return { kind: "allowed", ledger };
}
