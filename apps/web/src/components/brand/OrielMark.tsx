"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "../motion/useReducedMotion";

gsap.registerPlugin(useGSAP);

/**
 * Exact 28 circles from apps/web/public/brand/oriel-mark.svg ordered centre outward.
 */
export const ORIEL_MARK_DOTS: ReadonlyArray<{ cx: number; cy: number; r: number }> = [
  { cx: 46.58, cy: 53.56, r: 2.76 },
  { cx: 46.64, cy: 45.69, r: 2.7 },
  { cx: 53.9, cy: 57.46, r: 2.43 },
  { cx: 52.82, cy: 41.61, r: 2.55 },
  { cx: 60.33, cy: 53.14, r: 1.56 },
  { cx: 60.03, cy: 45.57, r: 1.35 },
  { cx: 67.84, cy: 32.06, r: 7.39 },
  { cx: 51.02, cy: 23.77, r: 8.89 },
  { cx: 76.48, cy: 47.79, r: 4.74 },
  { cx: 31.44, cy: 30.62, r: 9.79 },
  { cx: 23.03, cy: 51.22, r: 10.84 },
  { cx: 33.54, cy: 71.52, r: 10.51 },
  { cx: 71.74, cy: 67.49, r: 8.32 },
  { cx: 54.5, cy: 78.36, r: 10.06 },
  { cx: 83.75, cy: 28.39, r: 4.2 },
  { cx: 73.54, cy: 16.98, r: 4.62 },
  { cx: 90.3, cy: 41.85, r: 3.81 },
  { cx: 91.32, cy: 56.38, r: 3.9 },
  { cx: 59.19, cy: 8.94, r: 5.13 },
  { cx: 8.2, cy: 62.27, r: 3.42 },
  { cx: 42.85, cy: 7.01, r: 5.01 },
  { cx: 87.42, cy: 72.48, r: 3.99 },
  { cx: 76.48, cy: 85.09, r: 3.93 },
  { cx: 14.69, cy: 76.32, r: 3.18 },
  { cx: 25.92, cy: 87.31, r: 3.42 },
  { cx: 40.51, cy: 93.8, r: 3.57 },
  { cx: 52.64, cy: 95.18, r: 2.82 },
  { cx: 64.77, cy: 93.14, r: 3.3 },
];

export type OrielMarkTone = "ink" | "bone" | "current";
export type OrielMarkAnimate = "none" | "bloom" | "hover-ripple" | "spin";

export interface OrielMarkProps {
  size?: number;
  animate?: OrielMarkAnimate;
  tone?: OrielMarkTone;
  bloomKey?: string | number;
  className?: string;
  decorative?: boolean;
}

const TONE_CLASS: Record<OrielMarkTone, string> = {
  ink: "text-ink",
  bone: "text-bone",
  current: "text-current",
};

export function OrielMark({
  size = 32,
  animate = "none",
  tone = "ink",
  bloomKey,
  className,
  decorative = true,
}: OrielMarkProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const reduced = useReducedMotion();

  const { contextSafe } = useGSAP(
    () => {
      if (reduced || !svgRef.current) return;
      const dots = svgRef.current.querySelectorAll<SVGCircleElement>("[data-mark-dot]");
      if (!dots.length) return;

      if (animate === "bloom") {
        gsap.fromTo(
          dots,
          { scale: 0, opacity: 0, transformOrigin: "center center", transformBox: "fill-box" },
          {
            scale: 1,
            opacity: 1,
            duration: 0.42,
            stagger: 0.018,
            ease: "back.out(1.4)",
          },
        );
      }
    },
    { scope: svgRef, dependencies: [animate, reduced, bloomKey], revertOnUpdate: true },
  );

  const handleMouseEnter = contextSafe(() => {
    if (reduced || animate !== "hover-ripple" || !svgRef.current) return;
    const dots = svgRef.current.querySelectorAll<SVGCircleElement>("[data-mark-dot]");
    gsap.killTweensOf(dots);
    gsap.fromTo(
      dots,
      { scale: 1, transformOrigin: "center center", transformBox: "fill-box" },
      {
        scale: 1.25,
        duration: 0.16,
        stagger: 0.012,
        yoyo: true,
        repeat: 1,
        ease: "power2.out",
      },
    );
  });

  const clampedSize = Math.max(20, size);

  return (
    <svg
      ref={svgRef}
      width={clampedSize}
      height={clampedSize}
      viewBox="0 0 100 100"
      fill="currentColor"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Oriel"}
      aria-hidden={decorative ? true : undefined}
      onMouseEnter={animate === "hover-ripple" ? handleMouseEnter : undefined}
      className={cn(
        "shrink-0 select-none",
        TONE_CLASS[tone],
        animate === "spin" && !reduced && "animate-slow-spin",
        className,
      )}
    >
      {ORIEL_MARK_DOTS.map((dot, idx) => (
        <circle
          key={`${dot.cx}-${dot.cy}`}
          data-mark-dot={idx}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
        />
      ))}
    </svg>
  );
}
