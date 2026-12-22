import type { Refusal, WalletSession } from "@oriel/sdk";
import type {
  OwnerCallBuildResult,
  OwnerCallEvent,
  OwnerCallSignResult,
  OwnerCallSubmitResult,
  PreparedOwnerCall,
} from "@oriel/sdk/owner-call";
import { formatBps, formatUnits, shortenAddress } from "../format";
import { dispatchRouteBuild } from "./route/client";
import { describeRouteAction } from "./route/logic";
import type { RouteActionRequest } from "./route/types";
import { V03_MANIFEST } from "./v03-proofs";

export interface PreparedStrategyWithdrawal {
  strategy: string;
  requested: bigint;
  fullExit: boolean;
  quotedValue: bigint;
  quoteLedger: number;
}

export type OwnerActionRequest =
  | { kind: "open_loan"; asset: string; pledge: string; draw: string }
  | { kind: "borrow_more"; loanId: string; amount: string }
  | { kind: "add_collateral"; loanId: string; amount: string }
  | { kind: "release_collateral"; loanId: string; amount: string }
  | { kind: "repay"; loanId: string; amount: string }
  | { kind: "repay_and_close"; loanId: string; maxAmount: string }
  | { kind: "repay_in_full"; loanId: string; debtDisplay?: string }
  | { kind: "transfer_asset"; asset: string; to: string; amount: string }
  | { kind: "withdraw_free"; asset: string; amount: string }
  | { kind: "send_stable"; to: string; amount: string }
  | { kind: "add_test_assets" }
  | { kind: "move_in"; amount: string; destination: string }
  | { kind: "pool_deposit"; amount: string }
  | { kind: "pool_withdraw"; amount?: string; all?: boolean; expectedDisplay?: string }
  | { kind: "arm_protect"; buffer: bigint; perCall: bigint; dailyCap: bigint; warningBps: number }
  | { kind: "disarm_protect" }
  | { kind: "set_earn_limit"; strategy: string; strategyName: string; cap: bigint; totalCap: bigint }
  | { kind: "strategy_deposit"; strategy: string; strategyName: string; amount: bigint }
  | { kind: "strategy_withdraw"; strategy: string; strategyName: string; amount?: bigint; all?: boolean }
  | RouteActionRequest;

export type RouteActionKind = RouteActionRequest["kind"];

export function isRouteActionKind(kind: OwnerActionRequest["kind"]): kind is RouteActionKind {
  return (
    kind === "create_route" ||
    kind === "set_payee" ||
    kind === "remove_payee" ||
    kind === "set_auto_repay" ||
    kind === "send_to_route" ||
    kind === "route_pay" ||
    kind === "route_sweep"
  );
}

function isRouteActionRequest(request: OwnerActionRequest): request is RouteActionRequest {
  return isRouteActionKind(request.kind);
}

export type AutopilotActionKind =
  | "arm_protect"
  | "disarm_protect"
  | "set_earn_limit"
  | "strategy_deposit"
  | "strategy_withdraw";

export function isAutopilotActionKind(
  kind: OwnerActionRequest["kind"],
): kind is AutopilotActionKind {
  return (
    kind === "arm_protect" ||
    kind === "disarm_protect" ||
    kind === "set_earn_limit" ||
    kind === "strategy_deposit" ||
    kind === "strategy_withdraw"
  );
}

export function getPreparedStrategyWithdrawal(
  prepared: PreparedOwnerCall,
): PreparedStrategyWithdrawal | null {
  if ("withdrawal" in prepared && prepared.withdrawal && typeof prepared.withdrawal === "object") {
    return prepared.withdrawal as PreparedStrategyWithdrawal;
  }
  return null;
}

export type WalletActionKind =
  | "add_test_assets"
  | "move_in"
  | "pool_deposit"
  | "pool_withdraw";

export function isWalletActionKind(kind: OwnerActionRequest["kind"]): kind is WalletActionKind {
  return (
    kind === "add_test_assets" ||
    kind === "move_in" ||
    kind === "pool_deposit" ||
    kind === "pool_withdraw"
  );
}

