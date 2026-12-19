"use client";

import { useId } from "react";
import { cn } from "../../lib/cn";
import { shortenAddress } from "../../lib/format";
import { SimulatedBadge } from "./SimulatedBadge";

export interface AmountInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  assetCode: string;
  assetIssuer: string;
  simulated?: boolean;
  maxLabel?: string;
  onMax?: () => void;
  helperText?: string;
  error?: string | null;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function AmountInput({
  label,
  value,
  onChange,
  assetCode,
  assetIssuer,
  simulated = true,
  maxLabel,
  onMax,
  helperText,
  error,
  disabled = false,
  placeholder = "0.00",
  className,
}: AmountInputProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="font-roman text-[11px] tracking-[0.18em] text-muted">
          {label}
        </label>
        {maxLabel && (
          <div className="flex items-center gap-2 font-ledger text-[12px] text-ink-2">
            <span>Max {maxLabel}</span>
            {onMax && (
              <button
                type="button"
                onClick={onMax}
                disabled={disabled}
                className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-0.5 text-[11px] font-medium text-ink hover:border-ink disabled:opacity-40 cursor-pointer"
              >
                Use max
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-[var(--r-sm)] border bg-paper px-4 py-3 transition-colors",
          error
            ? "border-danger bg-danger-fill/25"
            : "border-hairline focus-within:border-gilt-600",
        )}
      >
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          className="w-full min-w-0 bg-transparent font-ledger text-[24px] sm:text-[28px] font-medium text-ink placeholder:text-muted/45 focus:outline-none"
        />

        <div className="flex shrink-0 flex-col items-end text-right">
          <div className="flex items-center gap-1.5">
            <span className="font-ledger text-[14px] font-medium text-ink">{assetCode}</span>
            {simulated && <SimulatedBadge />}
          </div>
          <span className="mt-0.5 font-ledger text-[11px] text-muted">
            {shortenAddress(assetIssuer, 5, 4)}
          </span>
        </div>
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[13px] text-muted">{helperText}</p>
      ) : null}
    </div>
  );
}
