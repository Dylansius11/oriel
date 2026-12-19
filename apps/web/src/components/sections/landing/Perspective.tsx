"use client";

import { useEffect, useRef } from "react";
import { PERSPECTIVE_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { txExplorerUrl } from "../../../lib/explorer";
import { scheduleGsapSetup } from "../../../lib/gsap-loader";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
  SerialStamp,
  WaxSeal,
} from "../../engraving";
import { SlatReveal } from "../../motion/SlatReveal";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { Odometer } from "../../ui/Odometer";

export interface PerspectiveProps {
  manifest: ArtManifest;
}

/**
 * S2 Perspective (revamp-v2 section 6):
 * Rises over the pinned Hero like a curtain. Venetian slat reveal of the valley
 * landscape (A06), topped by a faithful miniature of the v2 engraved Vault screen.
 */
export function Perspective({ manifest }: PerspectiveProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const vaultRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const { vaultPreview } = PERSPECTIVE_CONTENT;

  useEffect(() => {
    if (reduced || !sectionRef.current || !vaultRef.current) return;

    return scheduleGsapSetup(sectionRef.current, ({ gsap }) => {
      const ctx = gsap.context(() => {
        gsap.fromTo(
          vaultRef.current,
          { y: 56, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.9,
            ease: "power3.out",
            scrollTrigger: {
              trigger: vaultRef.current,
              start: "top 82%",
              once: true,
            },
          },
        );
      }, sectionRef);
      return () => ctx.revert();
    });
  }, [reduced]);

  return (
    <section
      ref={sectionRef}
      id="perspective"
      className="relative z-20 w-full bg-paper pt-20 sm:pt-28 pb-16 sm:pb-24 border-t border-hairline"
    >
      {/* Asymmetric editorial header */}
      <div className="pad-x grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-end pb-10 sm:pb-14">
        <div className="lg:col-span-7">
          <p className="font-mono-label text-muted mb-4">{PERSPECTIVE_CONTENT.label}</p>
          <h2
            className="font-display text-ink"
            style={{ fontSize: "var(--t-section)" }}
          >
            <span className="block">{PERSPECTIVE_CONTENT.titleLines[0]}</span>
            <span className="block">{PERSPECTIVE_CONTENT.titleLines[1]}</span>
          </h2>
        </div>
        <div className="lg:col-span-5 lg:pb-2">
          <p className="max-w-[44ch] text-[16px] sm:text-[18px] leading-[1.52] text-ink-2">
            {PERSPECTIVE_CONTENT.copy}
          </p>
        </div>
      </div>

      {/* Edge-to-edge full-bleed landscape slat reveal with v2 Vault instrument floating inside */}
      <div className="relative w-full overflow-hidden border-y border-hairline">
        <SlatReveal
          slats={9}
          className="h-[580px] sm:h-[640px] lg:h-[700px] w-full"
        >
          <Art id="A06" manifest={manifest} fill sizes="100vw" />
        </SlatReveal>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-basalt/15 via-basalt/20 to-basalt/45" />

        {/* Miniature of the new v2 Vault screen (sits cleanly above slat shutters) */}
        <div className="absolute inset-0 z-20 flex items-center justify-center pad-x py-6 sm:py-10">
          <div ref={vaultRef} className="w-full max-w-[1040px]">
            <RegistrationFrame
              surface="vellum"
              padded={false}
              className="overflow-hidden shadow-[var(--shadow-overlay)]"
            >
              <GuillocheRosette
                size={340}
                tone="ink"
                className="absolute -right-14 -top-14 opacity-[0.06]"
              />
              <MicroTextBorder className="border-t-0" />

              {/* Top serial bar */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 sm:px-7 py-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <SerialStamp
                    serial={vaultPreview.serial}
                    ledger={vaultPreview.ledger}
                    href={txExplorerUrl(vaultPreview.txHash)}
                  />
                  <span className="hidden sm:inline font-mono text-[11px] text-muted tabular-nums">
                    ACCOUNT {vaultPreview.accountShort}
                  </span>
                </div>
                <WaxSeal label="Active" tone="ok" size="sm" />
              </div>

              {/* Vault body: dominant position left + engraved astrolabe LTV right */}
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
                <div className="lg:col-span-8 p-5 sm:p-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-label text-muted">
                      PLEDGED . {vaultPreview.assetCode} ({vaultPreview.assetIssuer})
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-sim">
                      Simulated fund token
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline gap-3">
                    <Odometer
                      value={vaultPreview.pledged}
                      className="font-display-num text-[48px] sm:text-[68px] lg:text-[78px] text-ink"
                    />
                    <span className="font-mono text-[13px] uppercase tracking-[0.08em] text-muted">
                      shares in place
                    </span>
                  </div>

                  {/* Key credit ledger row */}
                  <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-5 border-t border-hairline pt-5">
                    <div>
                      <p className="font-mono-label text-muted">Borrowed</p>
                      <p className="mt-1.5 font-mono text-[18px] sm:text-[20px] font-medium text-ink tabular-nums">
                        <Odometer value={vaultPreview.borrowed} /> USDC
                      </p>
                    </div>
                    <div>
                      <p className="font-mono-label text-muted">Current debt</p>
                      <p className="mt-1.5 font-mono text-[18px] sm:text-[20px] font-medium text-ink tabular-nums">
                        <Odometer value={vaultPreview.debt} />
                      </p>
                      <p className="mt-0.5 text-[12px] text-muted">{vaultPreview.feeNote}</p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <p className="font-mono-label text-muted">Issuer NAV</p>
                      <p className="mt-1.5 font-mono text-[18px] sm:text-[20px] font-medium text-ink tabular-nums">
                        ${vaultPreview.nav}
                      </p>
                      <p className="mt-0.5 text-[12px] text-ok">Fresh . 5% step limit</p>
                    </div>
                  </div>
                </div>

                {/* Right astrolabe health readout */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center p-5 sm:p-7 bg-paper/55">
                  <svg
                    viewBox="0 0 220 132"
                    className="w-full max-w-[210px]"
                    aria-hidden="true"
                  >
                    {/* Base arc */}
                    <path
                      d="M 24 114 A 86 86 0 0 1 196 114"
                      fill="none"
                      stroke="var(--hairline)"
                      strokeWidth="6"
                      strokeLinecap="butt"
                    />
                    {/* Gilt active LTV arc (83.54% of 180deg) */}
                    <path
                      d="M 24 114 A 86 86 0 0 1 184 71"
                      fill="none"
                      stroke="var(--gilt-600)"
                      strokeWidth="6"
                      strokeLinecap="butt"
                    />
                    {/* Threshold ticks at 85%, 87%, 90% */}
                    <line x1="184" y1="66" x2="191" y2="62" stroke="var(--ink)" strokeWidth="1.2" />
                    <line x1="188" y1="74" x2="195" y2="71" stroke="var(--ochre-text)" strokeWidth="1.2" />
                    <line x1="191" y1="84" x2="198" y2="82" stroke="var(--oxblood)" strokeWidth="1.4" />
                    <text x="110" y="96" textAnchor="middle" className="fill-ink font-serif text-[34px]">
                      {vaultPreview.ltv}
                    </text>
                    <text x="110" y="114" textAnchor="middle" className="fill-muted font-mono text-[9px] uppercase tracking-[0.12em]">
                      CURRENT LTV
                    </text>
                  </svg>
                  <div className="mt-3 flex items-center justify-between w-full max-w-[210px] font-mono text-[10px] text-muted tabular-nums">
                    <span>MAX 85%</span>
                    <span>WARN 87%</span>
                    <span className="text-oxblood">LIQ 90%</span>
                  </div>
                </div>
              </div>
            </RegistrationFrame>
          </div>
        </div>
      </div>
    </section>
  );
}
