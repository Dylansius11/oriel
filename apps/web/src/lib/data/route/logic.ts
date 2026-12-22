import { formatBps, formatUnits, parseUnits, shortenAddress } from "../../format";
import type { OwnerActionDescriptor } from "../owner-call-machine";
import { formatUtcTimestamp } from "../safeguards/logic";
import type { PayeeRule, RouteActionRequest, RouteState, TestPayee } from "./types";

const SCALE_7 = 10_000_000n;

/** Exact test USDC: two decimals, or all seven when there is anything below a cent. */
export function formatRouteNumber(amount: bigint): string {
  if (amount <= 0n) return "0.00";
  const hasSubCent = amount % 100_000n !== 0n;
  return formatUnits(amount, {
    decimals: 7,
    maxFractionDigits: hasSubCent ? 7 : 2,
    trimTrailingZeros: hasSubCent,
  });
}

export function formatRouteUsdc(amount: bigint): string {
  return `${formatRouteNumber(amount)} test USDC`;
}

/** Comma-free decimal string for SDK builders and amount inputs. */
export function formatRoutePlain7(amount: bigint): string {
  if (amount <= 0n) return "0";
  return formatUnits(amount, {
    decimals: 7,
    maxFractionDigits: 7,
    trimTrailingZeros: true,
  }).replaceAll(",", "");
}

export interface RouteFlowMetrics {
  hasRoute: boolean;
  routeBalance: bigint | null;
  waitingForLoan: bigint | null;
  availableForPayees: bigint | null;
  shareBps: number;
  linkedLoanId: bigint | null;
  linkedLoanDebt: bigint | null;
  debtAfterSweep: bigint | null;
  closesLoanOnSweep: boolean;
  sweepReady: boolean;
  sweepReason: "not-set" | "no-inflow" | "loan-closed" | "no-balance" | null;
}

/**
 * Projects the numbers on the Route flow diagram. Values stay null when there is no Route or
 * its read failed, so zero is never invented. The open loan's debt is used only for the loan
 * the Route is actually linked to.
 */
export function computeRouteFlowMetrics(
  route: RouteState | null,
  openLoan: { loanId: bigint; debt: bigint } | null = null,
): RouteFlowMetrics {
  if (!route || route.kind === "none") {
    return {
      hasRoute: false,
      routeBalance: null,
      waitingForLoan: null,
      availableForPayees: null,
      shareBps: 0,
      linkedLoanId: null,
      linkedLoanDebt: null,
      debtAfterSweep: null,
      closesLoanOnSweep: false,
      sweepReady: false,
      sweepReason: null,
    };
  }

  const shareBps = route.autoRepay?.sweepBps ?? 0;
  const linkedLoanId = route.autoRepay?.loanId ?? null;

  if (route.sweep.ready) {
    const waiting = route.sweep.amount;
    const debt = route.sweep.debt;
    return {
      hasRoute: true,
      routeBalance: route.balance,
      waitingForLoan: waiting,
      availableForPayees: route.balance > waiting ? route.balance - waiting : 0n,
      shareBps,
      linkedLoanId,
      linkedLoanDebt: debt,
      debtAfterSweep: debt > waiting ? debt - waiting : 0n,
      closesLoanOnSweep: debt > 0n && waiting >= debt,
      sweepReady: true,
      sweepReason: null,
    };
  }

  return {
    hasRoute: true,
    routeBalance: route.balance,
    waitingForLoan: 0n,
    availableForPayees: route.balance,
    shareBps,
    linkedLoanId,
    linkedLoanDebt:
      route.sweep.reason === "loan-closed"
        ? 0n
        : openLoan && openLoan.loanId === linkedLoanId
          ? openLoan.debt
          : null,
    debtAfterSweep: null,
    closesLoanOnSweep: false,
    sweepReady: false,
    sweepReason: route.sweep.reason,
  };
}

export type ActiveSetupStep = 1 | 2 | 3 | "complete";

/** Which setup step is open. Finished steps collapse to one line. */
export function resolveActiveSetupStep(params: {
  route: RouteState | null;
  payeesCount: number;
  skippedLoanStep: boolean;
}): ActiveSetupStep {
  if (!params.route || params.route.kind === "none") return 1;
  if (!params.route.autoRepay && !params.skippedLoanStep) return 2;
  if (params.payeesCount === 0) return 3;
  return "complete";
}

/**
 * Inputs for the "Over the limit" quick try. Null when no payee can currently be paid: an
 * expired payee answers #802 and an unknown one #801, so neither would show a limit refusal.
 * The contract still decides; this only fills the form.
 */
export function buildQuickTryOverLimit(params: {
  payees: ReadonlyArray<PayeeRule>;
}): { to: string; amount: string } | null {
  const activePayee = params.payees.find((p) => !p.expired);
  if (!activePayee) return null;
  return {
    to: activePayee.payee,
    amount: formatRoutePlain7(activePayee.remaining + 100n * SCALE_7),
  };
}

/** Inputs for the "Someone not on the list" quick try. */
export function buildQuickTryUnlisted(params: {
  payees: ReadonlyArray<PayeeRule>;
  owner: string | null;
  testPayees: ReadonlyArray<TestPayee>;
  fallbackAddress: string;
}): { to: string; amount: string } {
  const allowed = new Set(params.payees.map((p) => p.payee));
  const unlisted = params.testPayees.find(
    (tp) => !allowed.has(tp.address) && tp.address !== params.owner,
  );
  return { to: unlisted?.address ?? params.fallbackAddress, amount: "100" };
}

export type TakeMoneyBackPlan =
  | { ok: false; message: string }
  | {
      ok: true;
      signatureCount: 1 | 2;
      steps: ReadonlyArray<RouteActionRequest>;
      stepLabels: ReadonlyArray<string>;
    };

