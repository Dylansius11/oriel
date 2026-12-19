"use client";

import { motion } from "motion/react";
import { cn } from "../../lib/cn";
import { txExplorerUrl } from "../../lib/explorer";
import { shortenHash } from "../../lib/format";
import { useReducedMotion } from "../motion/useReducedMotion";
import { ExternalLinkIcon } from "./Icons";
import { SimulatedBadge } from "./SimulatedBadge";
import { StatusBadge } from "./StatusBadge";

export interface ReceiptCardProps {
  title: string;
  outcome: "success" | "refused";
  refusalCode?: string;
  reason?: string;
  txHash?: string;
  ledger?: number | null;
  simulated?: boolean;
  summary?: string;
  className?: string;
}

/**
 * M-21: Receipt card with animated contract refusal stamp when refused.
 */
export function ReceiptCard({
  title,
  outcome,
  refusalCode,
  reason,
  txHash,
  ledger,
  simulated = false,
  summary,
  className,
}: ReceiptCardProps) {
  const reduced = useReducedMotion();
  const isRefused = outcome === "refused";

  return (
    <div
      className={cn(
        "paper-card relative overflow-hidden rounded-[var(--r-md)] p-5",
        isRefused && "border-danger/45",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={isRefused ? "refused" : "active"}
            label={isRefused ? "Refused as designed" : "Confirmed"}
          />
          {simulated && <SimulatedBadge />}
        </div>
        {ledger ? (
          <span className="font-ledger text-[11px] text-muted">Ledger #{ledger}</span>
        ) : (
          <span className="font-ledger text-[11px] text-muted">Preflight simulation</span>
        )}
      </div>

      <h3 className="mt-3 font-editorial text-[21px] font-light text-ink">{title}</h3>

      {isRefused && refusalCode && (
        <motion.div
          initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 1.18, rotate: -6 }}
          animate={{ opacity: 1, scale: 1, rotate: -2 }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          className="mt-3 inline-block rounded-[var(--r-xs)] border-2 border-danger/75 bg-danger-fill px-3 py-1 font-ledger text-[13px] font-medium uppercase tracking-[0.04em] text-danger"
        >
          {refusalCode}
        </motion.div>
      )}

      {reason && <p className="mt-2.5 text-[14px] leading-relaxed text-ink-2">{reason}</p>}
      {summary && <p className="mt-2 text-[13px] text-ink-2">{summary}</p>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 font-ledger text-[12px]">
        <span className="text-muted">
          {txHash ? shortenHash(txHash) : "No on-chain tx hash (refused in simulation)"}
        </span>
        {txHash && (
          <a
            href={txExplorerUrl(txHash)}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-cobalt hover:underline"
          >
            View on explorer <ExternalLinkIcon size={13} />
          </a>
        )}
      </div>
    </div>
  );
}
