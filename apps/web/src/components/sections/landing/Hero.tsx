"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef } from "react";
import { HERO_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { Magnetic } from "../../motion/Magnetic";
import { Marquee } from "../../motion/Marquee";
import { SplitLines } from "../../motion/SplitLines";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { Button } from "../../ui/Button";
import { ArrowRightIcon } from "../../ui/Icons";
import { CoinArc } from "./CoinArc";
import { GlyphField } from "./GlyphField";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface HeroProps {
  manifest: ArtManifest;
}

/**
 * S1 Hero: Full-bleed paper, interactive glyph field (M-04), painted Renaissance arms (A01/A02),
 * 5 spinning Oriel gold coins arcing right-to-left (M-05), Newsreader display headline (M-03),
 * magnetic CTAs (M-15), proof strip marquee (M-06), and scrubbed scroll exit (M-07).
 */
export function Hero({ manifest }: HeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const leftArmRef = useRef<HTMLDivElement | null>(null);
  const rightArmRef = useRef<HTMLDivElement | null>(null);
  const coinsLayerRef = useRef<HTMLDivElement | null>(null);
  const glyphsLayerRef = useRef<HTMLDivElement | null>(null);
  const copyRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  // Subtle pointer parallax (M-05: hands 12px, coins 28px, glyphs 4px)
  useEffect(() => {
    if (reduced) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    const onMove = (event: MouseEvent) => {
      const nx = (event.clientX / window.innerWidth - 0.5) * 2;
      const ny = (event.clientY / window.innerHeight - 0.5) * 2;

      if (leftArmRef.current) {
        gsap.to(leftArmRef.current, {
          x: nx * -10,
          y: ny * 8,
          duration: 0.7,
          ease: "power2.out",
          overwrite: "auto",
        });
      }
      if (rightArmRef.current) {
        gsap.to(rightArmRef.current, {
          x: nx * 10,
          y: ny * -8,
          duration: 0.7,
          ease: "power2.out",
          overwrite: "auto",
        });
      }
      if (coinsLayerRef.current) {
        gsap.to(coinsLayerRef.current, {
          x: nx * 24,
          y: ny * 18,
          duration: 0.85,
          ease: "power2.out",
          overwrite: "auto",
        });
      }
      if (glyphsLayerRef.current) {
        gsap.to(glyphsLayerRef.current, {
          x: nx * 4,
          y: ny * 4,
          duration: 0.9,
          ease: "power2.out",
          overwrite: "auto",
        });
      }
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [reduced]);

  // M-07: Scroll exit scrubbed over 1 viewport
  useGSAP(
    () => {
      if (reduced || !sectionRef.current) return;
      const mm = gsap.matchMedia();

      mm.add("(min-width: 768px)", () => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
          },
        });

        if (leftArmRef.current) {
          tl.to(leftArmRef.current, { xPercent: -18, yPercent: 6, ease: "none" }, 0);
        }
        if (rightArmRef.current) {
          tl.to(rightArmRef.current, { xPercent: 18, yPercent: 6, ease: "none" }, 0);
        }
        if (coinsLayerRef.current) {
          tl.to(coinsLayerRef.current, { yPercent: 28, opacity: 0.2, ease: "power1.in" }, 0);
        }
        if (copyRef.current) {
          tl.to(copyRef.current, { yPercent: -14, opacity: 0.15, ease: "none" }, 0);
        }
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [reduced] },
  );

  return (
    <section
      ref={sectionRef}
      aria-label="Oriel introduction"
      className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-paper pt-[var(--nav-h)]"
    >
      {/* M-04: Ledger glyph canvas field */}
      <div ref={glyphsLayerRef} className="pointer-events-none absolute inset-0 z-0 will-change-transform">
        <GlyphField />
      </div>

      {/* M-05: Five spinning gold coins arcing from right phone to left phone */}
      <div
        ref={coinsLayerRef}
        className="pointer-events-none absolute inset-x-0 top-[var(--nav-h)] bottom-16 z-10 will-change-transform"
      >
        <CoinArc manifest={manifest} />
      </div>

      {/* Painted Renaissance arms (A01 oxblood left, A02 cobalt right), positioned cleanly above headline on desktop & diagonal corners on mobile */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[var(--nav-h)] bottom-14 z-10 overflow-hidden"
      >
        {/* Left arm: flush left edge, upper frame on desktop; diagonal top-left corner on mobile */}
        <div
          ref={leftArmRef}
          className="absolute -left-3 top-2 w-[38vw] max-w-[148px] sm:max-w-[210px] md:left-0 md:top-[9%] md:w-[21vw] md:max-w-[330px] lg:top-[8%] lg:w-[21.5vw] lg:max-w-[355px] will-change-transform"
        >
          <Art
            id="A01"
            manifest={manifest}
            alt=""
            priority
            sizes="(max-width: 768px) 38vw, 22vw"
            imageClassName="drop-shadow-[12px_20px_26px_rgba(40,28,10,0.14)]"
          />
        </div>

        {/* Right arm: flush right edge, upper frame on desktop; diagonal bottom-right corner on mobile */}
        <div
          ref={rightArmRef}
          className="absolute -right-3 bottom-2 w-[46vw] max-w-[178px] sm:max-w-[250px] md:right-0 md:top-[11%] md:bottom-auto md:w-[25.5vw] md:max-w-[400px] lg:top-[10%] lg:w-[26vw] lg:max-w-[435px] will-change-transform"
        >
          <Art
            id="A02"
            manifest={manifest}
            alt=""
            priority
            sizes="(max-width: 768px) 46vw, 26vw"
            imageClassName="drop-shadow-[12px_20px_26px_rgba(40,28,10,0.14)]"
          />
        </div>
      </div>

      {/* Foreground hero copy: poised below the coin arc & hands on desktop, spacious open canvas on mobile */}
      <div
        ref={copyRef}
        className="relative z-20 pad-x my-auto flex w-full flex-col items-start md:items-center pt-40 pb-36 sm:pt-44 sm:pb-32 md:pt-[270px] lg:pt-[310px] xl:pt-[340px] md:pb-10 will-change-transform"
      >
        <p className="font-roman text-[11px] sm:text-[12px] tracking-[0.22em] text-gilt-600">
          {HERO_CONTENT.eyebrow}
        </p>

        <SplitLines
          as="h1"
          immediate
          lines={HERO_CONTENT.headlineLines}
          className="mt-4 font-display text-[length:var(--t-hero)] font-light text-ink text-left md:text-center max-w-[12ch] md:max-w-none"
        />

        <p className="mt-5 max-w-[30ch] sm:max-w-[46ch] pr-12 sm:pr-0 text-[length:var(--t-body-l)] leading-[1.55] text-ink-2 text-left md:text-center">
          {HERO_CONTENT.lead}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <Magnetic strength={10}>
            <Button href={HERO_CONTENT.primaryCta.href} variant="primary" size="lg">
              {HERO_CONTENT.primaryCta.label} <ArrowRightIcon size={16} />
            </Button>
          </Magnetic>
          <Button href={HERO_CONTENT.secondaryCta.href} variant="ghost" size="lg">
            {HERO_CONTENT.secondaryCta.label}
          </Button>
        </div>
      </div>

      {/* Bottom proof strip marquee (M-06) */}
      <div className="relative z-20 w-full border-t border-hairline/80 bg-paper/85 backdrop-blur-[6px]">
        <Marquee items={HERO_CONTENT.proofStrip} />
      </div>
    </section>
  );
}
