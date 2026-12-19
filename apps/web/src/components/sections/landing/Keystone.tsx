"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { KEYSTONE_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { OrielMark } from "../../brand/OrielMark";
import { Magnetic } from "../../motion/Magnetic";
import { SplitLines } from "../../motion/SplitLines";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { Button } from "../../ui/Button";
import { ArrowRightIcon } from "../../ui/Icons";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface KeystoneProps {
  manifest: ArtManifest;
}

/**
 * S9 Keystone CTA (M-18):
 * Left: "Build on what you already own." + CTAs.
 * Right: Travertine Roman arch (A16) with painted hand lowering the gilded keystone (A15).
 * Scrubbed on scroll: keystone descends 30% into gap, arch settles 2px, gilt glint sweeps across.
 */
export function Keystone({ manifest }: KeystoneProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const handRef = useRef<HTMLDivElement | null>(null);
  const archRef = useRef<HTMLDivElement | null>(null);
  const glintRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (reduced || !sectionRef.current) return;

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 80%",
          end: "center 45%",
          scrub: 0.7,
        },
      });

      if (handRef.current) {
        tl.fromTo(handRef.current, { yPercent: -28 }, { yPercent: 0, ease: "power2.out" }, 0);
      }

      if (archRef.current) {
        tl.to(archRef.current, { y: 2, duration: 0.14, ease: "power2.out" }, 0.86);
      }

      if (glintRef.current) {
        tl.fromTo(
          glintRef.current,
          { xPercent: -120, opacity: 0 },
          { xPercent: 140, opacity: 0.75, duration: 0.35, ease: "power1.inOut" },
          0.72,
        );
      }
    },
    { scope: sectionRef, dependencies: [reduced] },
  );

  const hasArchArt = Boolean(manifest.A16);
  const hasHandArt = Boolean(manifest.A15);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="keystone-heading"
      className="relative w-full overflow-hidden border-t border-hairline bg-paper pt-20 md:pt-28"
    >
      <div className="pad-x grid grid-cols-1 items-end gap-12 lg:grid-cols-12 lg:gap-8">
        {/* Left copy */}
        <div className="lg:col-span-6 pb-12 lg:pb-28">
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            {KEYSTONE_CONTENT.eyebrow}
          </p>

          <div id="keystone-heading" className="mt-4">
            <SplitLines
              as="h2"
              lines={KEYSTONE_CONTENT.titleLines}
              className="font-display text-[length:var(--t-d1)] font-light text-ink"
            />
          </div>

          <p className="mt-6 max-w-[44ch] text-[length:var(--t-body-l)] leading-relaxed text-ink-2">
            {KEYSTONE_CONTENT.lead}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <Magnetic strength={10}>
              <Button href={KEYSTONE_CONTENT.primaryCta.href} variant="primary" size="lg">
                {KEYSTONE_CONTENT.primaryCta.label} <ArrowRightIcon size={16} />
              </Button>
            </Magnetic>
            <Button href={KEYSTONE_CONTENT.secondaryCta.href} variant="ghost" size="lg">
              {KEYSTONE_CONTENT.secondaryCta.label}
            </Button>
          </div>
        </div>

        {/* Right: Travertine arch + descending gilded keystone aligned precisely to the arch wedge gap */}
        <div className="relative lg:col-span-6 flex items-end justify-center pt-28 sm:pt-36 lg:pt-40">
          <div className="relative w-full max-w-[660px]">
            {/* Descending keystone & oxblood-draped hand (A15) locked directly onto arch wedge center */}
            <div
              ref={handRef}
              className="pointer-events-none absolute -top-[33%] left-[56.8%] z-20 w-[26.5%] -translate-x-1/2 will-change-transform"
            >
              {hasHandArt ? (
                <Art
                  id="A15"
                  manifest={manifest}
                  sizes="(max-width: 1024px) 28vw, 16vw"
                />
              ) : (
                <div className="flex flex-col items-center">
                  <div className="h-16 w-[1.5px] bg-gradient-to-b from-transparent via-gilt-600/40 to-gilt-600" />
                  <div
                    className="gilt-surface relative flex h-24 w-24 items-center justify-center shadow-[var(--shadow-float)] border border-gilt-800/30"
                    style={{ clipPath: "polygon(8% 0%, 92% 0%, 76% 100%, 24% 100%)" }}
                  >
                    <OrielMark size={34} tone="ink" />
                  </div>
                </div>
              )}
            </div>

            {/* Arch base (A16) */}
            <div ref={archRef} className="relative z-10 w-full will-change-transform">
              {hasArchArt ? (
                <Art
                  id="A16"
                  manifest={manifest}
                  sizes="(max-width: 1024px) 100vw, 48vw"
                />
              ) : (
                <Art id="A16" manifest={manifest} />
              )}

              {/* Gilt glint sweep */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <div
                  ref={glintRef}
                  className="h-full w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-gilt-50/75 to-transparent opacity-0 will-change-transform"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
