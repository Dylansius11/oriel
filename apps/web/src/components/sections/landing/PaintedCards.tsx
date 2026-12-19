"use client";

import { useEffect, useRef, useState } from "react";
import { PAINTED_CARDS_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { scheduleGsapSetup } from "../../../lib/gsap-loader";
import { RegistrationFrame, SerialStamp, WaxSeal } from "../../engraving";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";

export interface PaintedCardsProps {
  manifest: ArtManifest;
}

/**
 * S4 Painted cards (revamp-v2 section 6):
 * Two edge-to-edge full-bleed landscape plates (A07 coast, A06 valley) with clip-path wipe,
 * inner parallax, and real v2 engraved product widgets (refusal card & live NAV staleness widget).
 */
export function PaintedCards({ manifest }: PaintedCardsProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const [navAgeSec, setNavAgeSec] = useState(12);

  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      setNavAgeSec((s) => (s >= 59 ? 12 : s + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [reduced]);

  useEffect(() => {
    if (reduced || !sectionRef.current) return;

    return scheduleGsapSetup(sectionRef.current, ({ gsap }) => {
      const ctx = gsap.context(() => {
        if (!sectionRef.current) return;
        const plates = sectionRef.current.querySelectorAll<HTMLElement>("[data-painted-plate]");

        plates.forEach((plate) => {
          const bg = plate.querySelector<HTMLElement>("[data-plate-img]");
          const widget = plate.querySelector<HTMLElement>("[data-plate-widget]");

          gsap.fromTo(
            plate,
            { clipPath: "inset(14% 0% 0% 0%)", opacity: 0.6 },
            {
              clipPath: "inset(0% 0% 0% 0%)",
              opacity: 1,
              duration: 1.0,
              ease: "power3.out",
              scrollTrigger: {
                trigger: plate,
                start: "top 86%",
                once: true,
              },
            },
          );

          if (bg) {
            gsap.fromTo(
              bg,
              { yPercent: -5 },
              {
                yPercent: 5,
                ease: "none",
                scrollTrigger: {
                  trigger: plate,
                  start: "top bottom",
                  end: "bottom top",
                  scrub: true,
                },
              },
            );
          }

          if (widget) {
            gsap.fromTo(
              widget,
              { y: 26, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.75,
                delay: 0.16,
                ease: "power3.out",
                scrollTrigger: {
                  trigger: plate,
                  start: "top 82%",
                  once: true,
                },
              },
            );
          }
        });
      }, sectionRef);

      return () => ctx.revert();
    });
  }, [reduced]);

  const [refusalCard, navCard] = PAINTED_CARDS_CONTENT.cards;

  return (
    <section
      ref={sectionRef}
      id="painted-cards"
      aria-label="Core safeguards"
      className="relative z-20 w-full bg-paper py-16 sm:py-24"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 border-y border-hairline divide-y lg:divide-y-0 lg:divide-x divide-hairline">
        {/* Card 1: Coast painting + Refusal & Freighter CAP-71 widget */}
        <article className="flex flex-col bg-paper">
          <div
            data-painted-plate
            className="relative h-[430px] sm:h-[500px] w-full overflow-hidden bg-paper-2"
          >
            <div data-plate-img className="absolute -inset-y-8 inset-x-0 will-change-transform">
              <Art
                id={refusalCard.artId}
                manifest={manifest}
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
              />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-basalt/55 via-basalt/15 to-transparent" />

            {/* Engraved Refusal & Authorization widget */}
            <div
              data-plate-widget
              className="absolute inset-0 flex items-center justify-center p-5 sm:p-8"
            >
              <RegistrationFrame
                surface="vellum"
                className="w-full max-w-[390px] shadow-[var(--shadow-overlay)]"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <SerialStamp serial="AUTH CHECK" ledger={6316891} />
                  <WaxSeal label="Refused" code="#100" tone="oxblood" size="sm" />
                </div>

                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                      Signer
                    </span>
                    <span className="font-mono text-[12px] font-medium text-ink">
                      Freighter . CAP-71
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                      Attempted call
                    </span>
                    <span className="font-mono text-[12px] text-ink tabular-nums">
                      transfer(100,000 ORSH)
                    </span>
                  </div>
                  <div className="border-t border-hairline pt-3">
                    <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood">
                      LienActive (#100)
                    </p>
                    <p className="mt-1 text-[13px] leading-snug text-ink-2">
                      Pledged shares cannot leave CDJBU...Z7REN while Loan #1 remains open.
                    </p>
                  </div>
                </div>
              </RegistrationFrame>
            </div>
          </div>

          <div className="pad-x py-7 sm:py-9 flex-1 flex flex-col justify-between gap-3">
            <div>
              <p className="font-mono-label text-muted">{refusalCard.label}</p>
              <h3 className="mt-2 font-display text-[clamp(28px,2.8vw,42px)] leading-[1.06] text-ink">
                {refusalCard.title}
              </h3>
            </div>
            <p className="max-w-[54ch] text-[15px] sm:text-[16px] leading-[1.55] text-ink-2">
              {refusalCard.caption}
            </p>
          </div>
        </article>

        {/* Card 2: Valley painting + Live NAV Staleness & Step Guard widget */}
        <article className="flex flex-col bg-paper">
          <div
            data-painted-plate
            className="relative h-[430px] sm:h-[500px] w-full overflow-hidden bg-paper-2"
          >
            <div data-plate-img className="absolute -inset-y-8 inset-x-0 will-change-transform">
              <Art
                id={navCard.artId}
                manifest={manifest}
                fill
                sizes="(min-width: 1024px) 50vw, 100vw"
              />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-basalt/55 via-basalt/15 to-transparent" />

            {/* Engraved NAV Feed widget */}
            <div
              data-plate-widget
              className="absolute inset-0 flex items-center justify-center p-5 sm:p-8"
            >
              <RegistrationFrame
                surface="vellum"
                className="w-full max-w-[390px] shadow-[var(--shadow-overlay)]"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                    ORSH / USD . ISSUER NAV
                  </span>
                  <WaxSeal label="Fresh" tone="ok" size="sm" />
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-3">
                  <span className="font-display-num text-[52px] leading-none text-ink">
                    $0.9550
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-sim">
                    Simulated NAV
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-hairline pt-3 font-mono text-[11px] tabular-nums">
                  <div>
                    <span className="block text-[10px] uppercase tracking-[0.08em] text-muted">
                      Feed age
                    </span>
                    <span className="mt-0.5 block text-ink font-medium">
                      {navAgeSec}s / 72h max
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase tracking-[0.08em] text-muted">
                      Step guard
                    </span>
                    <span className="mt-0.5 block text-ink font-medium">
                      5.00% (#401)
                    </span>
                  </div>
                </div>
              </RegistrationFrame>
            </div>
          </div>

          <div className="pad-x py-7 sm:py-9 flex-1 flex flex-col justify-between gap-3">
            <div>
              <p className="font-mono-label text-muted">{navCard.label}</p>
              <h3 className="mt-2 font-display text-[clamp(28px,2.8vw,42px)] leading-[1.06] text-ink">
                {navCard.title}
              </h3>
            </div>
            <p className="max-w-[54ch] text-[15px] sm:text-[16px] leading-[1.55] text-ink-2">
              {navCard.caption}
            </p>
          </div>
        </article>
      </div>
    </section>
  );
}
