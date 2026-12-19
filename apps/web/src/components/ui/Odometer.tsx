"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "../motion/useReducedMotion";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export interface OdometerProps {
  value: string;
  triggerOnView?: boolean;
  className?: string;
}

/**
 * M-09: Tabular vertical digit roller (0-9). Always exposes final text to screen readers.
 */
export function Odometer({ value, triggerOnView = true, className }: OdometerProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const reduced = useReducedMotion();
  const [engaged, setEngaged] = useState(!triggerOnView);

  useEffect(() => {
    if (!triggerOnView || reduced) {
      setEngaged(true);
      return;
    }
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setEngaged(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [triggerOnView, reduced]);

  const charItems = Array.from(value).map((char, pos) => ({
    id: `odo-${pos}-${char >= "0" && char <= "9" ? "d" : char}`,
    char,
    pos,
  }));

  return (
    <span ref={ref} className={cn("inline-flex items-baseline tabular-nums", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {charItems.map((item) => {
          const isDigit = item.char >= "0" && item.char <= "9";
          if (!isDigit) {
            return (
              <span key={item.id} className="inline-block">
                {item.char === " " ? "\u00A0" : item.char}
              </span>
            );
          }

          const digitNum = Number(item.char);
          const translateY = reduced || !engaged ? (reduced ? digitNum : 0) : digitNum;

          return (
            <span
              key={item.id}
              className="relative inline-block h-[1.08em] overflow-hidden align-baseline"
            >
              <span
                style={{
                  transform: `translate3d(0, -${translateY * 10}%, 0)`,
                  transition: reduced
                    ? "none"
                    : `transform 1050ms var(--ease-out) ${Math.min(item.pos * 28, 220)}ms`,
                }}
                className="flex flex-col leading-[1.08] will-change-transform"
              >
                {DIGITS.map((d) => (
                  <span key={d} className="block h-[1.08em] text-center">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
