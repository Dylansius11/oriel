"use client";

import { type ReactNode, useState } from "react";
import { formatRouteUsdc, resolveActiveSetupStep } from "../../../lib/data/route/logic";
import type {
  RouteActionRequest,
  RouteLoanRead,
  RouteReadStatus,
  RouteState,
  TestPayee,
} from "../../../lib/data/route/types";
import { contractExplorerUrl } from "../../../lib/explorer";
import { formatBps, shortenAddress } from "../../../lib/format";
import { Button } from "../../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";
import { RouteAllowPayeeForm } from "./RouteAllowPayeeForm";
import { chipClass, StepHead, TEXT_BUTTON_CLASS } from "./RouteFields";

const SHARE_PRESETS = [0, 2500, 5000, 7500, 10000] as const;

export interface RouteSetupProps {
  route: RouteState;
  loanRead: RouteLoanRead;
  payeesCount: number;
  payeesStatus: RouteReadStatus;
  testPayees: readonly TestPayee[];
  labelFor: (address: string) => string;
  nowUnix: number;
  editingAutoRepay: boolean;
  onEditAutoRepay: (editing: boolean) => void;
  /** Null is closed; a string opens the payee form, prefilled with that address. */
  addingPayee: string | null;
  onAddPayee: (address: string | null) => void;
  onAction: (request: RouteActionRequest) => void;
  onRetry: () => void;
}

function DoneLine({
  done,
  step,
  children,
  action,
}: {
  done: boolean;
  step: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3 bg-paper/60 px-4 py-1 font-mono text-[11.5px] sm:px-5">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-ink tabular-nums">
        {done ? (
          <CheckIcon size={12} className="text-ok" />
        ) : (
          <span className="size-1.5 rounded-full bg-muted" aria-hidden="true" />
        )}
        <span className="uppercase tracking-[0.07em] text-muted">{step}</span>
        {children}
      </span>
      {action}
    </div>
  );
}

