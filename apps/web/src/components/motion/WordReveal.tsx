"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { cn } from "../../lib/cn";
import { scheduleGsapSetup } from "../../lib/gsap-loader";
import { useReducedMotion } from "./useReducedMotion";

export interface WordRevealProps {
  text: string;
  as?: "h2" | "p" | "div";
  className?: string;
  style?: CSSProperties;
}

/**
 * Scroll-scrubbed word-by-word ink reveal from 15% opacity to 100% crisp ink.
 */
export function WordReveal({ text, as: Tag = "h2", className, style }: WordRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const wordTokens = text
    .split(/\s+/)
    .filter(Boolean)
    .map((word, pos) => ({ id: `w-${pos}-${word}`, word, pos }));

  useEffect(() => {
    if (!ref.current || reduced) return;

    return scheduleGsapSetup(ref.current, ({ gsap }) => {
      const ctx = gsap.context(() => {
        if (!ref.current) return;
        const spans = ref.current.querySelectorAll<HTMLElement>("[data-word]");
        if (!spans.length) return;

        gsap.fromTo(
          spans,
          { opacity: 0.14 },
          {
            opacity: 1,
            stagger: 0.08,
            ease: "none",
            scrollTrigger: {
              trigger: ref.current,
              start: "top 82%",
              end: "bottom 52%",
              scrub: 0.4,
            },
          },
        );
      }, ref);

      return () => ctx.revert();
    });
  }, [reduced]);

  return (
    <div ref={ref}>
      <Tag className={cn(className)} style={style}>
        {wordTokens.map((token) => (
          <span
            key={token.id}
            data-word
            className="inline-block"
            style={reduced ? undefined : { opacity: 0.14 }}
          >
            {token.word}
            {token.pos < wordTokens.length - 1 ? "\u00A0" : ""}
          </span>
        ))}
      </Tag>
    </div>
  );
}
