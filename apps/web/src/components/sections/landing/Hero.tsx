"use client";

import { useEffect, useRef } from "react";
import { HERO_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { scheduleGsapSetup } from "../../../lib/gsap-loader";
import { SerialStamp } from "../../engraving";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { Button } from "../../ui/Button";
import { ArrowRightIcon } from "../../ui/Icons";
import { CoinArc } from "./CoinArc";
import { GlyphField } from "./GlyphField";

export interface HeroProps {
  manifest: ArtManifest;
}

/**
 * S1 Hero (revamp-v2 section 6):
 * Pinned 220vh desktop stage with camera push-in, outward arm drift, headline line split,
 * perspective-clipped live Oriel screens on the painted phone glass, 6-coin metallic arc,
 * zero-canvas pointer-spotlight protocol text layer, and real Stellar testnet receipt ticker.
 */
export function Hero({ manifest }: HeroProps) {
  const outerRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const artStageRef = useRef<HTMLDivElement | null>(null);
  const leftArmRef = useRef<HTMLDivElement | null>(null);
  const rightArmRef = useRef<HTMLDivElement | null>(null);
  const line1Ref = useRef<HTMLSpanElement | null>(null);
  const line2Ref = useRef<HTMLSpanElement | null>(null);
  const copyMetaRef = useRef<HTMLDivElement | null>(null);
  const glyphWrapRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !outerRef.current || !stageRef.current) return;
    if (window.matchMedia("(max-width: 767px)").matches) return;

    return scheduleGsapSetup(
      outerRef.current,
      ({ gsap }) => {
        const ctx = gsap.context(() => {
          const mm = gsap.matchMedia();

          // Desktop 220vh pinned stage: camera pushes into art while S2 rises like a curtain
          mm.add("(min-width: 768px)", () => {
            const tl = gsap.timeline({
              scrollTrigger: {
                trigger: outerRef.current,
                start: "top top",
                end: "bottom bottom",
                pin: stageRef.current,
                pinSpacing: false,
                scrub: 0.55,
                invalidateOnRefresh: true,
              },
            });

            tl.to(artStageRef.current, { scale: 1.24, yPercent: 6, ease: "none" }, 0)
              .to(leftArmRef.current, { xPercent: -16, yPercent: -5, ease: "none" }, 0)
              .to(rightArmRef.current, { xPercent: 16, yPercent: 5, ease: "none" }, 0)
              .to(line1Ref.current, { x: -36, y: -22, opacity: 0.14, ease: "none" }, 0.1)
              .to(line2Ref.current, { x: 36, y: 22, opacity: 0.14, ease: "none" }, 0.1)
              .to(copyMetaRef.current, { y: 24, opacity: 0, ease: "none" }, 0.06)
              .to(glyphWrapRef.current, { opacity: 0, ease: "none" }, 0.05);
          });
        }, outerRef);

        return () => ctx.revert();
      },
      { eagerDelayMs: 250 },
    );
  }, [reduced]);

  return (
    <section
      ref={outerRef}
      id="hero"
      aria-label="Introduction"
      className="relative w-full bg-paper md:min-h-[220vh]"
    >
      {/* 100dvh pinned desktop exhibition stage; designed vertical composition on mobile */}
      <div
        ref={stageRef}
        className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-paper"
      >
        {/* Zero-canvas protocol string field with radial pointer spotlight */}
        <div ref={glyphWrapRef} className="pointer-events-none absolute inset-0 z-0">
          <GlyphField />
        </div>

        {/* Dedicated upper art theater: guarantees arms & coin arc never touch headline */}
        <div
          ref={artStageRef}
          className="relative z-10 mt-16 md:mt-14 h-[215px] sm:h-[260px] md:h-[43vh] md:min-h-[310px] md:max-h-[450px] w-full shrink-0 origin-center will-change-transform"
        >
          {/* Left arm (oxblood silk holding phone) */}
          <div
            ref={leftArmRef}
            className="pointer-events-none absolute -left-6 sm:-left-4 md:left-[-1.5%] top-6 md:top-[8%] w-[165px] sm:w-[215px] md:w-[clamp(240px,22vw,380px)] will-change-transform"
          >
            <div className="relative w-full">
              <Art
                id="A01"
                manifest={manifest}
                priority
                sizes="(min-width: 1440px) 380px, (min-width: 768px) 24vw, 175px"
                className="w-full"
              />
              {/* Perspective-clipped live Oriel position screen seated inside the left painted phone bezel */}
              <div
                aria-hidden="true"
                className="hidden md:flex absolute flex-col justify-between overflow-hidden rounded-[4px] bg-basalt/84 px-1.5 py-1.5 text-bone border border-gilt-200/30"
                style={{
                  left: "68.2%",
                  top: "8.8%",
                  width: "22.2%",
                  height: "27.5%",
                  transform: "perspective(420px) rotateZ(17.5deg) rotateY(-11deg) skewY(-2deg)",
                  transformOrigin: "center center",
                }}
              >
                <span className="font-mono text-[5.5px] uppercase tracking-[0.12em] text-gilt-200">
                  ORIEL . ORSH
                </span>
                <div>
                  <div className="font-serif text-[10px] leading-none text-bone tabular-nums">
                    1,200,000
                  </div>
                  <div className="mt-0.5 font-mono text-[5px] uppercase tracking-[0.08em] text-bone/65">
                    PLEDGED
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="h-[2px] w-full bg-bone/15">
                    <div className="h-full w-[83.5%] bg-gilt-200" />
                  </div>
                  <div className="flex justify-between font-mono text-[5px] text-bone/80 tabular-nums">
                    <span>LTV</span>
                    <span className="text-gilt-200">83.54%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right arm (cobalt silk holding phone) */}
          <div
            ref={rightArmRef}
            className="pointer-events-none absolute -right-8 sm:-right-4 md:right-[-2%] top-10 md:top-[14%] w-[195px] sm:w-[255px] md:w-[clamp(275px,27vw,460px)] will-change-transform"
          >
            <div className="relative w-full">
              <Art
                id="A02"
                manifest={manifest}
                priority
                sizes="(min-width: 1440px) 460px, (min-width: 768px) 28vw, 205px"
                className="w-full"
              />
            </div>
          </div>

          {/* 3D gilded coin arc traveling between phones */}
          <CoinArc manifest={manifest} className="z-10" />
        </div>

        {/* Lower monumental left-aligned typography band */}
        <div className="relative z-20 pad-x flex flex-1 flex-col justify-end pt-3 md:pt-4 pb-6 md:pb-8">
          <div className="w-full">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
              <p className="inline-flex items-center gap-2.5 font-mono-label text-ink-2">
                <span aria-hidden="true" className="text-gilt-600">
                  {"//"}
                </span>
                <span>{HERO_CONTENT.eyebrow}</span>
              </p>
              <div className="hidden md:flex">
                <SerialStamp serial="PROTOCOL 30" ledger={6316900} />
              </div>
            </div>

            <h1
              className="font-display text-ink max-w-[14ch]"
              style={{ fontSize: "clamp(52px, 8.2vw, 168px)" }}
            >
              <span ref={line1Ref} className="block will-change-transform">
                {HERO_CONTENT.headlineLines[0]}
              </span>
              <span ref={line2Ref} className="block will-change-transform">
                {HERO_CONTENT.headlineLines[1]}
              </span>
            </h1>

            <div
              ref={copyMetaRef}
              className="mt-5 md:mt-6 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5 border-t border-hairline pt-4 md:pt-5 will-change-transform"
            >
              <p className="max-w-[46ch] text-[16px] sm:text-[18px] leading-[1.48] text-ink-2">
                {HERO_CONTENT.lead}
              </p>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Button variant="primary" size="lg" href={HERO_CONTENT.primaryCta.href}>
                  {HERO_CONTENT.primaryCta.label}
                  <ArrowRightIcon size={14} />
                </Button>
                <Button variant="secondary" size="lg" href={HERO_CONTENT.secondaryCta.href}>
                  {HERO_CONTENT.secondaryCta.label}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom real-event testnet receipt ticker */}
        <div className="relative z-20 w-full border-y border-hairline bg-paper/92">
          <div className="overflow-hidden py-3">
            <div className="flex w-max items-center gap-10 animate-oriel-ticker">
              {[...HERO_CONTENT.receiptTicker, ...HERO_CONTENT.receiptTicker].map((item, idx) => (
                <a
                  key={`${item.label}-${idx.toString()}`}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-3 whitespace-nowrap font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-ink-2 transition-colors duration-150 hover:text-ink tabular-nums"
                >
                  <span aria-hidden="true" className="inline-block size-1.5 rotate-45 bg-gilt-600" />
                  <span>{item.label}</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
