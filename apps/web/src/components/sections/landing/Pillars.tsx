"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PILLARS_CONTENT, type PillarItem } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { cn } from "../../../lib/cn";
import { Art } from "../../ui/Art";

export interface PillarsProps {
  manifest: ArtManifest;
}

const DESKTOP_SPAN = [
  "lg:col-span-7",
  "lg:col-span-5",
  "lg:col-span-5",
  "lg:col-span-7",
] as const;

const ART_STAGE_FRAME: Partial<Record<PillarItem["artId"], string>> = {
  A10: "max-w-[290px] h-[220px] sm:h-[250px] lg:h-[265px]",
  A11: "max-w-[300px] h-[220px] sm:h-[250px] lg:h-[265px]",
  A12: "max-w-[340px] h-[200px] sm:h-[225px] lg:h-[240px]",
  A09: "max-w-[340px] h-[195px] sm:h-[220px] lg:h-[235px]",
};

function PillarCell({
  item,
  manifest,
  className,
}: {
  item: PillarItem;
  manifest: ArtManifest;
  className?: string;
}) {
  return (
    <article
      className={cn(
        "group relative flex flex-col justify-between bg-vellum p-6 sm:p-8 lg:p-10 transition-colors duration-200 [@media(hover:hover)]:hover:bg-paper",
        className,
      )}
    >
      {/* Registration ticks at top-left & bottom-right corners */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-3 left-3 h-1.5 w-1.5 border-t border-l border-ink/35"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 right-3 h-1.5 w-1.5 border-b border-r border-ink/35"
      />

      {/* Index + mono category */}
      <div className="flex items-center justify-between gap-4">
        <span className="font-mono-label text-ink">
          {item.numeral} {item.label}
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
          {item.fact}
        </span>
      </div>

      {/* Generous gilded museum object stage: strictly uncropped object-contain with optical weight */}
      <div className="relative my-7 sm:my-9 flex h-[230px] sm:h-[260px] lg:h-[280px] w-full items-center justify-center px-4">
        <div
          className={cn(
            "relative w-full transition-transform duration-400 ease-[var(--ease-out)] [@media(hover:hover)]:group-hover:-translate-y-1.5 [@media(hover:hover)]:group-hover:scale-[1.03]",
            ART_STAGE_FRAME[item.artId],
          )}
        >
          <Art
            id={item.artId}
            manifest={manifest}
            fill
            sizes="(min-width: 1024px) 340px, 80vw"
            imageClassName="object-contain object-center drop-shadow-[0_18px_24px_rgba(21,20,18,0.11)]"
          />
        </div>
      </div>

      {/* Title + single crisp sentence */}
      <div className="border-t border-hairline pt-5">
        <h3 className="font-display text-[clamp(26px,2.4vw,36px)] leading-[1.06] text-ink">
          {item.title}
        </h3>
        <p className="mt-2.5 max-w-[46ch] text-[15px] sm:text-[16px] leading-[1.54] text-ink-2">
          {item.sentence}
        </p>
      </div>
    </article>
  );
}

/**
 * S6 Pillars (revamp-v2 section 6):
 * Golden-proportion asymmetric 12-column hairline grid (7/5 + 5/7) on desktop,
 * zero tall empty cards. Horizontal snap carousel with engraved progress tick row on mobile.
 */
export function Pillars({ manifest }: PillarsProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [mobileIdx, setMobileIdx] = useState(0);

  const handleMobileScroll = useCallback(() => {
    const el = railRef.current;
    if (!el || el.clientWidth <= 0) return;
    const cardWidth = el.clientWidth * 0.86;
    const next = Math.min(
      PILLARS_CONTENT.items.length - 1,
      Math.max(0, Math.round(el.scrollLeft / cardWidth)),
    );
    setMobileIdx(next);
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    el.addEventListener("scroll", handleMobileScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleMobileScroll);
  }, [handleMobileScroll]);

  const scrollToSlide = (idx: number) => {
    const el = railRef.current;
    if (!el) return;
    const card = el.children[idx] as HTMLElement | undefined;
    card?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  };

  return (
    <section
      id="pillars"
      aria-label="Institutional risk controls"
      className="relative z-20 w-full bg-paper pt-24 pb-16 sm:py-24 border-t border-hairline"
    >
      {/* Editorial header */}
      <div className="pad-x pb-10 sm:pb-14 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <h2
          className="font-display text-ink max-w-[18ch]"
          style={{ fontSize: "var(--t-section)" }}
        >
          {PILLARS_CONTENT.title}
        </h2>
        <p className="font-mono-label text-muted md:pb-2">
          {PILLARS_CONTENT.subtitle}
        </p>
      </div>

      {/* Desktop golden-proportion 12-column hairline bento (7/5 + 5/7) */}
      <div className="hidden md:grid grid-cols-12 border-y border-hairline bg-hairline gap-px">
        {PILLARS_CONTENT.items.map((item, idx) => (
          <PillarCell
            key={item.numeral}
            item={item}
            manifest={manifest}
            className={DESKTOP_SPAN[idx]}
          />
        ))}
      </div>

      {/* Mobile snap carousel with progress tick row */}
      <div className="md:hidden">
        <div
          ref={railRef}
          className="flex snap-x snap-mandatory overflow-x-auto border-y border-hairline oriel-scroll"
        >
          {PILLARS_CONTENT.items.map((item) => (
            <div
              key={item.numeral}
              className="w-[88vw] shrink-0 snap-start border-r border-hairline last:border-r-0"
            >
              <PillarCell item={item} manifest={manifest} className="h-full" />
            </div>
          ))}
        </div>

        {/* Engraved progress tick row */}
        <div className="pad-x pt-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2" role="tablist" aria-label="Pillar slides">
            {PILLARS_CONTENT.items.map((item, idx) => (
              <button
                key={item.numeral}
                type="button"
                role="tab"
                aria-selected={idx === mobileIdx}
                aria-label={`Slide ${idx + 1}: ${item.label}`}
                onClick={() => scrollToSlide(idx)}
                className="flex min-h-11 items-center py-4 cursor-pointer"
              >
                <span
                  className={cn(
                    "block h-[2px] transition-all duration-200",
                    idx === mobileIdx ? "w-8 bg-ink" : "w-3 bg-hairline",
                  )}
                />
              </button>
            ))}
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.09em] text-muted tabular-nums">
            0{mobileIdx + 1} / 0{PILLARS_CONTENT.items.length}
          </span>
        </div>
      </div>
    </section>
  );
}
