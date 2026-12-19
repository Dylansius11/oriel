import { cn } from "../../lib/cn";

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-[var(--r-xs)] bg-paper-2 border border-hairline/60",
        className,
      )}
    />
  );
}
