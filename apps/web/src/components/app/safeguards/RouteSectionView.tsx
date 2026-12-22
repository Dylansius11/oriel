"use client";

import { type ReactNode, useState } from "react";
import { cn } from "../../../lib/cn";
import { computeRouteFlowMetrics } from "../../../lib/data/route/logic";
import type {
  PayeeRule,
  RouteActionRequest,
  RouteEvent,
  RouteLoanRead,
  RoutePaymentCheck,
  RouteReadStatus,
  RouteState,
  TestPayee,
} from "../../../lib/data/route/types";
import { TIER2_CAPTURED_DATE, TIER2_RECEIPTS } from "../../../lib/data/safeguards/receipts";
import { contractExplorerUrl, txExplorerUrl } from "../../../lib/explorer";
import { shortenAddress } from "../../../lib/format";
import { MicroTextBorder, RegistrationFrame, WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";
import { type RouteDiagramStatus, RouteFlowDiagram } from "./RouteFlowDiagram";
import { PayLoanPanel, SendInPanel } from "./RouteMoneyIn";
import { RoutePayCheck } from "./RoutePayCheck";
import { RoutePayees } from "./RoutePayees";
import { RouteReceipts } from "./RouteReceipts";
import { RouteSetup } from "./RouteSetup";
import { RouteTakeBack } from "./RouteTakeBack";

export interface RouteSectionViewProps {
  walletConnected: boolean;
  ownerAddress: string | null;
  walletUsdc: bigint | "loading" | null;
  loanRead: RouteLoanRead;
  route: RouteState | null;
  routeLoading: boolean;
  routeError: string | null;
  payees: ReadonlyArray<PayeeRule>;
  payeesStatus: RouteReadStatus;
  activity: ReadonlyArray<RouteEvent>;
  activityStatus: RouteReadStatus;
  testPayees: readonly TestPayee[];
  pulseBranch: "loan" | "payee" | null;
  /** Loan the last sweep was meant to pay off; celebrated once the chain agrees it is gone. */
  closedLoanId: bigint | null;
  pendingTakeBack: Extract<RouteActionRequest, { kind: "route_pay" }> | null;
  initialPayForm?: { to: string; amount: string };
  nowUnixOverride?: number;
  onRetryReads: () => void;
  onConnectWallet: () => void;
  onCheckPayment: (input: { to: string; amount: string }) => Promise<RoutePaymentCheck>;
  onAction: (request: RouteActionRequest) => void;
  onStartTakeBack: (steps: ReadonlyArray<RouteActionRequest>) => void;
  onContinueTakeBack: () => void;
  onDismissTakeBack: () => void;
  onDismissClosedBanner: () => void;
}

const RECORDED = TIER2_RECEIPTS.proofs.lb43OrielRoute;

function Cell({ className, children }: { className: string; children: ReactNode }) {
  return <div className={cn("min-w-0 bg-vellum p-4 sm:p-5", className)}>{children}</div>;
}

/** Section 04: money in shrinks the loan, money out only goes where the owner allowed. */
export function RouteSectionView({
  walletConnected,
  ownerAddress,
  walletUsdc,
  loanRead,
  route,
  routeLoading,
  routeError,
  payees,
  payeesStatus,
  activity,
  activityStatus,
  testPayees,
  pulseBranch,
  closedLoanId,
  pendingTakeBack,
  initialPayForm,
  nowUnixOverride,
  onRetryReads,
  onConnectWallet,
  onCheckPayment,
  onAction,
  onStartTakeBack,
  onContinueTakeBack,
  onDismissTakeBack,
  onDismissClosedBanner,
}: RouteSectionViewProps) {
  const nowUnix = nowUnixOverride ?? Math.floor(Date.now() / 1000);
  const [editingAutoRepay, setEditingAutoRepay] = useState(false);
  const [addingPayee, setAddingPayee] = useState<string | null>(null);
  const [editingPayee, setEditingPayee] = useState<string | null>(null);

  const openLoan = loanRead.status === "ready" ? loanRead.loan : null;
  const metrics = computeRouteFlowMetrics(route, openLoan);
  const activeRoute = walletConnected && !routeError && route?.kind === "active" ? route : null;
  const status: RouteDiagramStatus = !walletConnected
    ? "disconnected"
    : routeError
      ? "error"
      : routeLoading || !route
        ? "loading"
        : route.kind;
  const showClosed =
    closedLoanId !== null && loanRead.status === "ready" && openLoan?.loanId !== closedLoanId;

  const labelFor = (address: string): string => {
    if (address === ownerAddress) return "Your wallet";
    return testPayees.find((tp) => tp.address === address)?.label ?? shortenAddress(address, 6, 4);
  };

  return (
    <section id="route" aria-labelledby="route-heading">
      <RegistrationFrame
        surface="vellum"
        tickTone={metrics.sweepReady ? "gilt" : "ink"}
        padded={false}
        className="overflow-hidden"
      >
        <MicroTextBorder
          text="ORIEL-ROUTE . CAPEXCEEDED #803 . PAYEENOTALLOWED #801 . PERMISSIONLESS SWEEP . "
          className="border-t-0"
        />

        <div className="flex flex-col justify-between gap-4 border-b border-hairline p-4 sm:p-7 lg:flex-row lg:items-end">
          <div className="max-w-[64ch] space-y-1.5">
            <span className="font-mono-label text-muted">04 . ROUTE (AUTO-REPAY &amp; SPEND CAPS)</span>
            <h2 id="route-heading" className="font-display text-[clamp(26px,2.8vw,34px)] leading-[1.06] text-ink">
              Money in shrinks your loan. Money out only goes where you allowed.
            </h2>
          </div>
          <div className="shrink-0">
            {status === "disconnected" ? (
              <WaxSeal label="Not connected" tone="sim" size="sm" />
            ) : status === "error" ? (
              <WaxSeal label="Read failed" tone="ochre" size="sm" />
            ) : status === "loading" ? (
              <ValueSkeleton className="h-6 w-28" />
            ) : activeRoute ? (
              <a
                href={contractExplorerUrl(activeRoute.address)}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-11 items-center gap-1.5 border border-hairline bg-paper px-2.5 font-mono text-[10.5px] uppercase tracking-[0.07em] text-ink-2 transition-colors hover:border-ink hover:text-ink"
              >
                Your Route {shortenAddress(activeRoute.address, 6, 4)}
                <ArrowUpRightIcon size={11} />
              </a>
            ) : (
              <WaxSeal label="Not created" tone="sim" size="sm" />
            )}
          </div>
        </div>

        <div className="space-y-5 p-4 sm:p-7">
          <RouteFlowDiagram
            metrics={metrics}
            status={status}
            payeesStatus={payeesStatus}
            activePayeesCount={payees.filter((p) => !p.expired).length}
            expiredPayeesCount={payees.filter((p) => p.expired).length}
            pulseBranch={pulseBranch}
          />

          {status === "error" && routeError && (
            <ReadErrorStrip message={routeError} onRetry={onRetryReads} />
          )}

          {status === "disconnected" && (
            <div className="flex flex-col justify-between gap-4 border border-hairline bg-paper p-5 sm:flex-row sm:items-center">
              <p className="max-w-[56ch] text-[14px] leading-relaxed text-ink-2">
                Connect a Stellar testnet wallet to create your own Route and try its rules.
              </p>
              <Button variant="primary" size="md" onClick={onConnectWallet} className="shrink-0">
                Connect wallet
              </Button>
            </div>
          )}

          {showClosed && (
            <div
              role="status"
              data-testid="route-loan-closed-banner"
              className="flex flex-col justify-between gap-4 border border-ok/45 bg-ok-fill/45 p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <WaxSeal label="Loan closed" tone="ok" size="sm" />
                <p className="font-display text-[22px] leading-snug text-ink">
                  Loan #{closedLoanId.toString()} is paid off. Your shares are free.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {openLoan ? (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => {
                      setEditingAutoRepay(true);
                      onDismissClosedBanner();
                    }}
                  >
                    Link Loan #{openLoan.loanId.toString()}
                  </Button>
                ) : (
                  <Button variant="primary" size="md" href="/app/borrow">
                    Open next loan
                    <ArrowRightIcon size={12} />
                  </Button>
                )}
                <Button variant="quiet" size="md" onClick={onDismissClosedBanner}>
                  Dismiss
                </Button>
              </div>
            </div>
          )}

          {walletConnected && !routeError && !routeLoading && route && (
            <RouteSetup
              route={route}
              loanRead={loanRead}
              payeesCount={payees.length}
              payeesStatus={payeesStatus}
              testPayees={testPayees}
              labelFor={labelFor}
              nowUnix={nowUnix}
              editingAutoRepay={editingAutoRepay}
              onEditAutoRepay={setEditingAutoRepay}
              addingPayee={addingPayee}
              onAddPayee={setAddingPayee}
              onAction={onAction}
              onRetry={onRetryReads}
            />
          )}

          {activeRoute && (
            // Rows are shared by both columns, so the two columns always end together.
            <div className="grid grid-cols-1 gap-px border border-hairline bg-hairline lg:grid-cols-12">
              <Cell className="lg:col-span-5 lg:col-start-1 lg:row-start-1">
                <SendInPanel routeAddress={activeRoute.address} walletUsdc={walletUsdc} onAction={onAction} />
              </Cell>
              <Cell className="lg:col-span-5 lg:col-start-1 lg:row-start-2">
                <PayLoanPanel route={activeRoute} metrics={metrics} onAction={onAction} />
              </Cell>
              <Cell className="lg:col-span-5 lg:col-start-1 lg:row-start-3">
                <RouteTakeBack
                  balance={activeRoute.balance}
                  payees={payees}
                  payeesStatus={payeesStatus}
                  ownerAddress={ownerAddress}
                  nowUnix={nowUnix}
                  pending={pendingTakeBack}
                  onStart={onStartTakeBack}
                  onContinue={onContinueTakeBack}
                  onDismiss={onDismissTakeBack}
                />
              </Cell>
              <Cell className="lg:col-span-7 lg:col-start-6 lg:row-start-1">
                <RoutePayCheck
                  routeBalance={activeRoute.balance}
                  payees={payees}
                  payeesStatus={payeesStatus}
                  ownerAddress={ownerAddress}
                  testPayees={testPayees}
                  labelFor={labelFor}
                  initialForm={initialPayForm}
                  onCheckPayment={onCheckPayment}
                  onAction={onAction}
                  onRenewPayee={(address) => {
                    if (payees.some((p) => p.payee === address)) setEditingPayee(address);
                    else setAddingPayee(address);
                  }}
                />
              </Cell>
              <Cell className="lg:col-span-7 lg:col-start-6 lg:row-start-2">
                <RoutePayees
                  payees={payees}
                  status={payeesStatus}
                  nowUnix={nowUnix}
                  labelFor={labelFor}
                  editing={editingPayee}
                  onEdit={setEditingPayee}
                  onAdd={() => setAddingPayee("")}
                  onAction={onAction}
                  onRetry={onRetryReads}
                />
              </Cell>
              <Cell className="lg:col-span-7 lg:col-start-6 lg:row-start-3">
                <RouteReceipts
                  activity={activity}
                  status={activityStatus}
                  labelFor={labelFor}
                  onRetry={onRetryReads}
                />
              </Cell>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 border-t border-hairline pt-4 text-[12.5px] leading-relaxed text-ink-2 md:grid-cols-3">
            <p>The Route is its own contract that your wallet owns. It uses test USDC.</p>
            <p>
              The share does not leave by itself. Anyone can press Pay my loan now, and the money can
              only go to your loan.
            </p>
            <p>Removing a payee and adding them again starts their total from zero.</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-hairline pt-2 font-mono text-[10.5px] text-muted tabular-nums">
            <span>
              Recorded demo Route ({TIER2_CAPTURED_DATE}): CapExceeded #803 and a 750.00 USDC payment
              on Loan #{RECORDED.tempLoanId}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 uppercase tracking-[0.07em]">
              {[
                { label: "Demo contract", href: contractExplorerUrl(RECORDED.contractId) },
                { label: `Pay tx (L${RECORDED.payAllowedLedger})`, href: txExplorerUrl(RECORDED.payAllowedTx) },
                { label: `Sweep tx (L${RECORDED.sweepRepayLedger})`, href: txExplorerUrl(RECORDED.sweepRepayTx) },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-11 items-center gap-1 text-ink-2 underline underline-offset-4 hover:text-ink"
                >
                  {link.label}
                  <ArrowUpRightIcon size={11} />
                </a>
              ))}
            </div>
          </div>
        </div>
      </RegistrationFrame>
    </section>
  );
}
