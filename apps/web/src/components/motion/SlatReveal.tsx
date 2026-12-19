"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "../../lib/cn";
import { scheduleGsapSetup } from "../../lib/gsap-loader";
import { useReducedMotion } from "./useReducedMotion";

export interface SlatRevealProps {
  children: ReactNode;
  slats?: number;
  className?: string;
}

/**
 * M-08: Art panel revealed by 9 horizontal venetian slats opening top to bottom
 * (scaleY 1 to 0 of paper shutters, revealing image underneath, plus subtle inner parallax).
 */
export function SlatReveal({ children, slats = 9, className }: SlatRevealProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!containerRef.current) return;

    return scheduleGsapSetup(containerRef.current, ({ gsap }) => {
      const ctx = gsap.context(() => {
        if (!containerRef.current) return;
        const shutters = containerRef.current.querySelectorAll<HTMLElement>("[data-slat]");

        if (reduced) {
          gsap.set(shutters, { scaleY: 0 });
          gsap.fromTo(
            containerRef.current,
            { opacity: 0 },
            {
              opacity: 1,
              duration: 0.25,
              scrollTrigger: { trigger: containerRef.current, start: "top 88%", once: true },
            },
          );
          return;
        }

        gsap.fromTo(
          shutters,
          { scaleY: 1, transformOrigin: "bottom center" },
          {
            scaleY: 0,
            duration: 0.9,
            stagger: 0.07,
            ease: "power3.inOut",
            scrollTrigger: {
              trigger: containerRef.current,
              start: "top 80%",
              once: true,
            },
          },
        );

        if (mediaRef.current) {
          const isMobile = window.matchMedia("(max-width: 767px)").matches;
          const depth = isMobile ? 4 : 8;
          gsap.fromTo(
            mediaRef.current,
            { yPercent: -depth, scale: 1.08 },
            {
              yPercent: depth,
              scale: 1.08,
              ease: "none",
              scrollTrigger: {
                trigger: containerRef.current,
                start: "top bottom",
                end: "bottom top",
                scrub: true,
              },
            },
          );
        }
      }, containerRef);

      return () => ctx.revert();
    });
  }, [reduced]);

  const slatIds = Array.from({ length: slats }, (_, pos) => `slat-row-${pos}`);

  return (
    <div ref={containerRef} className={cn("relative overflow-hidden", className)}>
      <div ref={mediaRef} className="h-full w-full will-change-transform">
        {children}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 flex flex-col"
      >
        {slatIds.map((slatId) => (
          <div
            key={slatId}
            data-slat
            className="flex-1 bg-paper will-change-transform"
          />
        ))}
      </div>
    </div>
  );
}
