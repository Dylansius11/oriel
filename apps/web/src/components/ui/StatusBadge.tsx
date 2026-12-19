import { cn } from "../../lib/cn";
import { OctagonAlertIcon, TriangleAlertIcon } from "./Icons";

export type LoanStatusKind =
  | "active"
  | "healthy"
  | "at-risk"
  | "foreclosable"
  | "refused"
  | "closed"
  | "paused"
  | "fresh"
  | "stale";

const CONFIG: Record<
  LoanStatusKind,
  { label: string; classes: string; icon: "dot" | "triangle" | "octagon" | "hollow" }
> = {
  active: {
    label: "Active",
    classes: "bg-ok-fill text-ok border-ok/25",
    icon: "dot",
  },
  healthy: {
    label: "Healthy",
    classes: "bg-ok-fill text-ok border-ok/25",
    icon: "dot",
  },
  fresh: {
    label: "Fresh",
    classes: "bg-ok-fill text-ok border-ok/25",
    icon: "dot",
  },
  "at-risk": {
    label: "At risk",
    classes: "bg-warn-fill text-warn border-warn/25",
    icon: "triangle",
  },
  paused: {
    label: "Paused",
    classes: "bg-warn-fill text-warn border-warn/25",
    icon: "triangle",
  },
  stale: {
    label: "Stale",
    classes: "bg-warn-fill text-warn border-warn/25",
    icon: "triangle",
  },
  foreclosable: {
    label: "Foreclosable",
    classes: "bg-danger-fill text-danger border-danger/25",
    icon: "octagon",
  },
  refused: {
    label: "Refused as designed",
    classes: "bg-danger-fill text-danger border-danger/25",
    icon: "octagon",
  },
  closed: {
    label: "Closed",
    classes: "bg-paper-2 text-ink-2 border-hairline",
    icon: "hollow",
  },
};

export interface StatusBadgeProps {
  status: LoanStatusKind;
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const cfg = CONFIG[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--r-xs)] border px-2.5 py-1 text-[12px] font-medium leading-none tracking-[0.01em]",
        cfg.classes,
        className,
      )}
    >
      {cfg.icon === "dot" && (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      )}
      {cfg.icon === "hollow" && (
        <span aria-hidden="true" className="size-1.5 rounded-full border border-current" />
      )}
      {cfg.icon === "triangle" && <TriangleAlertIcon size={13} />}
      {cfg.icon === "octagon" && <OctagonAlertIcon size={13} />}
      <span>{label ?? cfg.label}</span>
    </span>
  );
}
