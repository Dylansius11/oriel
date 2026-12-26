"use client";

import type { ReactNode } from "react";
import { cn } from "../../../lib/cn";
import { formatUtcTimestamp } from "../../../lib/data/safeguards/logic";

const EXPIRY_PRESETS = [
  { label: "24 hours", seconds: 86_400 },
  { label: "7 days", seconds: 604_800 },
  { label: "30 days", seconds: 2_592_000 },
] as const;

export const DEFAULT_EXPIRY_SECONDS = 604_800;

export const INPUT_CLASS =
  "h-11 w-full min-w-0 border border-hairline bg-paper px-3 font-mono text-[13.5px] text-ink tabular-nums focus:border-ink aria-invalid:border-oxblood";

/** Selectable chip with a 44px target. */
export function chipClass(selected: boolean): string {
  return cn(
    "min-h-11 min-w-11 rounded-full border px-3 font-mono text-[11px] tabular-nums transition-colors cursor-pointer",
    selected
      ? "border-ink bg-ink text-bone"
      : "border-hairline bg-paper text-ink-2 hover:border-ink hover:text-ink",
  );
}

export const TEXT_BUTTON_CLASS =
  "min-h-11 shrink-0 whitespace-nowrap px-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-gilt-600 cursor-pointer";

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-mono-label text-muted">{children}</h3>
      {aside}
    </div>
  );
}

export function StepHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-mono-label text-muted">{title}</h3>
      {aside}
    </div>
  );
}

export function EndDatePicker({
  value,
  onChange,
  nowUnix,
  autoFocus = false,
}: {
  value: number;
  onChange: (seconds: number) => void;
  nowUnix: number;
  autoFocus?: boolean;
}) {
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="mb-1 block font-mono-label text-muted">End date</legend>
      <div className="flex flex-wrap gap-1.5">
        {EXPIRY_PRESETS.map((opt) => (
          <button
            key={opt.seconds}
            type="button"
            // biome-ignore lint/a11y/noAutofocus: opened by "Set new end date", focus belongs on the date
            autoFocus={autoFocus && value === opt.seconds}
            aria-pressed={value === opt.seconds}
            onClick={() => onChange(opt.seconds)}
            className={chipClass(value === opt.seconds)}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="font-mono text-[10.5px] text-muted tabular-nums">
        Ends {formatUtcTimestamp(nowUnix + value)}
      </p>
    </fieldset>
  );
}
