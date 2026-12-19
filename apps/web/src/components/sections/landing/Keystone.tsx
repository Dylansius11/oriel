"use client";

import { useEffect, useRef } from "react";
import { KEYSTONE_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { scheduleGsapSetup } from "../../../lib/gsap-loader";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { Button } from "../../ui/Button";
import { ArrowRightIcon } from "../../ui/Icons";

export interface KeystoneProps {
  manifest: ArtManifest;
}

/**
 * S9 Keystone CTA (revamp-v2 section 6):
 * Tightened editorial composition with one primary CTA and the painted hand lowering
 * the gilded keystone cleanly into the travertine arch wedge on scroll.
 */
export function Keystone({ manifest }: KeystoneProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const handRef = useRef<HTMLDivElement | null>(null);
  const archRef = useRef<HTMLDivElement | null>(null);
  const glintRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !sectionRef.current || !handRef.current || !archRef.current) return;

    return scheduleGsapSetup(sectionRef.current, ({ gsap }) => {
      const ctx = gsap.context(() => {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: sectionRef.current,
            start: "top 78%",
            end: "center 45%",
            scrub: 0.45,
          },
        });

        tl.fromTo(
          handRef.current,
          { yPercent: -26, rotation: -3 },
          { yPercent: 0, rotation: 0, ease: "none" },
          0,
        )
          .to(archRef.current, { y: 2, duration: 0.14, ease: "power2.out" }, 0.86)
          .to(archRef.current, { y: 0, duration: 0.14, ease: "power2.out" }, 0.96);

        if (glintRef.current) {
          tl.fromTo(
            glintRef.current,
            { xPercent: -120, opacity: 0 },
            { xPercent: 140, opacity: 0.75, duration: 0.35, ease: "power1.inOut" },
            0.8,
          );
        }
      }, sectionRef);

      return () => ctx.revert();
    });
  }, [reduced]);

  return (
    <section
      ref={sectionRef}
      id="keystone"
      aria-label="Open an Oriel account"
      className="relative z-20 w-full overflow-hidden bg-paper pt-20 sm:pt-28 pb-0 border-t border-hairline"
    >
      <div className="pad-x grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-end">
        {/* Left: tightened monumental CTA */}
        <div className="lg:col-span-6 pb-10 lg:pb-24 space-y-6">
          <h2
            className="font-display text-ink max-w-[14ch]"
            style={{ fontSize: "var(--t-section)" }}
          >
            <span className="block">{KEYSTONE_CONTENT.titleLines[0]}</span>
            <span className="block">{KEYSTONE_CONTENT.titleLines[1]}</span>
          </h2>
          <p className="max-w-[38ch] text-[16px] sm:text-[18px] leading-[1.52] text-ink-2">
            {KEYSTONE_CONTENT.lead}
          </p>
          <div className="pt-2">
            <Button variant="primary" size="lg" href={KEYSTONE_CONTENT.ctaHref}>
              {KEYSTONE_CONTENT.ctaLabel}
              <ArrowRightIcon size={14} />
            </Button>
          </div>
        </div>

        {/* Right: Travertine arch + descending painted hand & keystone */}
        <div className="lg:col-span-6 relative pt-24 sm:pt-28 lg:pt-32">
          <div ref={archRef} className="relative mx-auto w-full max-w-[660px] will-change-transform">
            {/* Descending hand aligned directly to the arch keystone slot */}
            <div
              ref={handRef}
              className="pointer-events-none absolute left-[56.8%] -top-[33%] z-10 w-[26.5%] -translate-x-1/2 will-change-transform"
            >
              <Art
                id="A15"
                manifest={manifest}
                sizes="(min-width: 1024px) 180px, 32vw"
                className="w-full"
              />
            </div>

            {/* Travertine Roman arch */}
            <div className="relative overflow-hidden">
              <Art
                id="A16"
                manifest={manifest}
                sizes="(min-width: 1024px) 660px, 95vw"
                className="w-full"
              />
              {/* Specular gilt glint on seat */}
              <div
                ref={glintRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 mix-blend-screen"
                style={{
                  background:
                    "linear-gradient(105deg, transparent 35%, rgba(246, 235, 200, 0.55) 50%, transparent 65%)",
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
