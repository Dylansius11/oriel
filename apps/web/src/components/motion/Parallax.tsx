"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type ReactNode, useRef } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "./useReducedMotion";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface ParallaxProps {
  children: ReactNode;
  yPercent?: number;
  className?: string;
}

export function Parallax({ children, yPercent = 8, className }: ParallaxProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (reduced || !ref.current || !innerRef.current) return;
      const isMobile = window.matchMedia("(max-width: 767px)").matches;
      const depth = isMobile ? yPercent * 0.5 : yPercent;

      gsap.fromTo(
        innerRef.current,
        { yPercent: -depth },
        {
          yPercent: depth,
          ease: "none",
          scrollTrigger: {
            trigger: ref.current,
            start: "top bottom",
            end: "bottom top",
            scrub: true,
          },
        },
      );
    },
    { scope: ref, dependencies: [reduced, yPercent] },
  );

  return (
    <div ref={ref} className={cn("overflow-hidden", className)}>
      <div ref={innerRef} className="h-full w-full will-change-transform">
        {children}
      </div>
    </div>
  );
}
