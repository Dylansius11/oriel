"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { PAINTED_CARDS_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { StatusBadge } from "../../ui/StatusBadge";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface PaintedCardsProps {
  manifest: ArtManifest;
}

/**
 * S4 Two painted cards (M-11):
 * Side-by-side classical landscapes (A07 coast, A06 valley crop) revealed by clip-path wipe
 * with inner parallax and dark basalt floating UI overlays (Connect sheet miniature + NAV card).
 */
export function PaintedCards({ manifest }: PaintedCardsProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (!sectionRef.current) return;
      const frames = sectionRef.current.querySelectorAll<HTMLElement>("[data-wipe-frame]");
      const overlays = sectionRef.current.querySelectorAll<HTMLElement>("[data-wipe-overlay]");
      const imgs = sectionRef.current.querySelectorAll<HTMLElement>("[data-wipe-parallax]");

      if (reduced) {
        gsap.set(frames, { clipPath: "inset(0% 0% 0% 0%)" });
        gsap.set(overlays, { opacity: 1, y: 0 });
        return;
      }

      frames.forEach((frame, i) => {
        gsap.fromTo(
          frame,
          { clipPath: "inset(100% 0% 0% 0%)" },
          {
            clipPath: "inset(0% 0% 0% 0%)",
            duration: 1.1,
            delay: i * 0.12,
            ease: "power3.out",
            scrollTrigger: { trigger: frame, start: "top 84%", once: true },
          },
        );
      });

      overlays.forEach((overlay, i) => {
        gsap.fromTo(
          overlay,
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.72,
            delay: 0.3 + i * 0.12,
            ease: "power3.out",
            scrollTrigger: { trigger: overlay, start: "top 88%", once: true },
          },
        );
      });

      imgs.forEach((img) => {
        gsap.fromTo(
          img,
          { yPercent: -6, scale: 1.1 },
          {
            yPercent: 6,
            scale: 1.1,
            ease: "none",
            scrollTrigger: {
              trigger: img,
              start: "top bottom",
              end: "bottom top",
              scrub: true,
            },
          },
        );
      });
    },
    { scope: sectionRef, dependencies: [reduced] },
  );

  const [walletCard, navCard] = PAINTED_CARDS_CONTENT.cards;

  return (
    <section
      ref={sectionRef}
      aria-label="Wallet compatibility and NAV pricing"
      className="w-full bg-paper py-16 md:py-24"
    >
      <div className="pad-x mb-8">
        <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
          {PAINTED_CARDS_CONTENT.eyebrow}
        </p>
      </div>

      {/* Edge-to-edge full-bleed 2-column split with subtle hairline seam */}
      <div className="grid grid-cols-1 gap-4 px-4 sm:px-6 lg:grid-cols-2 lg:gap-5 lg:px-[var(--pad-x)]">
        {/* Card 1: Coast painting + Connect sheet miniature */}
        <article className="group flex flex-col">
          <div
            data-wipe-frame
            className="relative h-[460px] sm:h-[520px] lg:h-[580px] w-full overflow-hidden rounded-[var(--r-lg)] border border-hairline will-change-transform"
          >
            <div data-wipe-parallax className="absolute inset-0 will-change-transform">
              <Art
                id={walletCard.artId}
                manifest={manifest}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                imageClassName="object-cover"
              />
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-basalt/80 via-basalt/20 to-transparent"
            />

            {/* Miniature Connect sheet overlay */}
            <div
              data-wipe-overlay
              data-surface="basalt"
              className="absolute inset-x-5 top-8 sm:inset-x-auto sm:left-8 sm:top-10 sm:w-[320px] rounded-[var(--r-md)] border border-bone/15 bg-basalt/92 p-5 text-bone shadow-[var(--shadow-basalt)] backdrop-blur-md"
            >
              <div className="flex items-center justify-between border-b border-bone/10 pb-3">
                <span className="text-[13px] font-medium text-bone">Connect a Stellar wallet</span>
                <span className="font-ledger text-[10px] uppercase tracking-[0.12em] text-gilt-200">
                  Testnet
                </span>
              </div>

              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between rounded-[var(--r-sm)] border border-gilt-400/45 bg-basalt-2 px-3.5 py-2.5">
                  <div>
                    <p className="text-[13px] font-medium text-bone">Freighter</p>
                    <p className="text-[11px] text-bone/60">Signs Oriel actions</p>
                  </div>
                  <span className="rounded-[var(--r-xs)] bg-gilt-400/20 px-2 py-0.5 font-ledger text-[10px] text-gilt-200">
                    Recommended
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-[var(--r-sm)] border border-bone/10 bg-basalt-2/50 px-3.5 py-2 text-bone/65">
                  <span className="text-[12px]">xBull · Albedo · Lobstr</span>
                  <span className="font-ledger text-[10px]">View only</span>
                </div>
              </div>
            </div>

            {/* Bottom painting headline */}
            <div className="absolute inset-x-6 bottom-6 sm:inset-x-8 sm:bottom-8 text-bone">
              <h3 className="font-display text-[30px] sm:text-[36px] font-light leading-[1.04]">
                {walletCard.title}
              </h3>
            </div>
          </div>

          <p className="mt-4 max-w-[54ch] text-[15px] leading-relaxed text-ink-2">
            {walletCard.caption}
          </p>
        </article>

        {/* Card 2: Valley crop + NAV telemetry overlay */}
        <article className="group flex flex-col">
          <div
            data-wipe-frame
            className="relative h-[460px] sm:h-[520px] lg:h-[580px] w-full overflow-hidden rounded-[var(--r-lg)] border border-hairline will-change-transform"
          >
            <div data-wipe-parallax className="absolute inset-0 will-change-transform">
              <Art
                id={navCard.artId}
                manifest={manifest}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                imageClassName="object-cover object-right"
              />
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-basalt/80 via-basalt/20 to-transparent"
            />

            {/* Miniature NAV card overlay */}
            <div
              data-wipe-overlay
              data-surface="basalt"
              className="absolute inset-x-5 top-8 sm:inset-x-auto sm:right-8 sm:top-10 sm:w-[320px] rounded-[var(--r-md)] border border-bone/15 bg-basalt/92 p-5 text-bone shadow-[var(--shadow-basalt)] backdrop-blur-md"
            >
              <div className="flex items-center justify-between border-b border-bone/10 pb-3">
                <span className="font-ledger text-[12px] text-bone/75">ORSH / USDC · NAV</span>
                <StatusBadge status="fresh" />
              </div>

              <div className="mt-4 flex items-baseline justify-between">
                <span className="font-ledger text-[34px] font-medium tracking-[-0.02em] text-bone leading-none">
                  0.9550
                </span>
                <span className="font-ledger text-[12px] text-gilt-200">Age 12s</span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-bone/10 pt-3 font-ledger text-[11px]">
                <div>
                  <span className="block text-bone/50">Step limit</span>
                  <span className="text-bone">5.00% (#401)</span>
                </div>
                <div>
                  <span className="block text-bone/50">Freshness window</span>
                  <span className="text-bone">72h max age</span>
                </div>
              </div>
            </div>

            {/* Bottom painting headline */}
            <div className="absolute inset-x-6 bottom-6 sm:inset-x-8 sm:bottom-8 text-bone">
              <h3 className="font-display text-[30px] sm:text-[36px] font-light leading-[1.04]">
                {navCard.title}
              </h3>
            </div>
          </div>

          <p className="mt-4 max-w-[54ch] text-[15px] leading-relaxed text-ink-2">
            {navCard.caption}
          </p>
        </article>
      </div>
    </section>
  );
}
