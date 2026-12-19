import { cn } from "../../lib/cn";
import { DashedRingIcon } from "./Icons";

export interface SimulatedBadgeProps {
  label?: string;
  size?: "sm" | "md";
  surface?: "paper" | "basalt";
  className?: string;
}

export function SimulatedBadge({
  label = "Simulated",
  size = "sm",
  surface = "paper",
  className,
}: SimulatedBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--r-xs)] border leading-none font-medium tracking-[0.01em]",
        size === "sm" ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-[12px]",
        surface === "paper"
          ? "bg-sim-fill text-sim border-sim/25"
          : "bg-sim/20 text-[#cbcbe8] border-[#cbcbe8]/25",
        className,
      )}
    >
      <DashedRingIcon size={size === "sm" ? 12 : 14} />
      <span>{label}</span>
    </span>
  );
}
