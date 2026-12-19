"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";
import { NUMBERS_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { WordReveal } from "../../motion/WordReveal";
import { Art } from "../../ui/Art";
import { Odometer } from "../../ui/Odometer";

gsap.registerPlugin(useGSAP);

export interface NumbersProps {
  manifest: ArtManifest;
}

/**
 * S7 Numbers:
 * Left: coin stack on Ionic capital (A13) with slow gentle float.
 * Right: scroll-coloured statement (M-12) + 2x2 odometer stat grid (M-09) with real sources.
 */
export function Numbers({ manifest }: NumbersProps) {
  const floatRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (reduced || !floatRef.current) return;
      gsap.to(floatRef.current, {
        y: -12,
        duration: 3.4,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
    },
    { scope: floatRef, dependencies: [reduced] },
  );

  return (
    <section
      aria-label="Market scale and testnet benchmarks"
      className="w-full bg-paper section-y"
    >
      <div className="pad-x grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-12">
        {/* Left: Ionic capital + gold coins */}
        <div className="lg:col-span-5 flex justify-center">
          <div ref={floatRef} className="w-[72%] max-w-[420px] lg:w-full will-change-transform">
            <Art
              id="A13"
              manifest={manifest}
              sizes="(max-width: 1024px) 72vw, 38vw"
            />
          </div>
        </div>

        {/* Right: Statement + 2x2 big Newsreader odometer stats */}
        <div className="lg:col-span-7">
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            {NUMBERS_CONTENT.eyebrow}
          </p>

          <WordReveal
            as="h2"
            text={NUMBERS_CONTENT.statement}
            className="mt-4 font-display text-[length:var(--t-d2)] font-light text-ink"
          />

          <div className="mt-12 grid grid-cols-1 gap-x-8 gap-y-10 border-t border-hairline pt-10 sm:grid-cols-2">
            {NUMBERS_CONTENT.stats.map((stat) => (
              <div key={stat.label} className="border-b border-hairline/70 pb-6 sm:border-b-0 sm:pb-0">
                <div className="font-display text-[length:var(--t-stat)] font-light leading-[0.94] text-ink">
                  <Odometer value={stat.value} />
                </div>
                <p className="mt-3 max-w-[30ch] text-[15px] leading-snug text-ink-2">
                  {stat.label}
                </p>
                <p className="mt-1.5 font-ledger text-[length:var(--t-small)] text-muted">
                  {stat.source}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
