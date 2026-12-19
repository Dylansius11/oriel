import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface ChipProps {
  children: ReactNode;
  tone?: "paper" | "basalt" | "gilt" | "live";
  className?: string;
}

export function Chip({ children, tone = "paper", className }: ChipProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--r-xs)] px-2.5 py-1 text-[12px] font-medium leading-none tracking-[0.02em]",
        tone === "paper" && "bg-paper-2 text-ink-2 border border-hairline",
        tone === "basalt" && "bg-basalt-2 text-bone/90 border border-bone/15",
        tone === "gilt" && "bg-gilt-50/70 text-gilt-800 border border-gilt-400/40",
        tone === "live" && "text-live bg-transparent border border-hairline/80",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function TestnetChip({ surface = "paper", className }: { surface?: "paper" | "basalt"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-[var(--r-pill)] px-3 py-1.5 text-[12px] font-medium leading-none",
        surface === "paper"
          ? "border border-hairline bg-vellum/80 text-ok"
          : "border border-bone/15 bg-basalt-2 text-gilt-200",
        className,
      )}
    >
      <span className="relative flex size-2">
        <span className="animate-live-dot absolute inline-flex h-full w-full rounded-full bg-live opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-live" />
      </span>
      <span className="font-ledger uppercase tracking-[0.08em] text-[11px]">Testnet</span>
    </span>
  );
}
