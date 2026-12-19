"use client";

import { motion } from "motion/react";
import { cn } from "../../lib/cn";
import { CheckIcon, OctagonAlertIcon } from "./Icons";

export type TxStepState =
  | "idle"
  | "building"
  | "awaiting-signature"
  | "submitted"
  | "confirmed"
  | "refused"
  | "failed";

const ORDERED_STEPS: ReadonlyArray<{ id: TxStepState; label: string }> = [
  { id: "building", label: "Building" },
  { id: "awaiting-signature", label: "Awaiting signature" },
  { id: "submitted", label: "Submitted" },
  { id: "confirmed", label: "Confirmed" },
];

export interface StepperProps {
  state: TxStepState;
  detail?: string;
  className?: string;
}

/**
 * M-20: Transaction stepper with progress line drawn by scaleX.
 */
export function Stepper({ state, detail, className }: StepperProps) {
  if (state === "idle") return null;

  const isTerminalError = state === "refused" || state === "failed";
  const activeIdx =
    state === "confirmed"
      ? 3
      : state === "submitted"
        ? 2
        : state === "awaiting-signature"
          ? 1
          : state === "building"
            ? 0
            : 2;

  const progress = isTerminalError ? 0.66 : (activeIdx + 1) / ORDERED_STEPS.length;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "rounded-[var(--r-md)] border border-hairline bg-paper p-4",
        isTerminalError && "border-danger/40 bg-danger-fill/35",
        className,
      )}
    >
      <div className="relative mb-3 h-1 w-full overflow-hidden rounded-full bg-hairline">
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: progress }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformOrigin: "left center" }}
          className={cn("h-full w-full", isTerminalError ? "bg-danger" : "bg-ink")}
        />
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ORDERED_STEPS.map((step, idx) => {
          const completed = !isTerminalError && (idx < activeIdx || state === "confirmed");
          const current = !isTerminalError && idx === activeIdx && state !== "confirmed";
          const failedAt = isTerminalError && idx === 3;

          return (
            <li key={step.id} className="flex items-center gap-2 text-[12px]">
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full border font-ledger text-[10px]",
                  completed && "border-ok bg-ok text-bone",
                  current && "border-ink bg-ink text-bone",
                  failedAt && "border-danger bg-danger text-bone",
                  !completed && !current && !failedAt && "border-hairline text-muted",
                )}
              >
                {completed ? (
                  <CheckIcon size={11} />
                ) : failedAt ? (
                  <OctagonAlertIcon size={11} />
                ) : (
                  idx + 1
                )}
              </span>
              <span
                className={cn(
                  "truncate",
                  completed || current ? "font-medium text-ink" : "text-muted",
                  failedAt && "font-medium text-danger",
                )}
              >
                {failedAt ? (state === "refused" ? "Refused" : "Failed") : step.label}
              </span>
            </li>
          );
        })}
      </ol>

      {detail && <p className="mt-2.5 text-[13px] text-ink-2">{detail}</p>}
    </div>
  );
}