export interface OwnerActionDescriptor {
  kind: OwnerActionRequest["kind"];
  title: string;
  summary: string;
  amounts: ReadonlyArray<{ label: string; value: string }>;
  owner: string;
  /** One plain warning or rule shown on the review step. */
  note?: string;
}

export type OwnerCallState =
  | { phase: "idle" }
  | { phase: "building"; descriptor: OwnerActionDescriptor }
  | {
      phase: "review";
      outcome: "ready";
      descriptor: OwnerActionDescriptor;
      prepared: PreparedOwnerCall;
    }
  | {
      phase: "review";
      outcome: "refused";
      descriptor: OwnerActionDescriptor;
      refusal: Refusal;
    }
  | {
      phase: "review";
      outcome: "failed";
      descriptor: OwnerActionDescriptor;
      stage: "build" | "simulate";
      reason: string;
      message: string;
    }
  | {
      phase: "signing";
      descriptor: OwnerActionDescriptor;
      prepared: PreparedOwnerCall;
    }
  | {
      phase: "submitting";
      descriptor: OwnerActionDescriptor;
      prepared: PreparedOwnerCall;
    }
  | {
      phase: "landed";
      descriptor: OwnerActionDescriptor;
      prepared: PreparedOwnerCall;
      hash: string;
      ledger: number;
      events: readonly OwnerCallEvent[];
      ownerAction: string | null;
    }
  | {
      phase: "failed";
      descriptor: OwnerActionDescriptor;
      prepared: PreparedOwnerCall;
      stage: "sign" | "submit";
      reason: string;
      message: string;
      hash?: string;
      ledger?: number;
      refusal?: Refusal;
      /** True for timeout, submission-unknown, or rpc-busy where tx may still land. */
      uncertain: boolean;
    };

export interface OwnerCallSdkBindings {
  build: (session: WalletSession, request: OwnerActionRequest) => Promise<OwnerCallBuildResult>;
  sign: (prepared: PreparedOwnerCall) => Promise<OwnerCallSignResult>;
  submit: (signedXdr: string) => Promise<OwnerCallSubmitResult>;
  onLanded?: (result: Extract<OwnerCallState, { phase: "landed" }>) => void | Promise<void>;
}

/** Normalize user-typed display amounts (strip $ and commas) for 7-decimal SDK builders. */
export function normalizeDecimalInput(raw: string): string {
  return raw.replaceAll(",", "").replaceAll("$", "").trim();
}

