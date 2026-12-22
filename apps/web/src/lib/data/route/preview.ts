import type { PreparedOwnerCall } from "@oriel/sdk/owner-call";
import {
  describeOwnerAction,
  type OwnerActionRequest,
  type OwnerCallState,
} from "../owner-call-machine";
import { TIER2_RECEIPTS } from "../safeguards/receipts";
import { V03_MANIFEST } from "../v03-proofs";
import { ORIEL_PREVIEW_ENABLED } from "../wave1-logic";
import type {
  PayeeRule,
  RouteEvent,
  RouteLoanRead,
  RoutePaymentCheck,
  RouteReadStatus,
  RouteState,
} from "./types";

export const ROUTE_PREVIEW_KEYS = [
  "disconnected",
  "loading",
  "none",
  "new",
  "no-loan",
  "no-payee",
  "ready",
  "sweep",
  "refused",
  "expired",
  "closed",
  "take-back",
  "error",
  "partial",
  "review-sweep",
  "rejected",
  "tx-refused",
  "landed-sweep",
] as const;

export type RoutePreviewKey = (typeof ROUTE_PREVIEW_KEYS)[number];

export interface RoutePreviewSnapshot {
  walletConnected: boolean;
  ownerAddress: string | null;
  walletUsdc: bigint | null;
  loanRead: RouteLoanRead;
  route: RouteState | null;
  routeLoading: boolean;
  routeError: string | null;
  payees: ReadonlyArray<PayeeRule>;
  payeesStatus: RouteReadStatus;
  activity: ReadonlyArray<RouteEvent>;
  activityStatus: RouteReadStatus;
  /** Pre-filled "Pay someone" form and the contract answer recorded for it. */
  payForm?: { to: string; amount: string };
  check?: RoutePaymentCheck;
  closedLoanId?: bigint;
  /** Step 1 of "Take money back" landed and the second signature was cancelled. */
  takeBackPending?: boolean;
  sheet?: OwnerCallState;
  nowUnix: number;
}

const NOW = 1_798_000_000;
const OWNER = V03_MANIFEST.roles.deployer;
const ROUTE = TIER2_RECEIPTS.proofs.lb43OrielRoute.contractId;
const RECORDED = TIER2_RECEIPTS.proofs.lb43OrielRoute;
const USDC = 10_000_000n;

const LENDER: PayeeRule = {
  payee: V03_MANIFEST.roles.lp,
  cap: 1_000n * USDC,
  spent: 350n * USDC,
  remaining: 650n * USDC,
  expiresAt: NOW + 604_800,
  expired: false,
};
const EXPIRED: PayeeRule = {
  payee: V03_MANIFEST.roles.liquidator,
  cap: 500n * USDC,
  spent: 200n * USDC,
  remaining: 300n * USDC,
  expiresAt: NOW - 3_600,
  expired: true,
};

const ACTIVITY: ReadonlyArray<RouteEvent> = [
  {
    kind: "swept",
    loanId: 2n,
    inflow: 1_500n * USDC,
    swept: 750n * USDC,
    txHash: RECORDED.sweepRepayTx,
    ledger: RECORDED.sweepRepayLedger,
    at: "2026-12-20T13:30:12Z",
  },
  {
    kind: "paid",
    payee: LENDER.payee,
    amount: 350n * USDC,
    totalSpent: 350n * USDC,
    txHash: RECORDED.payAllowedTx,
    ledger: RECORDED.payAllowedLedger,
    at: "2026-12-20T13:29:48Z",
  },
];

function activeRoute(
  sweep: Extract<RouteState, { kind: "active" }>["sweep"],
  linked: boolean,
  balance: bigint,
): RouteState {
  return {
    kind: "active",
    address: ROUTE,
    balance,
    autoRepay: linked ? { loanId: 2n, sweepBps: 5000 } : null,
    sweep,
  };
}

const SWEEP_CLOSES: RouteState = activeRoute(
  { ready: true, inflow: 1_500n * USDC, amount: 750n * USDC, debt: 750n * USDC },
  true,
  1_500n * USDC,
);

const PREPARED: PreparedOwnerCall = {
  kind: "ready",
  unsignedXdr: "PREVIEW_UNSIGNED_XDR",
  account: ROUTE,
  result: 750n * USDC,
  simulatedLedger: 6_379_500,
  estimate: {
    totalFee: 130_000n,
    minResourceFee: 129_900n,
    instructions: 950_000,
    diskReadBytes: 2_000,
    writeBytes: 1_600,
  },
};

const SWEEP_REQUEST: OwnerActionRequest = {
  kind: "route_sweep",
  amountDisplay: "750.00 test USDC",
  loanId: 2n,
  debtBeforeDisplay: "750.00 test USDC",
  debtAfterDisplay: "0.00 test USDC",
  closesLoan: true,
};

function baseSnapshot(): RoutePreviewSnapshot {
  return {
    walletConnected: true,
    ownerAddress: OWNER,
    walletUsdc: 5_000n * USDC,
    loanRead: { status: "ready", loan: { loanId: 2n, debt: 4_500n * USDC } },
    route: activeRoute({ ready: false, reason: "no-inflow", inflow: 0n }, true, 1_500n * USDC),
    routeLoading: false,
    routeError: null,
    payees: [LENDER],
    payeesStatus: "ready",
    activity: ACTIVITY,
    activityStatus: "ready",
    nowUnix: NOW,
  };
}

