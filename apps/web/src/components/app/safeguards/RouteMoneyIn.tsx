"use client";

import { useState } from "react";
import {
  formatRoutePlain7,
  formatRouteUsdc,
  type RouteFlowMetrics,
} from "../../../lib/data/route/logic";
import type { RouteActionRequest, RouteState } from "../../../lib/data/route/types";
import { formatBps, parseUnits } from "../../../lib/format";
import { Button } from "../../ui/Button";
import { ValueSkeleton } from "../../ui/LiveDataPrimitives";
import { chipClass, INPUT_CLASS, PanelTitle } from "./RouteFields";

const SEND_PRESETS = ["500", "1000", "5000"] as const;

export function SendInPanel({
  routeAddress,
  walletUsdc,
  onAction,
}: {
  routeAddress: string;
  /** Null when the wallet balance could not be read. */
  walletUsdc: bigint | "loading" | null;
  onAction: (request: RouteActionRequest) => void;
}) {
  const [amount, setAmount] = useState("1000");
  const parsed = parseUnits(amount, 7);
  const problem =
    parsed === null
      ? "Enter a number with at most seven decimals."
      : typeof walletUsdc === "bigint" && parsed > walletUsdc
        ? "That is more than your wallet holds."
        : null;
  const valid = problem === null && parsed !== null && parsed > 0n;

  return (
    <form
      className="space-y-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid || parsed === null) return;
        onAction({ kind: "send_to_route", amount: formatRoutePlain7(parsed), routeAddress });
      }}
    >
      <PanelTitle
        aside={
          walletUsdc === "loading" ? (
            <ValueSkeleton className="h-4 w-32" />
          ) : (
            <span className="font-mono text-[11px] text-muted tabular-nums">
              {walletUsdc === null
                ? "Wallet balance not read"
                : `Wallet: ${formatRouteUsdc(walletUsdc)}`}
            </span>
          )
        }
      >
        SEND TEST USDC IN
      </PanelTitle>

      <label htmlFor="route-send-in" className="sr-only">
        Test USDC to send into your Route
      </label>
      <input
        id="route-send-in"
        type="text"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        aria-invalid={problem !== null || undefined}
        aria-describedby={problem ? "route-send-in-error" : undefined}
        className={INPUT_CLASS}
      />
      {problem && (
        <p id="route-send-in-error" className="font-mono text-[11px] text-oxblood">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {SEND_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={amount === preset}
            onClick={() => setAmount(preset)}
            className={chipClass(amount === preset)}
          >
            {Number(preset).toLocaleString("en-US")}
          </button>
        ))}
      </div>
      <Button variant="secondary" size="md" type="submit" disabled={!valid}>
        Send to Route (1 signature)
      </Button>
    </form>
  );
}

export function PayLoanPanel({
  route,
  metrics,
  onAction,
}: {
  route: Extract<RouteState, { kind: "active" }>;
  metrics: RouteFlowMetrics;
  onAction: (request: RouteActionRequest) => void;
}) {
  const { autoRepay, sweep } = route;

  return (
    <div className="space-y-3.5">
      <PanelTitle
        aside={
          autoRepay && (
            <span className="font-mono text-[11px] text-muted tabular-nums">
              Loan #{autoRepay.loanId.toString()} . {formatBps(autoRepay.sweepBps, 0)}
            </span>
          )
        }
      >
        PAY YOUR LOAN
      </PanelTitle>

      {sweep.ready && autoRepay ? (
        <div className="space-y-3.5">
          <dl className="divide-y divide-hairline border border-hairline bg-paper px-3.5 font-mono text-[12px] tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-x-3 py-2">
              <dt className="text-muted">Payment</dt>
              <dd className="font-medium text-gilt-600">{formatRouteUsdc(sweep.amount)}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 py-2">
              <dt className="text-muted">Debt before</dt>
              <dd className="text-ink">{formatRouteUsdc(sweep.debt)}</dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 py-2">
              <dt className="text-muted">Debt after</dt>
              <dd className="font-medium text-ok">
                {formatRouteUsdc(metrics.debtAfterSweep ?? 0n)}
              </dd>
            </div>
          </dl>

          {metrics.closesLoanOnSweep && (
            <p className="border border-ok/40 bg-ok-fill/45 px-3.5 py-2.5 text-[13px] leading-snug text-ink">
              This pays the whole debt. Loan #{autoRepay.loanId.toString()} closes and your shares
              are free.
            </p>
          )}

          <Button
            variant="primary"
            size="md"
            onClick={() =>
              onAction({
                kind: "route_sweep",
                amountDisplay: formatRouteUsdc(sweep.amount),
                loanId: autoRepay.loanId,
                debtBeforeDisplay: formatRouteUsdc(sweep.debt),
                debtAfterDisplay: formatRouteUsdc(metrics.debtAfterSweep ?? 0n),
                closesLoan: metrics.closesLoanOnSweep,
              })
            }
          >
            {metrics.closesLoanOnSweep ? "Pay off loan and free shares" : "Pay my loan now"}
          </Button>
        </div>
      ) : (
        <p className="border border-hairline bg-paper px-3.5 py-3 text-[13px] leading-relaxed text-ink-2">
          {!autoRepay || metrics.sweepReason === "not-set"
            ? "Link a loan with a share above 0% to pay it from here."
            : metrics.sweepReason === "loan-closed"
              ? "The linked loan is closed. Link your next loan to pay it from here."
              : metrics.sweepReason === "no-balance"
                ? "Your Route is empty. Send test USDC in first."
                : "Nothing new to pay. The next USDC that arrives sets aside its share."}
        </p>
      )}
    </div>
  );
}