export function formatStroopsXlm(stroops: bigint): string {
  const whole = stroops / 10_000_000n;
  const frac = (stroops % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac} XLM` : `${whole.toString()} XLM`;
}

export function describeOwnerAction(
  request: OwnerActionRequest,
  owner: string,
): OwnerActionDescriptor {
  switch (request.kind) {
    case "open_loan":
      return {
        kind: request.kind,
        title: "Open loan",
        summary: `Pledge ${request.pledge} test ORSH in your Oriel account and draw ${request.draw} test USDC.`,
        amounts: [
          { label: "Pledge collateral", value: `${request.pledge} test ORSH` },
          { label: "Draw stablecoin", value: `${request.draw} test USDC` },
        ],
        owner,
      };
    case "borrow_more":
      return {
        kind: request.kind,
        title: "Borrow more test USDC",
        summary: `Draw ${request.amount} additional test USDC on Loan #${request.loanId}.`,
        amounts: [
          { label: "Loan", value: `#${request.loanId}` },
          { label: "Additional draw", value: `${request.amount} test USDC` },
        ],
        owner,
      };
    case "add_collateral":
      return {
        kind: request.kind,
        title: "Add collateral",
        summary: `Pledge ${request.amount} additional test ORSH to Loan #${request.loanId}.`,
        amounts: [
          { label: "Loan", value: `#${request.loanId}` },
          { label: "Add shares", value: `${request.amount} test ORSH` },
        ],
        owner,
      };
    case "release_collateral":
      return {
        kind: request.kind,
        title: "Release collateral",
        summary: `Unpledge ${request.amount} test ORSH from Loan #${request.loanId} while keeping them in your account.`,
        amounts: [
          { label: "Loan", value: `#${request.loanId}` },
          { label: "Release shares", value: `${request.amount} test ORSH` },
        ],
        owner,
      };
    case "repay":
      return {
        kind: request.kind,
        title: "Repay loan",
        summary: `Repay up to ${request.amount} test USDC on Loan #${request.loanId}.`,
        amounts: [
          { label: "Loan", value: `#${request.loanId}` },
          { label: "Repayment", value: `${request.amount} test USDC` },
        ],
        owner,
      };
    case "repay_and_close":
      return {
        kind: request.kind,
        title: "Repay and close loan",
        summary: `Pay off Loan #${request.loanId} (cap ${request.maxAmount} test USDC) and release the lien.`,
        amounts: [
          { label: "Loan", value: `#${request.loanId}` },
          { label: "Max payoff", value: `${request.maxAmount} test USDC` },
        ],
        owner,
      };
    case "repay_in_full":
      return {
        kind: request.kind,
        title: "Repay in full",
        summary: `Pay the live full balance on Loan #${request.loanId} (1% interest buffer; only exact payoff is debited) and release your shares.`,
        amounts: [
          { label: "Loan", value: `#${request.loanId}` },
          { label: "Payoff mode", value: "Full balance" },
          ...(request.debtDisplay ? [{ label: "Current debt", value: request.debtDisplay }] : []),
        ],
        owner,
      };
    case "transfer_asset":
      return {
        kind: request.kind,
        title: "Move shares out",
        summary: `Transfer ${request.amount} test ORSH out of your Oriel account.`,
        amounts: [
          { label: "Transfer", value: `${request.amount} test ORSH` },
          { label: "Recipient", value: shortenAddress(request.to, 7, 5) },
        ],
        owner,
      };
    case "withdraw_free":
      return {
        kind: request.kind,
        title: "Withdraw free shares",
        summary: `Withdraw ${request.amount} unpledged test ORSH to your owner wallet.`,
        amounts: [{ label: "Withdraw", value: `${request.amount} test ORSH` }],
        owner,
      };
    case "send_stable":
      return {
        kind: request.kind,
        title: "Send test USDC",
        summary: `Send ${request.amount} test USDC from your Oriel account.`,
        amounts: [
          { label: "Amount", value: `${request.amount} test USDC` },
          { label: "Recipient", value: shortenAddress(request.to, 7, 5) },
        ],
        owner,
      };
    case "add_test_assets":
      return {
        kind: request.kind,
        title: "Allow test tokens",
        summary:
          "Add trustlines for test ORSH and test USDC in your wallet in a single classic transaction.",
        amounts: [
          { label: "Test fund shares", value: "ORSH trustline" },
          { label: "Test stablecoin", value: "USDC trustline" },
        ],
        owner,
      };
    case "move_in":
      return {
        kind: request.kind,
        title: "Move shares in",
        summary: `Move ${request.amount} test ORSH from your wallet into your Oriel account. Both addresses belong to you.`,
        amounts: [
          { label: "Move amount", value: `${request.amount} test ORSH` },
          { label: "Destination", value: shortenAddress(request.destination, 7, 5) },
        ],
        owner,
      };
    case "pool_deposit":
      return {
        kind: request.kind,
        title: "Deposit test USDC",
        summary: `Supply ${request.amount} test USDC to the lending pool and receive LP shares.`,
        amounts: [{ label: "Deposit", value: `${request.amount} test USDC` }],
        owner,
      };
    case "pool_withdraw":
      return {
        kind: request.kind,
        title: request.all ? "Withdraw full position" : "Withdraw test USDC",
        summary: request.all
          ? "Redeem all of your LP shares from the lending pool back to your wallet as test USDC."
          : `Withdraw ${request.amount ?? "0"} test USDC from the lending pool to your wallet.`,
        amounts: [
          {
            label: request.all ? "Redeem" : "Withdraw",
            value: request.all
              ? request.expectedDisplay
                ? `All (${request.expectedDisplay})`
                : "All LP shares"
              : `${request.amount ?? "0"} test USDC`,
          },
        ],
        owner,
      };
    case "arm_protect": {
      const buf = `${formatUnits(request.buffer, { maxFractionDigits: 2 })} test USDC`;
      const perCall = `${formatUnits(request.perCall, { maxFractionDigits: 2 })} test USDC`;
      const dailyCap = `${formatUnits(request.dailyCap, { maxFractionDigits: 2 })} test USDC`;
      return {
        kind: request.kind,
        title: "Arm Protect",
        summary: `Reserve ${buf} in your Oriel account for automatic rescue repayments up to ${perCall} per call (${dailyCap} per day) at ${formatBps(request.warningBps)} warning LTV.`,
        amounts: [
          { label: "Protect buffer", value: buf },
          { label: "Limit per rescue", value: perCall },
          { label: "Daily limit", value: dailyCap },
          { label: "Warning line", value: formatBps(request.warningBps) },
          { label: "Helper address", value: shortenAddress(V03_MANIFEST.roles.keeper, 7, 5) },
        ],
        owner,
      };
    }
    case "disarm_protect":
      return {
        kind: request.kind,
        title: "Disarm Protect",
        summary:
          "Disable Protect on your Oriel account and release the reserved USDC buffer back to idle balance.",
        amounts: [
          { label: "Protect rule", value: "Disabled" },
          { label: "Reserved buffer", value: "0.00 test USDC" },
        ],
        owner,
      };
    case "set_earn_limit": {
      const capStr = `${formatUnits(request.cap, { maxFractionDigits: 2 })} test USDC`;
      const totalStr = `${formatUnits(request.totalCap, { maxFractionDigits: 2 })} test USDC`;
      return {
        kind: request.kind,
        title: `Set ${request.strategyName} Earn limit`,
        summary:
          request.cap === 0n
            ? `Set the ${request.strategyName} limit to 0.00 test USDC (total Earn limit ${totalStr}).`
            : `Allow up to ${capStr} in ${request.strategyName} (total Earn limit ${totalStr}).`,
        amounts: [
          { label: "Strategy", value: request.strategyName },
          { label: "Strategy cap", value: capStr },
          { label: "Total Earn limit", value: totalStr },
        ],
        owner,
      };
    }
    case "strategy_deposit": {
      const amtStr = `${formatUnits(request.amount, { maxFractionDigits: 2 })} test USDC`;
      return {
        kind: request.kind,
        title: `Deposit to ${request.strategyName}`,
        summary: `Allocate ${amtStr} of idle USDC from your Oriel account into ${request.strategyName} (simulated rate).`,
        amounts: [
          { label: "Strategy", value: request.strategyName },
          { label: "Deposit amount", value: amtStr },
        ],
        owner,
      };
    }
    case "strategy_withdraw": {
      const amtStr = `${formatUnits(request.amount ?? 0n, { maxFractionDigits: 2 })} test USDC`;
      return {
        kind: request.kind,
        title: request.all
          ? `Withdraw all from ${request.strategyName}`
          : `Withdraw from ${request.strategyName}`,
        summary: request.all
          ? `Withdraw the full quoted balance from ${request.strategyName} back to your Oriel account.`
          : `Withdraw ${amtStr} from ${request.strategyName} back to your Oriel account.`,
        amounts: [
          { label: "Strategy", value: request.strategyName },
          {
            label: request.all ? "Withdrawal mode" : "Withdraw amount",
            value: request.all ? "Full quoted balance" : amtStr,
          },
        ],
        owner,
      };
    }
    case "create_route":
    case "set_payee":
    case "remove_payee":
    case "set_auto_repay":
    case "send_to_route":
    case "route_pay":
    case "route_sweep":
      return describeRouteAction(request, owner);
  }
}