/** Pure preview data for every Route state. Never used unless the preview flag is on. */
export function buildRoutePreviewFixture(key: string): RoutePreviewSnapshot | null {
  if (!(ROUTE_PREVIEW_KEYS as readonly string[]).includes(key)) return null;
  const base = baseSnapshot();
  const sweepLoan: RouteLoanRead = { status: "ready", loan: { loanId: 2n, debt: 750n * USDC } };
  const fresh = {
    route: activeRoute({ ready: false, reason: "not-set", inflow: 0n }, false, 0n),
    payees: [],
    activity: [],
  };

  switch (key as RoutePreviewKey) {
    case "disconnected":
      return {
        ...base,
        walletConnected: false,
        ownerAddress: null,
        walletUsdc: null,
        route: null,
        payees: [],
        activity: [],
      };
    case "loading":
      return { ...base, route: null, routeLoading: true, payees: [], activity: [] };
    case "none":
      return { ...base, route: { kind: "none", address: ROUTE }, payees: [], activity: [] };
    case "new":
      return { ...base, ...fresh };
    case "no-loan":
      return { ...base, ...fresh, loanRead: { status: "ready", loan: null } };
    case "no-payee":
      return {
        ...base,
        route: activeRoute({ ready: false, reason: "no-balance", inflow: 0n }, true, 0n),
        payees: [],
        activity: [],
      };
    case "ready":
      return base;
    case "sweep":
      return { ...base, loanRead: sweepLoan, route: SWEEP_CLOSES, payees: [LENDER, EXPIRED] };
    case "refused":
      return {
        ...base,
        payForm: { to: LENDER.payee, amount: "750" },
        check: {
          kind: "refused",
          code: 803,
          name: "CapExceeded",
          message:
            "Payment is over this payee's limit. The limit counts all payments to this payee. Pay less or raise it.",
          ledger: 6_379_415,
        },
      };
    case "expired":
      return {
        ...base,
        payees: [LENDER, EXPIRED],
        payForm: { to: EXPIRED.payee, amount: "100" },
        check: {
          kind: "refused",
          code: 802,
          name: "PayeeExpired",
          message: "This payee's end date has passed. Set a new end date before paying.",
          ledger: 6_379_417,
        },
      };
    case "closed":
      return {
        ...base,
        loanRead: { status: "ready", loan: null },
        route: activeRoute({ ready: false, reason: "loan-closed", inflow: 0n }, true, 750n * USDC),
        closedLoanId: 2n,
      };
    case "take-back":
      return {
        ...base,
        payees: [
          LENDER,
          {
            payee: OWNER,
            cap: 1_500n * USDC,
            spent: 0n,
            remaining: 1_500n * USDC,
            expiresAt: NOW + 86_400,
            expired: false,
          },
        ],
        takeBackPending: true,
      };
    case "error":
      return {
        ...base,
        route: null,
        routeError: "Testnet RPC could not read your Route.",
        payees: [],
        payeesStatus: "error",
        activity: [],
        activityStatus: "error",
      };
    case "partial":
      return {
        ...base,
        walletUsdc: null,
        loanRead: { status: "error" },
        route: activeRoute({ ready: false, reason: "no-inflow", inflow: 0n }, false, 1_500n * USDC),
        payees: [],
        payeesStatus: "error",
        activity: [],
        activityStatus: "error",
      };
    case "review-sweep":
      return {
        ...base,
        loanRead: sweepLoan,
        route: SWEEP_CLOSES,
        sheet: {
          phase: "review",
          outcome: "ready",
          descriptor: describeOwnerAction(SWEEP_REQUEST, OWNER),
          prepared: PREPARED,
        },
      };
    case "rejected":
      return {
        ...base,
        sheet: {
          phase: "failed",
          descriptor: describeOwnerAction(
            { kind: "send_to_route", amount: "1000", routeAddress: ROUTE },
            OWNER,
          ),
          prepared: PREPARED,
          stage: "sign",
          reason: "rejected",
          message: "You cancelled the signature in your wallet. Nothing was sent.",
          uncertain: false,
        },
      };
    case "tx-refused":
      return {
        ...base,
        loanRead: sweepLoan,
        route: SWEEP_CLOSES,
        sheet: {
          phase: "review",
          outcome: "refused",
          descriptor: describeOwnerAction(SWEEP_REQUEST, OWNER),
          refusal: {
            kind: "known",
            code: 806,
            name: "NothingToSweep",
            contract: "oriel-route",
            humanTitle: "Nothing to sweep",
            humanHint: "A sweep needs new test USDC, a share above zero and a loan with debt.",
          },
        },
      };
    case "landed-sweep":
      return {
        ...base,
        loanRead: { status: "ready", loan: null },
        route: activeRoute({ ready: false, reason: "loan-closed", inflow: 0n }, true, 750n * USDC),
        closedLoanId: 2n,
        sheet: {
          phase: "landed",
          descriptor: describeOwnerAction(SWEEP_REQUEST, OWNER),
          prepared: PREPARED,
          hash: RECORDED.sweepRepayTx,
          ledger: RECORDED.sweepRepayLedger,
          events: [],
          ownerAction: null,
        },
      };
  }
}

export function resolveRoutePreviewSnapshot(key: string | null): RoutePreviewSnapshot | null {
  if (!ORIEL_PREVIEW_ENABLED || !key) return null;
  return buildRoutePreviewFixture(key);
}
