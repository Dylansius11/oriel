import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface TooltipProps {
  content: string;
  children: ReactNode;
  className?: string;
}

export function Tooltip({ content, children, className }: TooltipProps) {
  return (
    <span className={cn("group relative inline-flex items-center", className)}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 whitespace-nowrap rounded-[var(--r-xs)] bg-basalt px-2.5 py-1.5 text-[12px] text-bone opacity-0 shadow-[var(--shadow-basalt)] transition-opacity duration-[var(--d-fast)] group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {content}
      </span>
    </span>
  );
}