export async function dispatchOwnerCallBuild(
  session: WalletSession,
  request: OwnerActionRequest,
): Promise<OwnerCallBuildResult> {
  if (isRouteActionRequest(request)) {
    return dispatchRouteBuild(session, request);
  }

  if (isAutopilotActionKind(request.kind)) {
    const autopilotSdk = await import("@oriel/sdk/autopilot");
    switch (request.kind) {
      case "arm_protect":
        return autopilotSdk.buildArmProtect(session, {
          buffer: request.buffer,
          perCall: request.perCall,
          dailyCap: request.dailyCap,
          warningBps: request.warningBps,
        });
      case "disarm_protect":
        return autopilotSdk.buildDisarmProtect(session);
      case "set_earn_limit":
        return autopilotSdk.buildSetEarnLimit(session, {
          strategy: request.strategy,
          cap: request.cap,
          totalCap: request.totalCap,
        });
      case "strategy_deposit":
        return autopilotSdk.buildStrategyDeposit(session, {
          strategy: request.strategy,
          amount: request.amount,
        });
      case "strategy_withdraw":
        return request.all
          ? autopilotSdk.buildStrategyWithdraw(session, {
              strategy: request.strategy,
              all: true,
            })
          : autopilotSdk.buildStrategyWithdraw(session, {
              strategy: request.strategy,
              amount: request.amount ?? 0n,
            });
    }
  }

  if (isWalletActionKind(request.kind)) {
    const walletSdk = await import("@oriel/sdk/wallet-call");
    switch (request.kind) {
      case "add_test_assets":
        return walletSdk.buildAddTestAssets(session);
      case "move_in":
        return walletSdk.buildMoveIn(session, {
          amount: normalizeDecimalInput(request.amount),
        });
      case "pool_deposit":
        return walletSdk.buildPoolDeposit(session, {
          amount: normalizeDecimalInput(request.amount),
        });
      case "pool_withdraw":
        return request.all
          ? walletSdk.buildPoolWithdraw(session, { all: true })
          : walletSdk.buildPoolWithdraw(session, {
              amount: normalizeDecimalInput(request.amount ?? "0"),
            });
    }
  }

  const sdk = await import("@oriel/sdk/owner-call");
  switch (request.kind) {
    case "open_loan":
      return sdk.buildOpenLoan(session, {
        asset: request.asset,
        pledge: normalizeDecimalInput(request.pledge),
        draw: normalizeDecimalInput(request.draw),
      });
    case "borrow_more":
      return sdk.buildBorrowMore(session, {
        loanId: request.loanId,
        amount: normalizeDecimalInput(request.amount),
      });
    case "add_collateral":
      return sdk.buildAddCollateral(session, {
        loanId: request.loanId,
        amount: normalizeDecimalInput(request.amount),
      });
    case "release_collateral":
      return sdk.buildReleaseCollateral(session, {
        loanId: request.loanId,
        amount: normalizeDecimalInput(request.amount),
      });
    case "repay":
      return sdk.buildRepay(session, {
        loanId: request.loanId,
        amount: normalizeDecimalInput(request.amount),
      });
    case "repay_and_close":
      return sdk.buildRepayAndClose(session, {
        loanId: request.loanId,
        maxAmount: normalizeDecimalInput(request.maxAmount),
      });
    case "repay_in_full":
      return sdk.buildRepayInFull(session, { loanId: request.loanId });
    case "transfer_asset":
      return sdk.buildTransferAsset(session, {
        asset: request.asset,
        to: request.to,
        amount: normalizeDecimalInput(request.amount),
      });
    case "withdraw_free":
      return sdk.buildWithdrawFree(session, {
        asset: request.asset,
        amount: normalizeDecimalInput(request.amount),
      });
    case "send_stable":
      return sdk.buildSendStable(session, {
        to: request.to,
        amount: normalizeDecimalInput(request.amount),
      });
  }
}

