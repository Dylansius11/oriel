import type {
  PayeeRule,
  RouteEvent,
  RoutePaymentCheck,
  RouteState,
} from "@oriel/sdk/route";

export type { PayeeRule, RouteEvent, RoutePaymentCheck, RouteState };

export interface TestPayee {
  readonly address: string;
  readonly label: string;
}

/** The seven Route actions, all signed through the shared owner-call machine. */
export type RouteActionRequest =
  | { kind: "create_route"; predictedAddress: string }
  | { kind: "set_payee"; payee: string; cap: string; expiresAt: number; label?: string }
  | { kind: "remove_payee"; payee: string; label?: string }
  | { kind: "set_auto_repay"; loanId: bigint; sweepBps: number }
  | { kind: "send_to_route"; amount: string; routeAddress: string }
  | { kind: "route_pay"; to: string; amount: string; label?: string }
  | {
      kind: "route_sweep";
      amountDisplay: string;
      loanId: bigint;
      debtBeforeDisplay: string;
      debtAfterDisplay: string;
      closesLoan: boolean;
    };

/** The connected account's open loan, as far as it could be read. A failed read is never "no loan". */
export type RouteLoanRead =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; loan: { loanId: bigint; debt: bigint } | null };

export type RouteReadStatus = "loading" | "error" | "ready";
