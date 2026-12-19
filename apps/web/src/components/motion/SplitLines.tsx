"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "./useReducedMotion";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface SplitLinesProps {
  lines: ReadonlyArray<string>;
  as?: "h1" | "h2" | "h3" | "p" | "div";
  immediate?: boolean;
  delay?: number;
  className?: string;
  lineClassName?: string;
}

/**
 * M-03: Masked line reveal rising from 110% inside overflow-hidden line wrappers.
 */
export function SplitLines({
  lines,
  as: Tag = "h2",
  immediate = false,
  delay = 0,
  className,
  lineClassName,
}: SplitLinesProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (!containerRef.current) return;
      const nodes = containerRef.current.querySelectorAll<HTMLElement>("[data-split-line]");
      if (!nodes.length) return;

      if (reduced) {
        gsap.fromTo(
          nodes,
          { opacity: 0 },
          {
            opacity: 1,
            duration: 0.2,
            scrollTrigger: immediate
              ? undefined
              : { trigger: containerRef.current, start: "top 90%", once: true },
          },
        );
        return;
      }

      gsap.fromTo(
        nodes,
        { yPercent: 110, opacity: 0.001 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.9,
          delay,
          stagger: 0.06,
          ease: "power3.out",
          scrollTrigger: immediate
            ? undefined
            : { trigger: containerRef.current, start: "top 86%", once: true },
        },
      );
    },
    { scope: containerRef, dependencies: [reduced, immediate, delay] },
  );

  return (
    <div ref={containerRef}>
      <Tag className={cn(className)}>
        {lines.map((line) => (
          <span key={line} className="block overflow-hidden pb-[0.06em]">
            <span data-split-line className={cn("block will-change-transform", lineClassName)}>
              {line}
            </span>
          </span>
        ))}
      </Tag>
    </div>
  );
}