const UNCERTAIN_SUBMIT_REASONS = new Set(["timeout", "submission-unknown", "rpc-busy"]);

/**
 * Pure controller implementing the LD-15 / Wave 1 signing state machine:
 * idle -> building -> review (ready | refused | failed) -> signing -> submitting -> landed | failed
 * Supports both owner_call and direct wallet-call actions through one pipeline.
 */
export class OwnerCallController {
  private state: OwnerCallState = { phase: "idle" };
  private seq = 0;
  private listeners = new Set<(next: OwnerCallState) => void>();

  constructor(private readonly bindings: OwnerCallSdkBindings) {}

  getState(): OwnerCallState {
    return this.state;
  }

  subscribe(listener: (next: OwnerCallState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(next: OwnerCallState) {
    this.state = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  /** Cancel is permitted at every step before submit (building, review, signing) and resets after terminal states. */
  cancel(): boolean {
    if (this.state.phase === "submitting") return false;
    this.seq += 1;
    this.setState({ phase: "idle" });
    return true;
  }

  async simulate(session: WalletSession, request: OwnerActionRequest): Promise<OwnerCallState> {
    const runSeq = ++this.seq;
    const descriptor = describeOwnerAction(request, session.owner);
    this.setState({ phase: "building", descriptor });

    const built = await this.bindings.build(session, request);
    if (runSeq !== this.seq) return this.state;

    if (built.kind === "ready") {
      this.setState({ phase: "review", outcome: "ready", descriptor, prepared: built });
    } else if (built.kind === "refused") {
      this.setState({ phase: "review", outcome: "refused", descriptor, refusal: built.refusal });
    } else {
      this.setState({
        phase: "review",
        outcome: "failed",
        descriptor,
        stage: built.stage,
        reason: built.reason,
        message: built.message,
      });
    }
    return this.state;
  }

  async approveAndSubmit(): Promise<OwnerCallState> {
    const current = this.state;
    if (current.phase !== "review" || current.outcome !== "ready") {
      return current;
    }

    const runSeq = ++this.seq;
    const { descriptor, prepared } = current;
    this.setState({ phase: "signing", descriptor, prepared });

    const signed = await this.bindings.sign(prepared);
    if (runSeq !== this.seq) return this.state;

    if (signed.kind !== "signed") {
      this.setState({
        phase: "failed",
        descriptor,
        prepared,
        stage: "sign",
        reason: signed.reason,
        message: signed.message,
        uncertain: false,
      });
      return this.state;
    }

    // Once broadcast begins, cancel is locked to prevent hiding an in-flight transaction.
    this.setState({ phase: "submitting", descriptor, prepared });
    const submitted = await this.bindings.submit(signed.signedXdr);

    if (submitted.kind === "landed") {
      const ownerAction =
        submitted.events.find((ev) => typeof ev.ownerAction === "string")?.ownerAction ?? null;
      const landedState: Extract<OwnerCallState, { phase: "landed" }> = {
        phase: "landed",
        descriptor,
        prepared,
        hash: submitted.hash,
        ledger: submitted.ledger,
        events: submitted.events,
        ownerAction,
      };
      this.setState(landedState);
      await this.bindings.onLanded?.(landedState);
      return landedState;
    }

    if (submitted.kind === "refused") {
      const refusedFail: OwnerCallState = {
        phase: "failed",
        descriptor,
        prepared,
        stage: "submit",
        reason: submitted.refusal.name,
        message: submitted.refusal.humanTitle,
        hash: submitted.hash,
        ledger: submitted.ledger,
        refusal: submitted.refusal,
        uncertain: false,
      };
      this.setState(refusedFail);
      return refusedFail;
    }

    const failedState: OwnerCallState = {
      phase: "failed",
      descriptor,
      prepared,
      stage: "submit",
      reason: submitted.reason,
      message: submitted.message,
      hash: submitted.hash,
      ledger: submitted.ledger,
      uncertain: UNCERTAIN_SUBMIT_REASONS.has(submitted.reason),
    };
    this.setState(failedState);
    return failedState;
  }
}
