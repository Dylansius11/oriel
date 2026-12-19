"use client";

import { useId } from "react";
import { cn } from "../../lib/cn";

export interface SliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  marks?: ReadonlyArray<{ value: number; label: string }>;
  disabled?: boolean;
  className?: string;
}

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  marks,
  disabled = false,
  className,
}: SliderProps) {
  const id = useId();
  const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
      </div>
      <div className="relative flex h-7 items-center">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-2">
          <div style={{ width: `${pct}%` }} className="h-full rounded-full bg-ink" />
        </div>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span
          aria-hidden="true"
          style={{ left: `calc(${pct}% - 10px)` }}
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 size-5 rounded-full border-2 border-ink bg-vellum shadow-sm"
        />
      </div>
      {marks && marks.length > 0 && (
        <div className="flex items-center justify-between font-ledger text-[11px] text-muted">
          {marks.map((mark) => (
            <button
              key={mark.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(mark.value)}
              className="hover:text-ink transition-colors cursor-pointer disabled:pointer-events-none"
            >
              {mark.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
