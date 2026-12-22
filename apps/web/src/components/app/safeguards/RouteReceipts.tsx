"use client";

import { formatRouteUsdc } from "../../../lib/data/route/logic";
import type { RouteEvent, RouteReadStatus } from "../../../lib/data/route/types";
import { txExplorerUrl } from "../../../lib/explorer";
import { ArrowUpRightIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";
import { PanelTitle } from "./RouteFields";

export function RouteReceipts({
  activity,
  status,
  labelFor,
  onRetry,
}: {
  activity: ReadonlyArray<RouteEvent>;
  status: RouteReadStatus;
  labelFor: (address: string) => string;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-3">
      <PanelTitle>Recent Route receipts</PanelTitle>
      {status === "loading" ? (
        <ValueSkeleton className="h-10 w-full" />
      ) : status === "error" ? (
        <ReadErrorStrip message="Could not read recent receipts." onRetry={onRetry} />
      ) : activity.length === 0 ? (
        <p className="text-[13px] text-muted">None in the recent testnet history.</p>
      ) : (
        <ul className="divide-y divide-hairline border-y border-hairline font-mono text-[11px] tabular-nums">
          {activity.slice(0, 5).map((ev) => (
            <li key={`${ev.txHash}-${ev.kind}`} className="flex flex-wrap items-center justify-between gap-x-3">
              <span className="py-2 text-ink">
                {ev.kind === "swept"
                  ? `Paid ${formatRouteUsdc(ev.swept)} to Loan #${ev.loanId}`
                  : ev.kind === "paid"
                    ? `Paid ${formatRouteUsdc(ev.amount)} to ${labelFor(ev.payee)}`
                    : ev.cap === 0n
                      ? `Removed payee ${labelFor(ev.payee)}`
                      : `Set limit ${formatRouteUsdc(ev.cap)} for ${labelFor(ev.payee)}`}
              </span>
              <a
                href={txExplorerUrl(ev.txHash)}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-11 items-center gap-1 text-muted hover:text-ink"
              >
                Ledger {ev.ledger}
                <ArrowUpRightIcon size={11} />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
