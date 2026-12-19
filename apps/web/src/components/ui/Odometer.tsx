"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "../motion/useReducedMotion";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

export interface OdometerProps {
  value: string;
  triggerOnView?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Tabular vertical digit roller (0-9). Always exposes final value as plain text
 * for screen readers and crawlers. Keys digits from the right edge so decimal places
 * stay aligned when integer length changes (e.g. 92.82% -> 0.00%).
 */
export function Odometer({ value, triggerOnView = true, className, style }: OdometerProps) {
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

  const chars = Array.from(value);
  const total = chars.length;

  return (
    <span
      ref={ref}
      style={style}
      className={cn("inline-flex items-baseline tabular-nums", className)}
    >
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        {chars.map((char, pos) => {
          const fromRight = total - 1 - pos;
          const isDigit = char >= "0" && char <= "9";
          if (!isDigit) {
            return (
              <span key={`sep-${fromRight}-${char}`} className="inline-block">
                {char === " " ? "\u00A0" : char}
              </span>
            );
          }

          const digitNum = Number(char);
          const translateY = reduced || !engaged ? (reduced ? digitNum : 0) : digitNum;

          return (
            <span
              key={`dig-${fromRight}`}
              className="relative inline-block h-[1.06em] overflow-hidden align-baseline"
            >
              <span
                style={{
                  transform: `translate3d(0, -${translateY * 10}%, 0)`,
                  transition: reduced
                    ? "none"
                    : `transform 820ms var(--ease-out) ${Math.min(pos * 24, 180)}ms`,
                }}
                className="flex flex-col leading-[1.06] will-change-transform"
              >
                {DIGITS.map((d) => (
                  <span key={d} className="block h-[1.06em] text-center">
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