/**
 * Plans taking USDC back to the owner's wallet. A Route has no withdraw function: allow your
 * own wallet, then pay it. A wallet that is already allowed for enough needs only the payment.
 */
export function planTakeMoneyBack(params: {
  owner: string | null;
  amountInput: string;
  routeBalance: bigint;
  payees: ReadonlyArray<PayeeRule>;
  nowUnix: number;
}): TakeMoneyBackPlan {
  if (!params.owner) return { ok: false, message: "Connect your wallet to take money back." };
  if (params.routeBalance <= 0n) return { ok: false, message: "Your Route is empty." };
  const parsed = parseUnits(params.amountInput, 7);
  if (parsed === null || parsed <= 0n) return { ok: false, message: "Enter an amount above zero." };
  if (parsed > params.routeBalance) {
    return {
      ok: false,
      message: `Your Route holds ${formatRouteUsdc(params.routeBalance)}. Enter that or less.`,
    };
  }

  const pay: RouteActionRequest = {
    kind: "route_pay",
    to: params.owner,
    amount: formatRoutePlain7(parsed),
    label: "Your wallet",
  };
  const self = params.payees.find((p) => p.payee === params.owner);

  if (self && !self.expired && self.expiresAt > params.nowUnix && self.remaining >= parsed) {
    return {
      ok: true,
      signatureCount: 1,
      steps: [pay],
      stepLabels: [`Pay ${formatRouteUsdc(parsed)} to your wallet`],
    };
  }

  const neededCap = (self?.spent ?? 0n) + parsed;
  return {
    ok: true,
    signatureCount: 2,
    steps: [
      {
        kind: "set_payee",
        payee: params.owner,
        cap: formatRoutePlain7(neededCap),
        expiresAt: params.nowUnix + 86_400,
        label: "Your wallet",
      },
      pay,
    ],
    stepLabels: [
      `Allow your wallet up to ${formatRouteUsdc(neededCap)} in total, for 24 hours`,
      `Pay ${formatRouteUsdc(parsed)} to your wallet`,
    ],
  };
}

/** Review-sheet wording for a Route action. */
export function describeRouteAction(
  request: RouteActionRequest,
  owner: string,
): OwnerActionDescriptor {
  const { kind } = request;
  switch (request.kind) {
    case "create_route":
      return {
        kind,
        title: "New Route",
        summary: "Create your own Route contract on Stellar testnet, owned by your wallet.",
        amounts: [
          { label: "Route address", value: shortenAddress(request.predictedAddress, 7, 5) },
          { label: "Owner", value: shortenAddress(owner, 7, 5) },
        ],
        owner,
      };
    case "set_auto_repay": {
      const loan = `Loan #${request.loanId.toString()}`;
      const share = formatBps(request.sweepBps, 0);
      return {
        kind,
        title: "Loan share",
        summary:
          request.sweepBps === 0
            ? `Stop sending new test USDC in your Route to ${loan}.`
            : `Set aside ${share} of new test USDC in your Route for ${loan}.`,
        amounts: [
          { label: "Loan", value: loan },
          { label: "Loan share", value: share },
        ],
        owner,
        note: "The share does not leave by itself. Anyone can press Pay my loan now, and the money can only go to your loan.",
      };
    }
    case "set_payee": {
      const name = request.label ?? shortenAddress(request.payee, 7, 5);
      return {
        kind,
        title: "Payee limit",
        summary: `Allow ${name} to receive up to ${request.cap} test USDC in total until the end date.`,
        amounts: [
          { label: "Payee", value: name },
          { label: "Total limit", value: `${request.cap} test USDC` },
          { label: "End date", value: formatUtcTimestamp(request.expiresAt) },
        ],
        owner,
        note: "The limit counts every payment to this payee together. Changing it keeps what was already paid.",
      };
    }
    case "remove_payee": {
      const name = request.label ?? shortenAddress(request.payee, 7, 5);
      return {
        kind,
        title: "Payee removal",
        summary: `Remove ${name} from your list, so your Route can no longer pay them.`,
        amounts: [{ label: "Payee", value: name }],
        owner,
        note: "Removing a payee and adding them again starts their total from zero.",
      };
    }
    case "send_to_route":
      return {
        kind,
        title: "Deposit to your Route",
        summary: `Move ${request.amount} test USDC from your wallet into your Route.`,
        amounts: [
          { label: "Amount", value: `${request.amount} test USDC` },
          { label: "Route", value: shortenAddress(request.routeAddress, 7, 5) },
        ],
        owner,
      };
    case "route_pay": {
      const name = request.label ?? shortenAddress(request.to, 7, 5);
      return {
        kind,
        title: "Route payment",
        summary: `Send ${request.amount} test USDC from your Route to ${name}.`,
        amounts: [
          { label: "Payee", value: name },
          { label: "Amount", value: `${request.amount} test USDC` },
        ],
        owner,
      };
    }
    case "route_sweep": {
      const loan = `Loan #${request.loanId.toString()}`;
      return {
        kind,
        title: request.closesLoan ? "Loan payoff" : "Loan payment",
        summary: request.closesLoan
          ? `Pay off ${loan} from your Route with ${request.amountDisplay}.`
          : `Pay ${request.amountDisplay} from your Route toward ${loan}.`,
        amounts: [
          { label: "Payment", value: request.amountDisplay },
          { label: "Debt before", value: request.debtBeforeDisplay },
          { label: "Debt after", value: request.debtAfterDisplay },
        ],
        owner,
        note: request.closesLoan
          ? "This pays the whole debt. It closes the loan and frees your pledged shares."
          : undefined,
      };
    }
  }
}
