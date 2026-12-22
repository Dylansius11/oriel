"use client";

import { cn } from "../../lib/cn";
import { Button } from "./Button";

export interface ValueSkeletonProps {
  /** Exact width/height utility classes so layout stays steady while live RPC reads settle. */
  className?: string;
  surface?: "light" | "dark";
}

export function ValueSkeleton({ className = "h-6 w-28", surface = "light" }: ValueSkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block align-middle rounded-[var(--r-xs)] animate-pulse",
        surface === "dark"
          ? "bg-bone/12 border border-bone/10"
          : "bg-paper-2 border border-hairline/70",
        className,
      )}
    />
  );
}

export interface ReadErrorStripProps {
  message: string;
  onRetry: () => void;
  surface?: "light" | "dark";
  className?: string;
}

export function ReadErrorStrip({
  message,
  onRetry,
  surface = "light",
  className,
}: ReadErrorStripProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border px-4 py-3",
        surface === "dark"
          ? "border-bone/20 bg-basalt-2 text-bone"
          : "border-ochre-text/40 bg-warn-fill/55 text-ink",
        className,
      )}
    >
      <p className="font-mono text-[11.5px] leading-snug">{message}</p>
      <Button
        variant={surface === "dark" ? "inverted-secondary" : "secondary"}
        size="sm"
        className="min-h-11"
        onClick={onRetry}
      >
        Retry
      </Button>
    </div>
  );
}
