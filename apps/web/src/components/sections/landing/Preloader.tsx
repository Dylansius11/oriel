"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useEffect, useRef, useState } from "react";
import { BRAND_NAME } from "../../../lib/brand";
import { ORIEL_MARK_DOTS } from "../../brand/OrielMark";
import { useReducedMotion } from "../../motion/useReducedMotion";

gsap.registerPlugin(useGSAP);

const SESSION_KEY = "oriel_preloader_seen_v1";

/**
 * S0 Preloader (M-01): First visit per session only.
 * 28 mark dots bloom from centre outward, wordmark letters rise, horizontal curtain splits.
 * Max 1.55s; skipped when already seen or reduced motion is enabled.
 */
export function Preloader() {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reduced) return;
    try {
      if (window.sessionStorage.getItem(SESSION_KEY) === "1") return;
      window.sessionStorage.setItem(SESSION_KEY, "1");
      setVisible(true);
    } catch {
      // Ignore storage failures in private browsing
    }
  }, [reduced]);

  useGSAP(
    () => {
      if (!visible || !rootRef.current) return;
      const dots = rootRef.current.querySelectorAll<SVGCircleElement>("[data-pre-dot]");
      const letters = rootRef.current.querySelectorAll<HTMLElement>("[data-pre-letter]");
      const topCurtain = rootRef.current.querySelector<HTMLElement>("[data-curtain-top]");
      const bottomCurtain = rootRef.current.querySelector<HTMLElement>("[data-curtain-bottom]");
      const centerLockup = rootRef.current.querySelector<HTMLElement>("[data-pre-lockup]");

      const tl = gsap.timeline({
        onComplete: () => setVisible(false),
      });

      tl.fromTo(
        dots,
        { scale: 0, opacity: 0, transformOrigin: "center center", transformBox: "fill-box" },
        {
          scale: 1,
          opacity: 1,
          duration: 0.36,
          stagger: 0.015,
          ease: "back.out(1.4)",
        },
        0,
      )
        .fromTo(
          letters,
          { yPercent: 105, opacity: 0 },
          {
            yPercent: 0,
            opacity: 1,
            duration: 0.34,
            stagger: 0.036,
            ease: "power3.out",
          },
          0.22,
        )
        .to(
          centerLockup,
          {
            opacity: 0,
            scale: 0.96,
            duration: 0.24,
            ease: "power2.in",
          },
          0.88,
        )
        .to(
          topCurtain,
          {
            yPercent: -102,
            duration: 0.62,
            ease: "power3.inOut",
          },
          0.92,
        )
        .to(
          bottomCurtain,
          {
            yPercent: 102,
            duration: 0.62,
            ease: "power3.inOut",
          },
          0.92,
        );
    },
    { scope: rootRef, dependencies: [visible] },
  );

  if (!visible || reduced) return null;

  const charItems = BRAND_NAME.toUpperCase()
    .split("")
    .map((char, pos) => ({ id: `pre-ch-${pos}-${char}`, char }));

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <div
        data-curtain-top
        className="absolute inset-x-0 top-0 h-1/2 border-b border-hairline/70 bg-paper will-change-transform"
      />
      <div
        data-curtain-bottom
        className="absolute inset-x-0 bottom-0 h-1/2 border-t border-hairline/70 bg-paper will-change-transform"
      />

      <div
        data-pre-lockup
        className="absolute inset-0 flex flex-col items-center justify-center gap-4"
      >
        <svg
          width={58}
          height={58}
          viewBox="0 0 100 100"
          fill="currentColor"
          aria-hidden="true"
          className="text-ink"
        >
          {ORIEL_MARK_DOTS.map((dot, idx) => (
            <circle
              key={`${dot.cx}-${dot.cy}`}
              data-pre-dot={idx}
              cx={dot.cx}
              cy={dot.cy}
              r={dot.r}
            />
          ))}
        </svg>
        <div className="flex items-center gap-[0.26em] overflow-hidden font-roman text-[14px] tracking-[0.26em] text-ink">
          {charItems.map((item) => (
            <span key={item.id} data-pre-letter className="inline-block will-change-transform">
              {item.char}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
