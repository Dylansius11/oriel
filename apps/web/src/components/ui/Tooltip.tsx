import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface TooltipProps {
  content: string;
  side?: "top" | "bottom";
  children: ReactNode;
  className?: string;
}

export function Tooltip({ content, side = "top", children, className }: TooltipProps) {
  return (
    <span className={cn("group relative inline-flex items-center", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 max-w-[280px] whitespace-normal border border-bone/15 bg-basalt px-3 py-2 text-[12px] leading-snug text-bone opacity-0 shadow-[var(--shadow-basalt)] transition-opacity duration-[var(--d-fast)] group-hover:opacity-100 group-focus-within:opacity-100",
          side === "bottom" ? "top-full mt-2.5" : "bottom-full mb-2.5",
        )}
      >
        {content}
      </span>
    </span>
  );
}
