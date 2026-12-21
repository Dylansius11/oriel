import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface TooltipProps {
  content: ReactNode;
  side?: "top" | "bottom" | "right";
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

export function Tooltip({
  content,
  side = "top",
  disabled = false,
  children,
  className,
}: TooltipProps) {
  return (
    <span className={cn("group/tip relative inline-flex items-center", className)}>
      {children}
      {!disabled && (
        <span
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-50 border border-bone/18 bg-basalt px-2.5 py-1.5 text-[11.5px] leading-snug text-bone opacity-0 shadow-[var(--shadow-overlay)] transition-opacity duration-[var(--d-fast)] ease-[var(--ease-out)] group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
            side === "right"
              ? "left-full top-1/2 ml-2.5 -translate-y-1/2 whitespace-nowrap"
              : side === "bottom"
                ? "left-1/2 top-full mt-2 -translate-x-1/2 max-w-[260px] whitespace-normal"
                : "left-1/2 bottom-full mb-2 -translate-x-1/2 max-w-[260px] whitespace-normal",
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}
