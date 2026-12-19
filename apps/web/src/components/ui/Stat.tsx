import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Odometer } from "./Odometer";

export interface StatProps {
  label: string;
  value: string;
  unit?: string;
  delta?: string;
  odometer?: boolean;
  extra?: ReactNode;
  className?: string;
}

export function Stat({
  label,
  value,
  unit,
  delta,
  odometer = false,
  extra,
  className,
}: StatProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <span className="font-roman text-[10px] tracking-[0.2em] text-muted">{label}</span>
      <div className="flex items-baseline gap-2 font-ledger text-[length:var(--t-num)] font-medium text-ink leading-none">
        {odometer ? <Odometer value={value} /> : <span>{value}</span>}
        {unit && <span className="text-[14px] font-normal text-muted">{unit}</span>}
      </div>
      {delta && <p className="font-ledger text-[12px] text-ink-2">{delta}</p>}
      {extra}
    </div>
  );
}
