"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { LIEN_STORY_CONTENT } from "../../../content/landing";
import { cn } from "../../../lib/cn";
import { txExplorerUrl } from "../../../lib/explorer";
import { shortenHash } from "../../../lib/format";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Dial } from "../../ui/Dial";
import { ArrowLeftIcon, ArrowRightIcon, ExternalLinkIcon } from "../../ui/Icons";
import { Odometer } from "../../ui/Odometer";
import { SimulatedBadge } from "../../ui/SimulatedBadge";
import { StatusBadge } from "../../ui/StatusBadge";

gsap.registerPlugin(useGSAP, ScrollTrigger);

/**
 * S3 "The lien, live." (M-10):
 * Desktop: Pinned 360vh scroll story scrubbing cleanly across the 4 real testnet beats.
 * Left stage holds the live LTV Dial (85/87/90 ticks), morphing StatusBadge, StepTooLarge (#401)
 * stamp animation, and the atomic foreclosure share-split bar.
 * Mobile & Reduced Motion: Non-pinned Dial above 4 swipeable/navigable cards with progress rail.
 */
export function LienStory() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);

  const steps = LIEN_STORY_CONTENT.steps;
  const activeStep = steps[activeIndex] ?? steps[0];

  useGSAP(
    () => {
      if (reduced || !pinRef.current) return;
      const mm = gsap.matchMedia();

      mm.add("(min-width: 1024px)", () => {
        ScrollTrigger.create({
          trigger: pinRef.current,
          start: "top top",
          end: "+=280%",
          pin: true,
          scrub: 0.6,
          onUpdate: (self) => {
            const idx = Math.min(
              steps.length - 1,
              Math.floor(self.progress * steps.length + 0.0001),
            );
            setActiveIndex((prev) => (prev === idx ? prev : idx));
          },
        });
      });

      return () => mm.revert();
    },
    { scope: sectionRef, dependencies: [reduced, steps.length] },
  );

  if (!activeStep) return null;

  const stepPrev = () => setActiveIndex((prev) => Math.max(0, prev - 1));
  const stepNext = () => setActiveIndex((prev) => Math.min(steps.length - 1, prev + 1));

  return (
    <section
      id="lien-story"
      ref={sectionRef}
      aria-labelledby="lien-story-heading"
      className="relative w-full border-y border-hairline bg-paper-2/55"
    >
      <div
        ref={pinRef}
        className="pad-x flex min-h-[100dvh] w-full flex-col justify-center py-20 lg:py-16"
      >
        {/* Header bar */}
        <div className="flex flex-wrap items-end justify-between gap-4 pb-8 lg:pb-10">
          <div>
            <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
              {LIEN_STORY_CONTENT.eyebrow}
            </p>
            <h2
              id="lien-story-heading"
              className="mt-2 font-display text-[length:var(--t-d2)] font-light text-ink"
            >
              {LIEN_STORY_CONTENT.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <SimulatedBadge label={LIEN_STORY_CONTENT.badgeLabel} size="md" />
            <span className="font-ledger text-[12px] text-muted hidden sm:inline">
              {LIEN_STORY_CONTENT.subtitle}
            </span>
          </div>
        </div>

        {/* Main 12-col split: Left live gauge & position card, Right 4-step ledger */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-10">
          {/* Left: Live telemetry panel */}
          <div className="lg:col-span-6">
            <div className="paper-card relative overflow-hidden rounded-[var(--r-lg)] p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
                <div>
                  <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
                    {activeStep.beatLabel}
                  </span>
                  <p className="mt-0.5 font-ledger text-[12px] text-ink-2">
                    ORSH · GAE6AR...IVFO
                  </p>
                </div>

                <motion.div layout transition={{ type: "spring", stiffness: 260, damping: 28 }}>
                  <StatusBadge status={activeStep.status} label={activeStep.statusLabel} />
                </motion.div>
              </div>

              {/* Dial + Key metrics */}
              <div className="mt-6 grid grid-cols-1 items-center gap-6 sm:grid-cols-12">
                <div className="flex justify-center sm:col-span-6">
                  <Dial ltvPercent={activeStep.ltv} size={232} surface="paper" />
                </div>

                <div className="space-y-4 sm:col-span-6">
                  <div className="rounded-[var(--r-sm)] border border-hairline bg-paper/70 px-4 py-3">
                    <span className="font-roman text-[10px] tracking-[0.18em] text-muted">
                      Issuer NAV
                    </span>
                    <div className="mt-1 font-ledger text-[24px] font-medium text-ink">
                      <Odometer value={activeStep.nav} triggerOnView={false} />
                    </div>
                  </div>

                  <div className="rounded-[var(--r-sm)] border border-hairline bg-paper/70 px-4 py-3">
                    <span className="font-roman text-[10px] tracking-[0.18em] text-muted">
                      Loan debt
                    </span>
                    <div className="mt-1 font-ledger text-[20px] font-medium text-ink">
                      <Odometer value={activeStep.debt} triggerOnView={false} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 3 stamp overlay: StepTooLarge (#401) */}
              <AnimatePresence mode="wait">
                {activeStep.stamp && (
                  <motion.div
                    key="step-stamp"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.24, rotate: -7 }}
                    animate={{ opacity: 1, scale: 1, rotate: -2.5 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 320, damping: 24 }}
                    className="mt-6 rounded-[var(--r-sm)] border-2 border-danger/70 bg-danger-fill/90 px-4 py-3 text-danger shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-ledger text-[14px] font-medium tracking-[0.04em] uppercase">
                        Refused · {activeStep.stamp.code}
                      </span>
                      <span className="font-roman text-[10px] tracking-[0.18em]">
                        Step guard 5.00%
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-ink-2">{activeStep.stamp.detail}</p>
                  </motion.div>
                )}

                {/* Step 4 foreclosure share split bar */}
                {activeStep.foreclosureSplit && (
                  <motion.div
                    key="foreclosure-split"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-6 rounded-[var(--r-sm)] border border-hairline bg-paper/80 p-4"
                  >
                    <div className="flex items-center justify-between text-[12px] font-ledger">
                      <span className="text-ink">Sold to liquidator (96.65%)</span>
                      <span className="text-ok font-medium">Returned to Alice (3.35%)</span>
                    </div>
                    <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-paper-2">
                      <motion.div
                        initial={{ width: "0%" }}
                        animate={{ width: `${activeStep.foreclosureSplit.soldPercent}%` }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full bg-ink"
                      />
                      <motion.div
                        initial={{ width: "0%" }}
                        animate={{ width: `${activeStep.foreclosureSplit.returnedPercent}%` }}
                        transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full bg-ok"
                      />
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 font-ledger text-[11px] text-ink-2">
                      <div>
                        <span className="block text-muted">Repaid</span>
                        <span className="text-ink font-medium">
                          {activeStep.foreclosureSplit.repaidUsdc}
                        </span>
                      </div>
                      <div>
                        <span className="block text-muted">Returned</span>
                        <span className="text-ok font-medium">
                          {activeStep.foreclosureSplit.returnedShares}
                        </span>
                      </div>
                      <div>
                        <span className="block text-muted">Bad debt</span>
                        <span className="text-ink font-medium">
                          {activeStep.foreclosureSplit.badDebt}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Active receipt footer */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4 font-ledger text-[12px]">
                <span className="text-muted">
                  Ledger {activeStep.ledger ? `#${activeStep.ledger}` : "Simulation"} ·{" "}
                  {shortenHash(activeStep.txHash)}
                </span>
                {activeStep.txHash && (
                  <a
                    href={txExplorerUrl(activeStep.txHash)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-cobalt hover:underline"
                  >
                    View on explorer <ExternalLinkIcon size={13} />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Right: Desktop 4-step interactive ledger */}
          <div className="hidden lg:block lg:col-span-6">
            <ol className="divide-y divide-hairline border-y border-hairline">
              {steps.map((step, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={cn(
                        "group flex w-full items-start gap-5 py-5 text-left transition-colors cursor-pointer",
                        isActive ? "opacity-100" : "opacity-48 hover:opacity-80",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-1 font-roman text-[12px] tracking-[0.2em] transition-colors",
                          isActive ? "text-gilt-600" : "text-muted",
                        )}
                      >
                        {step.index}
                      </span>
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-editorial text-[length:var(--t-h3)] font-light text-ink">
                            {step.title}
                          </h3>
                          <span className="font-ledger text-[12px] text-ink-2">
                            LTV {step.ltvText}
                          </span>
                        </div>
                        <p className="mt-1.5 max-w-[54ch] text-[15px] leading-relaxed text-ink-2">
                          {step.description}
                        </p>
                        <div className="mt-2.5 flex items-center gap-3 font-ledger text-[11px] text-muted">
                          <span>{step.beatLabel}</span>
                          <span>·</span>
                          <span>{shortenHash(step.txHash)}</span>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Mobile & Tablet (<1024px): Swipeable card rail with controls */}
          <div className="lg:hidden">
            <div className="flex items-center justify-between gap-3 pb-3">
              <div className="flex items-center gap-1.5">
                {steps.map((step, idx) => (
                  <button
                    key={step.id}
                    type="button"
                    aria-label={`Show step ${idx + 1}: ${step.title}`}
                    onClick={() => setActiveIndex(idx)}
                    className={cn(
                      "h-1.5 rounded-full transition-all cursor-pointer",
                      idx === activeIndex ? "w-8 bg-ink" : "w-3 bg-hairline",
                    )}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={stepPrev}
                  disabled={activeIndex === 0}
                  aria-label="Previous step"
                  className="flex size-11 items-center justify-center rounded-full border border-hairline bg-vellum text-ink disabled:opacity-35 cursor-pointer"
                >
                  <ArrowLeftIcon size={16} />
                </button>
                <button
                  type="button"
                  onClick={stepNext}
                  disabled={activeIndex === steps.length - 1}
                  aria-label="Next step"
                  className="flex size-11 items-center justify-center rounded-full border border-hairline bg-vellum text-ink disabled:opacity-35 cursor-pointer"
                >
                  <ArrowRightIcon size={16} />
                </button>
              </div>
            </div>

            <div className="paper-card rounded-[var(--r-md)] p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
                  Step {activeStep.index} / 04
                </span>
                <span className="font-ledger text-[12px] text-muted">{activeStep.beatLabel}</span>
              </div>
              <h3 className="mt-2 font-editorial text-[24px] font-light text-ink">
                {activeStep.title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
                {activeStep.description}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
