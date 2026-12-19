"use client";

import { motion, useMotionTemplate, useMotionValue, useSpring } from "motion/react";
import type { MouseEvent } from "react";
import { PILLARS_CONTENT, type PillarItem } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { cn } from "../../../lib/cn";
import { Reveal } from "../../motion/Reveal";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";

export interface PillarsProps {
  manifest: ArtManifest;
}

/**
 * Individual museum-piece card with M-13 spring pointer tilt (max 6 deg),
 * specular gilt highlight tracking the pointer, and 10px object hover lift.
 */
function PillarCard({
  item,
  manifest,
  className,
}: {
  item: PillarItem;
  manifest: ArtManifest;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const glowX = useMotionValue(50);
  const glowY = useMotionValue(50);

  const springRX = useSpring(rotateX, { stiffness: 220, damping: 24 });
  const springRY = useSpring(rotateY, { stiffness: 220, damping: 24 });
  const specularBg = useMotionTemplate`radial-gradient(280px circle at ${glowX}% ${glowY}%, rgba(246, 235, 200, 0.36), transparent 65%)`;

  const handleMove = (event: MouseEvent<HTMLElement>) => {
    if (reduced) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    rotateY.set((px - 0.5) * 10); // max ~5-6 deg
    rotateX.set((0.5 - py) * 10);
    glowX.set(px * 100);
    glowY.set(py * 100);
  };

  const handleLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
    glowX.set(50);
    glowY.set(50);
  };

  return (
    <motion.article
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        reduced
          ? undefined
          : {
              rotateX: springRX,
              rotateY: springRY,
              transformPerspective: 1000,
            }
      }
      className={cn(
        "paper-card group relative flex flex-col justify-between overflow-hidden rounded-[var(--r-lg)] p-6 sm:p-8",
        "transition-shadow duration-[var(--d-base)] ease-[var(--ease-out)] hover:shadow-[var(--shadow-float)]",
        className,
      )}
    >
      {/* Pointer-following specular sheen */}
      {!reduced && (
        <motion.div
          aria-hidden="true"
          style={{ background: specularBg }}
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />
      )}

      {/* Top metadata */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <span className="font-roman text-[12px] tracking-[0.22em] text-gilt-600">
          {item.numeral}
        </span>
        <span className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-ledger text-[11px] text-ink-2">
          {item.fact}
        </span>
      </div>

      {/* Gilded Renaissance museum object */}
      <div className="relative z-10 my-5 flex flex-1 items-center justify-center">
        <div
          className={cn(
            "flex items-center justify-center transition-transform duration-500 ease-[var(--ease-out)]",
            !reduced && "group-hover:-translate-y-2.5",
            item.featured
              ? "w-[74%] max-w-[300px] lg:max-w-[340px]"
              : "w-[58%] max-w-[200px] lg:max-w-[215px]",
          )}
        >
          <Art
            id={item.artId}
            manifest={manifest}
            sizes="(max-width: 768px) 60vw, 24vw"
          />
        </div>
      </div>

      {/* Bottom copy */}
      <div className="relative z-10 border-t border-hairline/80 pt-5">
        <h3 className="font-editorial text-[length:var(--t-h3)] font-light text-ink">
          {item.title}
        </h3>
        <p className="mt-2 max-w-[40ch] text-[15px] leading-relaxed text-ink-2">
          {item.body}
        </p>
      </div>
    </motion.article>
  );
}

/**
 * S6 Four pillars (bento of gilded objects):
 * Golden-ratio editorial grid on desktop (one tall featured left + three structured right/bottom),
 * horizontal snap carousel on mobile.
 */
export function Pillars({ manifest }: PillarsProps) {
  const [p1, p2, p3, p4] = PILLARS_CONTENT.items;

  return (
    <section
      id="pillars"
      aria-labelledby="pillars-heading"
      className="w-full border-t border-hairline bg-paper-2/40 section-y"
    >
      <div className="pad-x">
        <Reveal className="max-w-[68ch]">
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            {PILLARS_CONTENT.eyebrow}
          </p>
          <h2
            id="pillars-heading"
            className="mt-3 font-display text-[length:var(--t-d2)] font-light text-ink"
          >
            {PILLARS_CONTENT.title}
          </h2>
        </Reveal>

        {/* Mobile: horizontal snap carousel */}
        <div className="mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 -mx-[var(--pad-x)] px-[var(--pad-x)] lg:hidden">
          {PILLARS_CONTENT.items.map((item) => (
            <div key={item.numeral} className="w-[84vw] max-w-[360px] shrink-0 snap-center">
              <PillarCard item={item} manifest={manifest} className="h-full min-h-[420px]" />
            </div>
          ))}
        </div>

        {/* Desktop: golden-ratio asymmetric bento */}
        <div className="mt-10 hidden lg:grid lg:grid-cols-12 lg:gap-6">
          {/* Tall featured card left (~5 cols) */}
          {p1 && (
            <PillarCard
              item={p1}
              manifest={manifest}
              className="lg:col-span-5 lg:row-span-2 min-h-[540px]"
            />
          )}

          {/* Top right pair */}
          {p2 && (
            <PillarCard
              item={p2}
              manifest={manifest}
              className="lg:col-span-4 min-h-[300px]"
            />
          )}
          {p3 && (
            <PillarCard
              item={p3}
              manifest={manifest}
              className="lg:col-span-3 min-h-[300px]"
            />
          )}

          {/* Wide bottom right card */}
          {p4 && (
            <PillarCard
              item={p4}
              manifest={manifest}
              className="lg:col-span-7 min-h-[260px]"
            />
          )}
        </div>
      </div>
    </section>
  );
}