function LinkLoanForm({
  route,
  loanRead,
  onAction,
  onRetry,
  onClose,
  onSkip,
  editing,
}: {
  route: Extract<RouteState, { kind: "active" }>;
  loanRead: RouteLoanRead;
  onAction: (request: RouteActionRequest) => void;
  onRetry: () => void;
  onClose: () => void;
  onSkip: () => void;
  editing: boolean;
}) {
  const [shareBps, setShareBps] = useState(route.autoRepay?.sweepBps ?? 5000);
  const loan = loanRead.status === "ready" ? loanRead.loan : null;

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <StepHead
        title="STEP 2 OF 3 . LINK YOUR LOAN"
        aside={
          editing && (
            <Button variant="quiet" size="md" onClick={onClose}>
              Close
            </Button>
          )
        }
      />
      {loanRead.status === "loading" ? (
        <ValueSkeleton className="h-11 w-full" />
      ) : loanRead.status === "error" ? (
        <ReadErrorStrip message="Could not read your loan." onRetry={onRetry} />
      ) : !loan ? (
        <div className="flex flex-col gap-3 border border-hairline bg-paper p-4 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-[13.5px] leading-relaxed text-ink-2">
            You have no open loan. Borrow first, or allow payees now and link a loan later.
          </p>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button variant="secondary" size="md" href="/app/borrow">
              Go to Borrow
              <ArrowRightIcon size={12} />
            </Button>
            <Button variant="primary" size="md" onClick={onSkip}>
              Continue to step 3
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <label htmlFor="route-share-slider" className="block text-[14px] text-ink">
            <strong className="font-medium tabular-nums">{formatBps(shareBps, 0)}</strong> of new
            USDC goes to Loan #{loan.loanId.toString()}{" "}
            <span className="text-muted tabular-nums">({formatRouteUsdc(loan.debt)} debt)</span>
          </label>
          {/* The range input draws no track of its own. */}
          <div className="relative">
            <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-ink/25" />
            <span
              aria-hidden="true"
              className="absolute left-0 top-1/2 h-0.5 -translate-y-1/2 bg-gilt-600"
              style={{ width: `${shareBps / 100}%` }}
            />
            <input
              id="route-share-slider"
              // biome-ignore lint/a11y/noAutofocus: the person just pressed "Change"
              autoFocus={editing}
              type="range"
              min={0}
              max={10000}
              step={500}
              value={shareBps}
              aria-valuetext={`${formatBps(shareBps, 0)} to the loan`}
              onChange={(e) => setShareBps(Number(e.target.value))}
              className="oriel-vernier-range relative h-11 w-full"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {SHARE_PRESETS.map((bps) => (
              <button
                key={bps}
                type="button"
                aria-pressed={shareBps === bps}
                onClick={() => setShareBps(bps)}
                className={chipClass(shareBps === bps)}
              >
                {formatBps(bps, 0)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                onAction({ kind: "set_auto_repay", loanId: loan.loanId, sweepBps: shareBps });
                onClose();
              }}
            >
              Save share (1 signature)
            </Button>
            {!route.autoRepay && (
              <Button variant="quiet" size="md" onClick={onSkip}>
                Skip for now
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Create the Route, link a loan, allow a payee. Only the next step is open. */
export function RouteSetup({
  route,
  loanRead,
  payeesCount,
  payeesStatus,
  testPayees,
  labelFor,
  nowUnix,
  editingAutoRepay,
  onEditAutoRepay,
  addingPayee,
  onAddPayee,
  onAction,
  onRetry,
}: RouteSetupProps) {
  const [skippedLoanStep, setSkippedLoanStep] = useState(false);

  if (route.kind === "none") {
    return (
      <div className="border border-hairline bg-vellum">
        <div className="space-y-4 p-4 sm:p-5">
          <StepHead
            title="STEP 1 OF 3 . CREATE YOUR ROUTE"
            aside={
              <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                1 wallet signature
              </span>
            }
          />
          <p className="max-w-[60ch] text-[14px] leading-relaxed text-ink-2">
            Your Route is a contract only your wallet controls. It will live at this address.
          </p>
          <p className="break-all border border-hairline bg-paper px-4 py-3 font-mono text-[12px] text-ink">
            {route.address}
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={() => onAction({ kind: "create_route", predictedAddress: route.address })}
          >
            Create Route (1 signature)
          </Button>
        </div>
      </div>
    );
  }

  const step = resolveActiveSetupStep({
    route,
    // Unknown payees must not open step 3 as if there were none.
    payeesCount: payeesStatus === "ready" ? payeesCount : 1,
    skippedLoanStep,
  });
  const linkedClosed = !route.sweep.ready && route.sweep.reason === "loan-closed";
  const linking = step === 2 || editingAutoRepay;
  const adding = addingPayee !== null || (step === 3 && !editingAutoRepay);

  return (
    <div className="divide-y divide-hairline border border-hairline bg-vellum">
      <DoneLine done step="1. Route">
        <a
          href={contractExplorerUrl(route.address)}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex min-h-11 items-center gap-1 underline underline-offset-4 hover:text-gilt-600"
        >
          {shortenAddress(route.address, 7, 5)}
          <ArrowUpRightIcon size={11} />
        </a>
        <span className="text-muted">owned by your wallet</span>
      </DoneLine>

      {linking ? (
        <LinkLoanForm
          route={route}
          loanRead={loanRead}
          editing={editingAutoRepay}
          onAction={onAction}
          onRetry={onRetry}
          onClose={() => onEditAutoRepay(false)}
          onSkip={() => {
            setSkippedLoanStep(true);
            onEditAutoRepay(false);
          }}
        />
      ) : (
        <DoneLine
          done={Boolean(route.autoRepay) && !linkedClosed}
          step="2. Loan share"
          action={
            <button type="button" onClick={() => onEditAutoRepay(true)} className={TEXT_BUTTON_CLASS}>
              {!route.autoRepay ? "Link loan" : linkedClosed ? "Link next loan" : "Change"}
            </button>
          }
        >
          <span>
            {!route.autoRepay
              ? "No loan linked"
              : linkedClosed
                ? `Loan #${route.autoRepay.loanId} is closed`
                : `${formatBps(route.autoRepay.sweepBps, 0)} to Loan #${route.autoRepay.loanId}`}
          </span>
        </DoneLine>
      )}

      {adding ? (
        <RouteAllowPayeeForm
          key={addingPayee ?? ""}
          initialAddress={addingPayee ?? ""}
          testPayees={testPayees}
          labelFor={labelFor}
          nowUnix={nowUnix}
          onAction={onAction}
          onClose={() => onAddPayee(null)}
          closable={addingPayee !== null}
        />
      ) : (
        (payeesCount > 0 || payeesStatus !== "ready") && (
          <DoneLine
            done={payeesStatus === "ready"}
            step="3. Payees"
            action={
              <button type="button" onClick={() => onAddPayee("")} className={TEXT_BUTTON_CLASS}>
                Allow payee
              </button>
            }
          >
            <span>
              {payeesStatus === "ready"
                ? `${payeesCount} on your list`
                : payeesStatus === "error"
                  ? "Limits not read"
                  : "Reading limits"}
            </span>
          </DoneLine>
        )
      )}
    </div>
  );
}
