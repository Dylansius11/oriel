"use client";

import type { ReactNode } from "react";
import { cn } from "../../../lib/cn";
import { formatRouteNumber, type RouteFlowMetrics } from "../../../lib/data/route/logic";
import type { RouteReadStatus } from "../../../lib/data/route/types";
import { formatBps } from "../../../lib/format";
import { ValueSkeleton } from "../../ui/LiveDataPrimitives";

export type RouteDiagramStatus = "disconnected" | "loading" | "error" | "none" | "active";

export interface RouteFlowDiagramProps {
  metrics: RouteFlowMetrics;
  status: RouteDiagramStatus;
  payeesStatus: RouteReadStatus;
  activePayeesCount: number;
  expiredPayeesCount: number;
  pulseBranch: "loan" | "payee" | null;
}

function Figure({
  label,
  amount,
  missing,
  status,
  large = false,
  tone = "text-ink",
  testId,
}: {
  label: string;
  amount: bigint | null;
  /** Shown instead of a number when there is none to show. Never a made-up zero. */
  missing: string;
  status: RouteDiagramStatus;
  large?: boolean;
  tone?: string;
  testId?: string;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
        {label}
      </span>
      {status === "loading" ? (
        <ValueSkeleton className="h-7 w-28" />
      ) : (
        <p data-testid={testId} className="flex flex-wrap items-baseline gap-x-1.5">
          {amount === null ? (
            <span
              className={cn(
                "font-display-num text-[20px] leading-tight",
                status === "error" ? "text-ochre-text" : "text-muted",
              )}
            >
              {missing}
            </span>
          ) : (
            <>
              <span
                className={cn(
                  "font-display-num leading-tight",
                  large ? "text-[28px] lg:text-[32px]" : "text-[22px] lg:text-[24px]",
                  tone,
                )}
              >
                {formatRouteNumber(amount)}
              </span>
              <span className="font-mono text-[10px] text-muted">test USDC</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function Node({ highlight, children }: { highlight?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex h-full flex-col justify-center gap-1.5 border bg-vellum p-3.5 transition-colors duration-[var(--d-base)]",
        highlight ?? "border-hairline",
      )}
    >
      {children}
    </div>
  );
}

/**
 * The Route in one picture: money arrives, splits at the loan share, one branch shrinks the
 * loan and the other stays for payees. Horizontal from 768px, a vertical tree below it.
 */
export function RouteFlowDiagram({
  metrics,
  status,
  payeesStatus,
  activePayeesCount,
  expiredPayeesCount,
  pulseBranch,
}: RouteFlowDiagramProps) {
  const shown = status === "active";
  const missing = status === "error" ? "Unavailable" : "--";
  const loanLit = metrics.sweepReady || pulseBranch === "loan";
  const payeeLit = pulseBranch === "payee";

  const shareLabel = !shown
    ? "Loan share"
    : metrics.linkedLoanId === null
      ? "No loan linked"
      : `${formatBps(metrics.shareBps, 0)} to loan`;

  const loanName = metrics.linkedLoanId === null ? null : `Loan #${metrics.linkedLoanId}`;
  const debtClosed = metrics.sweepReason === "loan-closed";

  const loanNote = !shown
    ? "Shrinks your loan"
    : loanName === null
      ? "Link a loan to send it a share"
      : debtClosed
        ? `${loanName} is closed`
        : metrics.closesLoanOnSweep
          ? "Enough to pay it off and free your shares"
          : metrics.sweepReady
            ? "Ready to pay"
            : "Waits for new USDC";

  const payeeNote = !shown
    ? "Goes only to payees you allowed"
    : payeesStatus !== "ready"
      ? payeesStatus === "error"
        ? "Payee limits not read"
        : "Reading payee limits"
      : activePayeesCount + expiredPayeesCount === 0
        ? "No payees allowed yet"
        : `${activePayeesCount} ${activePayeesCount === 1 ? "payee" : "payees"} can be paid${
            expiredPayeesCount > 0 ? `, ${expiredPayeesCount} expired` : ""
          }`;

  const branchStroke = (lit: boolean, color: string) => ({
    stroke: lit ? color : "var(--ink)",
    strokeOpacity: lit ? 0.95 : 0.4,
    strokeWidth: lit ? 1.75 : 1.25,
    vectorEffect: "non-scaling-stroke" as const,
  });

  return (
    <figure aria-label="Route money flow" className="m-0 border border-hairline bg-paper p-3.5 sm:p-5">
      <div className="grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-4 md:self-center">
          <Node>
            <Figure
              label="In your Route"
              amount={shown ? metrics.routeBalance : null}
              missing={missing}
              status={status}
              large
              testId="route-flow-balance"
            />
            <p className="font-mono text-[11px] text-muted">
              {status === "none" ? "No Route yet" : "From your wallet or anyone else"}
            </p>
          </Node>
        </div>

        {/* Horizontal split (>=768px) */}
        <div aria-hidden="true" className="relative hidden md:col-span-2 md:block">
          <svg
            aria-hidden="true"
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            fill="none"
          >
            <line x1="0" y1="50" x2="36" y2="50" {...branchStroke(false, "var(--ink)")} />
            <path d="M 36 50 C 68 50 66 25 100 25" {...branchStroke(loanLit, "var(--gilt-600)")} />
            <path d="M 36 50 C 68 50 66 75 100 75" {...branchStroke(payeeLit, "var(--ok)")} />
          </svg>
          <span className="absolute left-[36%] top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-ink bg-vellum" />
          <span className="absolute right-0.5 top-1/4 size-2 -translate-y-1/2 rotate-45 border-r border-t border-ink/50" />
          <span className="absolute right-0.5 top-3/4 size-2 -translate-y-1/2 rotate-45 border-r border-t border-ink/50" />
          {pulseBranch && (
            <span
              className={cn(
                "animate-share-transit-x absolute right-3 size-2 -translate-y-1/2 rounded-full",
                pulseBranch === "loan" ? "top-1/4 bg-gilt-600" : "top-3/4 bg-ok",
              )}
            />
          )}
          <span className="absolute left-1/2 top-1/2 w-max max-w-full -translate-x-1/2 translate-y-3 border border-hairline bg-vellum px-1.5 py-0.5 text-center font-mono text-[10px] font-medium uppercase leading-tight tracking-[0.06em] text-ink tabular-nums">
            {shareLabel}
          </span>
        </div>

        {/* Vertical stem (<768px) */}
        <div className="relative flex flex-col items-start pl-4 md:hidden">
          <span aria-hidden="true" className="h-3 w-px bg-ink/40" />
          <span className="-ml-4 border border-hairline bg-vellum px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-ink tabular-nums">
            {shareLabel}
          </span>
          <span aria-hidden="true" className={cn("h-3 w-px", loanLit ? "bg-gilt-600" : "bg-ink/40")} />
          {pulseBranch && (
            <span
              aria-hidden="true"
              className={cn(
                "animate-share-transit-y absolute bottom-0 left-[13px] size-2 rounded-full",
                pulseBranch === "loan" ? "bg-gilt-600" : "bg-ok",
              )}
            />
          )}
        </div>

        <div className="grid gap-3 md:col-span-6 md:grid-rows-2">
          <div className="relative pl-8 md:pl-0">
            <span aria-hidden="true" className="absolute -bottom-3 left-4 top-0 w-px bg-ink/40 md:hidden" />
            <span aria-hidden="true" className="absolute left-4 top-1/2 h-px w-4 bg-ink/40 md:hidden" />
            <Node highlight={loanLit ? "border-gilt-600" : undefined}>
              <div className="flex flex-wrap justify-between gap-x-5 gap-y-2">
                <Figure
                  label="Waiting for your loan"
                  amount={shown ? metrics.waitingForLoan : null}
                  missing={missing}
                  status={status}
                  tone={loanLit ? "text-gilt-600" : "text-ink"}
                  testId="route-flow-loan"
                />
                <Figure
                  label={loanName ? `${loanName} debt` : "Loan debt"}
                  amount={shown && loanName ? metrics.linkedLoanDebt : null}
                  missing={shown ? (loanName ? "Not read" : "--") : missing}
                  status={status}
                  testId="route-flow-debt"
                />
              </div>
              <p className="font-mono text-[11px] text-ink-2">{loanNote}</p>
            </Node>
          </div>
          <div className="relative pl-8 md:pl-0">
            <span aria-hidden="true" className="absolute left-4 top-0 h-1/2 w-px bg-ink/40 md:hidden" />
            <span aria-hidden="true" className="absolute left-4 top-1/2 h-px w-4 bg-ink/40 md:hidden" />
            <Node highlight={payeeLit ? "border-ok" : undefined}>
              <Figure
                label="Stays for payees"
                amount={shown ? metrics.availableForPayees : null}
                missing={missing}
                status={status}
                testId="route-flow-payees"
              />
              <p className="font-mono text-[11px] text-ink-2">{payeeNote}</p>
            </Node>
          </div>
        </div>
      </div>
    </figure>
  );
}
