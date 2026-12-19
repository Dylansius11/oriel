"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "./useReducedMotion";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface WordRevealProps {
  text: string;
  as?: "h2" | "p" | "div";
  className?: string;
}

/**
 * M-12: Scroll-scrubbed word-by-word ink reveal from 15% opacity + 2px blur to 100% crisp ink.
 */
export function WordReveal({ text, as: Tag = "h2", className }: WordRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const wordTokens = text
    .split(/\s+/)
    .filter(Boolean)
    .map((word, pos) => ({ id: `w-${pos}-${word}`, word, pos }));

  useGSAP(
    () => {
      if (!ref.current || reduced) return;
      const spans = ref.current.querySelectorAll<HTMLElement>("[data-word]");
      if (!spans.length) return;

      gsap.fromTo(
        spans,
        { opacity: 0.15, filter: "blur(2px)" },
        {
          opacity: 1,
          filter: "blur(0px)",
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
    },
    { scope: ref, dependencies: [reduced, text] },
  );

  return (
    <div ref={ref}>
      <Tag className={cn(className)}>
        {wordTokens.map((token) => (
          <span
            key={token.id}
            data-word
            className="inline-block"
            style={reduced ? undefined : { opacity: 0.15 }}
          >
            {token.word}
            {token.pos < wordTokens.length - 1 ? "\u00A0" : ""}
          </span>
        ))}
      </Tag>
    </div>
  );
}
