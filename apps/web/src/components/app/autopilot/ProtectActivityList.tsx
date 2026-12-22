"use client";

import type { AutopilotActivity, AutopilotEvent } from "@oriel/sdk/autopilot";
import { cn } from "../../../lib/cn";
import {
  formatActivityTimestamp,
  formatStrategyName,
} from "../../../lib/data/autopilot/protect-logic";
import { txExplorerUrl } from "../../../lib/explorer";
import { formatUsdc, shortenHash } from "../../../lib/format";
import { RegistrationFrame } from "../../engraving";
import { ArrowUpRightIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";

export interface ProtectActivityListProps {
  activity: AutopilotActivity | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

function describeEvent(ev: AutopilotEvent): {
  badge: string;
  tone: string;
  title: string;
  amount: string;
} {
  switch (ev.kind) {
    case "rescue":
      return {
        badge: "RESCUE",
        tone: "text-ok",
        title: `Rescue repayment on Loan #${ev.loanId}`,
        amount: `${formatUsdc(ev.paid, 2)} repaid · ${formatUsdc(ev.bufferRemaining, 2)} buffer left`,
      };
    case "armed":
      return {
        badge: "ARMED",
        tone: "text-gilt-600",
        title: "Protect rule armed",
        amount: `${formatUsdc(ev.buffer, 2)} buffer reserved`,
      };
    case "disarmed":
      return {
        badge: "DISARMED",
        tone: "text-muted",
        title: "Protect rule disarmed",
        amount: "0.00 USDC buffer",
      };
    case "allocation":
      return {
        badge: "EARN",
        tone: "text-ink",
        title: `Earn allocation (${formatStrategyName(ev.strategy)})`,
        amount: `${formatUsdc(ev.allocated, 2)} in strategy · ${formatUsdc(ev.totalAllocated, 2)} total`,
      };
  }
}

/**
 * Real on-chain Autopilot activity feed (from @oriel/sdk/autopilot getAutopilotActivity):
 * - Failed reads show inline retry error (never empty state).
 * - Empty state explicitly states no rescue occurred and reports oldestLedgerSearched.
 */
export function ProtectActivityList({
  activity,
  isLoading,
  isError,
  onRetry,
}: ProtectActivityListProps) {
  return (
    <RegistrationFrame surface="vellum" padded={false} className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline px-5 py-3.5">
        <span className="font-mono-label text-muted">Automatic repayment activity</span>
        {activity && !isLoading && !isError && (
          <span className="font-mono text-[10.5px] text-muted tabular-nums">
            Searched back to ledger #{activity.oldestLedgerSearched.toLocaleString("en-US")}
          </span>
        )}
      </div>

      <div className="p-5">
        {isLoading ? (
          <div className="space-y-2.5" aria-busy="true">
            <ValueSkeleton className="h-11 w-full" />
            <ValueSkeleton className="h-11 w-full" />
          </div>
        ) : isError ? (
          <ReadErrorStrip
            message="Could not read Autopilot event history from Stellar Testnet RPC."
            onRetry={onRetry}
          />
        ) : !activity || activity.events.length === 0 ? (
          <div className="border border-hairline bg-paper px-4 py-3.5 space-y-1">
            <p className="text-[13.5px] font-medium text-ink">
              No rescue has happened on this account.
            </p>
            <p className="font-mono text-[11px] text-muted tabular-nums">
              Searched Stellar Testnet events back to ledger #
              {(activity?.oldestLedgerSearched ?? 0).toLocaleString("en-US")}. Public RPC retains
              recent ledger history only.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-hairline border border-hairline bg-paper">
            {activity.events.map((ev) => {
              const info = describeEvent(ev);
              return (
                <li
                  key={`${ev.txHash}-${ev.kind}-${ev.ledger}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "font-mono text-[10px] font-medium uppercase tracking-[0.08em]",
                          info.tone,
                        )}
                      >
                        {info.badge}
                      </span>
                      <span className="text-[13.5px] font-medium text-ink">{info.title}</span>
                    </div>
                    <span className="block font-mono text-[11.5px] text-ink-2 tabular-nums">
                      {info.amount}
                    </span>
                  </div>

                  <div className="flex flex-wrap sm:flex-col sm:items-end gap-x-3 gap-y-0.5 shrink-0 font-mono text-[11px] tabular-nums">
                    <span className="text-muted">{formatActivityTimestamp(ev.at)}</span>
                    <a
                      href={txExplorerUrl(ev.txHash)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-ink hover:text-gilt-600 transition-colors"
                    >
                      <span>
                        Ledger {ev.ledger} · {shortenHash(ev.txHash, 6, 4)}
                      </span>
                      <ArrowUpRightIcon size={11} />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </RegistrationFrame>
  );
}
