"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { PERSPECTIVE_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { shortenAddress } from "../../../lib/format";
import { SlatReveal } from "../../motion/SlatReveal";
import { SplitLines } from "../../motion/SplitLines";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { LockIcon } from "../../ui/Icons";
import { Odometer } from "../../ui/Odometer";
import { SimulatedBadge } from "../../ui/SimulatedBadge";
import { StatusBadge } from "../../ui/StatusBadge";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export interface PerspectiveProps {
  manifest: ArtManifest;
}

/**
 * S2 "A new perspective on borrowing":
 * Editorial split header, then full-bleed valley landscape (A06) revealed by 9 venetian slats (M-08),
 * with the live code-built Oriel position dashboard rising out of the painting and odometer digits (M-09).
 */
export function Perspective({ manifest }: PerspectiveProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const dashRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (!dashRef.current || reduced) return;
      gsap.fromTo(
        dashRef.current,
        { y: 64, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 1.0,
          ease: "power3.out",
          scrollTrigger: {
            trigger: dashRef.current,
            start: "top 86%",
            once: true,
          },
        },
      );
    },
    { scope: sectionRef, dependencies: [reduced] },
  );

  const d = PERSPECTIVE_CONTENT.dashboard;

  return (
    <section
      id="perspective"
      ref={sectionRef}
      aria-labelledby="perspective-heading"
      className="relative w-full bg-paper pt-[var(--section-y)] pb-16 md:pb-24"
    >
      {/* Editorial header: fluid 12-column grid, edge to edge */}
      <div className="pad-x grid grid-cols-1 items-end gap-6 pb-10 md:grid-cols-12 md:pb-14">
        <div className="md:col-span-7">
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            {PERSPECTIVE_CONTENT.eyebrow}
          </p>
          <div id="perspective-heading" className="mt-3">
            <SplitLines
              as="h2"
              lines={PERSPECTIVE_CONTENT.titleLines}
              className="font-display text-[length:var(--t-d2)] font-light text-ink"
            />
          </div>
        </div>
        <div className="md:col-span-5 md:flex md:justify-end">
          <p className="max-w-[42ch] text-[length:var(--t-body-l)] leading-relaxed text-ink-2">
            {PERSPECTIVE_CONTENT.copy}
          </p>
        </div>
      </div>

      {/* Full-bleed landscape painting revealed by venetian slats (M-08) */}
      <div className="relative w-full">
        <SlatReveal slats={9} className="relative h-[540px] sm:h-[620px] md:h-[740px] w-full">
          <Art
            id="A06"
            manifest={manifest}
            fill
            sizes="100vw"
            imageClassName="object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-basalt/65 via-basalt/15 to-transparent"
          />
        </SlatReveal>

        {/* Code-built Oriel position dashboard rising out of the painting */}
        <div className="pad-x relative z-20 -mt-[420px] sm:-mt-[460px] md:-mt-[510px] pb-8 md:pb-12">
          <div
            ref={dashRef}
            data-surface="basalt"
            className="mx-auto w-full max-w-[1180px] rounded-[var(--r-lg)] border border-bone/14 bg-basalt/95 text-bone shadow-[var(--shadow-basalt)] backdrop-blur-md overflow-hidden will-change-transform"
          >
            {/* Dashboard chrome bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-bone/10 px-5 py-4 sm:px-8">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex size-8 items-center justify-center rounded-[var(--r-xs)] bg-gilt-400/15 text-gilt-200 border border-gilt-400/25">
                  <LockIcon size={15} />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-bone">{d.accountLabel}</p>
                  <p className="font-ledger text-[11px] text-bone/60">
                    {shortenAddress(d.accountAddress, 8, 6)} · Ledger #{d.ledger}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <SimulatedBadge surface="basalt" label="Simulated ORSH & USDC" />
                <StatusBadge status={d.status} />
              </div>
            </div>

            {/* Primary numbers grid */}
            <div className="grid grid-cols-1 divide-y divide-bone/10 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
              <div className="p-6 sm:p-7">
                <p className="font-roman text-[10px] tracking-[0.2em] text-bone/55">
                  Pledged in your account
                </p>
                <p className="mt-3 font-ledger text-[28px] sm:text-[32px] font-medium text-bone leading-none">
                  <Odometer value={d.pledged} />
                </p>
                <p className="mt-2 font-ledger text-[12px] text-gilt-200">
                  {d.assetCode} · {d.assetIssuer}
                </p>
              </div>

              <div className="p-6 sm:p-7">
                <p className="font-roman text-[10px] tracking-[0.2em] text-bone/55">
                  Borrowed USDC
                </p>
                <p className="mt-3 font-ledger text-[28px] sm:text-[32px] font-medium text-bone leading-none">
                  <Odometer value={d.borrowed} />
                </p>
                <p className="mt-2 font-ledger text-[12px] text-bone/55">
                  1 signature · ~5 s settlement
                </p>
              </div>

              <div className="p-6 sm:p-7 border-t border-bone/10 lg:border-t-0">
                <p className="font-roman text-[10px] tracking-[0.2em] text-bone/55">
                  Current debt
                </p>
                <p className="mt-3 font-ledger text-[28px] sm:text-[32px] font-medium text-bone leading-none">
                  <Odometer value={d.debt} />
                </p>
                <p className="mt-2 font-ledger text-[12px] text-bone/55">{d.feeNote}</p>
              </div>

              <div className="p-6 sm:p-7 border-t border-bone/10 lg:border-t-0">
                <p className="font-roman text-[10px] tracking-[0.2em] text-bone/55">
                  Loan to value / NAV
                </p>
                <div className="mt-3 flex items-baseline gap-3">
                  <span className="font-ledger text-[28px] sm:text-[32px] font-medium text-gilt-200 leading-none">
                    <Odometer value={d.ltv} />
                  </span>
                  <span className="font-ledger text-[13px] text-bone/65">NAV {d.nav}</span>
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-bone/10">
                  <div className="h-full w-[83.54%] rounded-full gilt-surface" />
                </div>
              </div>
            </div>

            {/* Bottom invariant line */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bone/10 bg-basalt-2/70 px-5 py-3.5 sm:px-8 font-ledger text-[12px] text-bone/70">
              <span>Policy: default-deny over pledged ORSH inside __check_auth</span>
              <span className="text-gilt-200">0 shares transferred to market</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
