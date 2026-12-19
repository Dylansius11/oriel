"use client";

import { motion, type PanInfo } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { PROOF_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { cn } from "../../../lib/cn";
import { txExplorerUrl } from "../../../lib/explorer";
import { shortenHash } from "../../../lib/format";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { ArrowLeftIcon, ArrowRightIcon, ExternalLinkIcon } from "../../ui/Icons";
import { StatusBadge } from "../../ui/StatusBadge";

export interface ProofProps {
  manifest: ArtManifest;
}

/**
 * S8 Proof "Don't trust us. Verify." (M-17):
 * Replaces fake testimonials with verifiable Stellar testnet receipts.
 * Left: hand emerging from clouds holding a wax-sealed scroll (A14).
 * Right: draggable + arrow-controlled receipt carousel (active scale 1, neighbours 0.94 / 60%).
 */
export function Proof({ manifest }: ProofProps) {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const slides = PROOF_CONTENT.slides;

  const prev = () => setIndex((i) => Math.max(0, i - 1));
  const next = () => setIndex((i) => Math.min(slides.length - 1, i + 1));

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x < -55) next();
    else if (info.offset.x > 55) prev();
  };

  return (
    <section
      id="proof"
      aria-labelledby="proof-heading"
      className="w-full border-t border-hairline bg-paper-2/50 section-y overflow-hidden"
    >
      <div className="pad-x grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Left: Hand emerging from clouds painting (A14) */}
        <div className="lg:col-span-5">
          <div className="relative mx-auto max-w-[460px] overflow-hidden rounded-[var(--r-lg)] border border-hairline shadow-[var(--shadow-float)]">
            <Art
              id="A14"
              manifest={manifest}
              sizes="(max-width: 1024px) 92vw, 38vw"
              imageClassName="object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-basalt/80 via-basalt/25 to-transparent p-6 text-bone">
              <span className="font-roman text-[10px] tracking-[0.22em] text-gilt-200">
                Stellar Testnet · Protocol 30
              </span>
              <p className="mt-1 font-display text-[24px] font-light leading-tight">
                Twelve recorded beats. Zero hand-waving.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Draggable verifiable receipt carousel */}
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
                {PROOF_CONTENT.eyebrow}
              </p>
              <h2
                id="proof-heading"
                className="mt-2 font-display text-[length:var(--t-d2)] font-light text-ink"
              >
                {PROOF_CONTENT.title}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={prev}
                disabled={index === 0}
                aria-label="Previous receipt"
                className="flex size-11 items-center justify-center rounded-full border border-hairline bg-vellum text-ink transition-colors hover:border-ink disabled:opacity-35 cursor-pointer"
              >
                <ArrowLeftIcon size={16} />
              </button>
              <button
                type="button"
                onClick={next}
                disabled={index === slides.length - 1}
                aria-label="Next receipt"
                className="flex size-11 items-center justify-center rounded-full border border-hairline bg-vellum text-ink transition-colors hover:border-ink disabled:opacity-35 cursor-pointer"
              >
                <ArrowRightIcon size={16} />
              </button>
            </div>
          </div>

          {/* Reduced motion: plain horizontal scroll row */}
          {reduced ? (
            <div className="mt-8 flex gap-4 overflow-x-auto pb-4">
              {slides.map((slide) => (
                <div
                  key={slide.beatId}
                  className="paper-card w-[320px] sm:w-[420px] shrink-0 rounded-[var(--r-md)] p-6"
                >
                  <ReceiptSlideBody slide={slide} />
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-8 overflow-hidden">
              <motion.div
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.18}
                onDragEnd={handleDragEnd}
                animate={{ x: `-${index * 86}%` }}
                transition={{ type: "spring", stiffness: 240, damping: 28 }}
                className="flex cursor-grab active:cursor-grabbing touch-pan-y"
              >
                {slides.map((slide, idx) => {
                  const isActive = idx === index;
                  return (
                    <motion.div
                      key={slide.beatId}
                      animate={{
                        scale: isActive ? 1 : 0.94,
                        opacity: isActive ? 1 : 0.58,
                      }}
                      transition={{ type: "spring", stiffness: 260, damping: 28 }}
                      onClick={() => setIndex(idx)}
                      className="w-[86%] shrink-0 pr-4"
                    >
                      <div className="paper-card h-full rounded-[var(--r-lg)] p-6 sm:p-8">
                        <ReceiptSlideBody slide={slide} />
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
            </div>
          )}

          {/* Progress dots + full proof link */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {slides.map((slide, idx) => (
                <button
                  key={slide.beatId}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`Show receipt ${slide.beatName}`}
                  className={cn(
                    "h-1.5 rounded-full transition-all cursor-pointer",
                    idx === index ? "w-8 bg-ink" : "w-2.5 bg-hairline hover:bg-muted",
                  )}
                />
              ))}
            </div>

            <Link
              href={PROOF_CONTENT.linkHref}
              className="group inline-flex items-center gap-2 border-b border-ink pb-0.5 text-[14px] font-medium text-ink transition-colors hover:border-gilt-600 hover:text-gilt-600"
            >
              <span>{PROOF_CONTENT.linkLabel}</span>
              <ArrowRightIcon
                size={15}
                className="transition-transform duration-200 group-hover:translate-x-1"
              />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function ReceiptSlideBody({ slide }: { slide: (typeof PROOF_CONTENT.slides)[number] }) {
  const isRefused = slide.status === "Refused as designed";

  return (
    <div className="flex h-full flex-col justify-between gap-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            {slide.beatId}
          </span>
          <StatusBadge status={isRefused ? "refused" : "active"} label={slide.status} />
        </div>

        <h3 className="mt-4 font-editorial text-[26px] sm:text-[30px] font-light text-ink leading-tight">
          {slide.beatName}
        </h3>

        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{slide.explanation}</p>

        <div className="mt-4 inline-flex flex-wrap items-center gap-2 rounded-[var(--r-xs)] border border-hairline bg-paper px-3 py-1.5 font-ledger text-[12px] text-ink">
          {slide.refusalCode && (
            <span className="text-danger font-medium">{slide.refusalCode} ·</span>
          )}
          <span>{slide.highlight}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4 font-ledger text-[12px]">
        <div className="text-muted">
          <span>{slide.ledger ? `Ledger #${slide.ledger}` : "Preflight simulation"}</span>
          <span className="mx-2">·</span>
          <span>{shortenHash(slide.txHash)}</span>
        </div>

        {slide.txHash ? (
          <a
            href={txExplorerUrl(slide.txHash)}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-cobalt hover:underline"
          >
            View on explorer <ExternalLinkIcon size={13} />
          </a>
        ) : (
          <span className="text-muted">No hash, by design</span>
        )}
      </div>
    </div>
  );
}
