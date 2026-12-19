"use client";

import { cn } from "../../lib/cn";
import { useReducedMotion } from "./useReducedMotion";

export interface MarqueeProps {
  items: ReadonlyArray<string>;
  className?: string;
}

/**
 * M-06: Infinite proof strip marquee, 40s per loop, pauses on hover, gradient edge masks.
 * Reduced motion: static wrapping row.
 */
export function Marquee({ items, className }: MarqueeProps) {
  const reduced = useReducedMotion();

  if (reduced) {
    return (
      <div className={cn("flex flex-wrap items-center justify-center gap-x-8 gap-y-2 py-4", className)}>
        {items.map((item) => (
          <span
            key={item}
            className="font-roman text-[11px] tracking-[0.2em] text-muted"
          >
            {item}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden py-4",
        "[mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]",
        className,
      )}
    >
      <div className="animate-oriel-marquee flex w-max items-center">
        {[0, 1].map((loop) => (
          <div
            key={`loop-${loop}`}
            aria-hidden={loop === 1 || undefined}
            className="flex shrink-0 items-center gap-10 pr-10 md:gap-14 md:pr-14"
          >
            {items.map((item) => (
              <span
                key={`${loop}-${item}`}
                className="inline-flex items-center gap-10 md:gap-14 whitespace-nowrap font-roman text-[11px] tracking-[0.2em] text-muted"
              >
                <span>{item}</span>
                <span aria-hidden="true" className="size-1 rounded-full bg-gilt-600/50" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
