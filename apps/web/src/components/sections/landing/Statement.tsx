"use client";

import Link from "next/link";
import { STATEMENT_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { Parallax } from "../../motion/Parallax";
import { Reveal } from "../../motion/Reveal";
import { WordReveal } from "../../motion/WordReveal";
import { Art } from "../../ui/Art";
import { ArrowRightIcon } from "../../ui/Icons";

export interface StatementProps {
  manifest: ArtManifest;
}

/**
 * S5 "The account is the lock."
 * Full-bleed paper, painted Roman scholar reading a tablet (A08) on left,
 * scroll-scrubbed word-by-word ink statement (M-12) on right.
 */
export function Statement({ manifest }: StatementProps) {
  return (
    <section
      aria-label="Security architecture statement"
      className="relative w-full overflow-hidden bg-paper section-y"
    >
      <div className="pad-x grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
        {/* Left: Scholar with tablet cut-out */}
        <div className="order-2 lg:order-1 lg:col-span-5 flex justify-center lg:justify-start">
          <Parallax yPercent={6} className="w-[78%] max-w-[440px] lg:w-full overflow-visible">
            <Art
              id="A08"
              manifest={manifest}
              sizes="(max-width: 1024px) 78vw, 40vw"
            />
          </Parallax>
        </div>

        {/* Right: Statement + explanation */}
        <div className="order-1 lg:order-2 lg:col-span-7">
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            {STATEMENT_CONTENT.eyebrow}
          </p>

          <WordReveal
            as="h2"
            text={STATEMENT_CONTENT.statement}
            className="mt-5 font-display text-[length:var(--t-d1)] font-light text-ink"
          />

          <Reveal delay={0.1} className="mt-8">
            <p className="max-w-[54ch] text-[length:var(--t-body-l)] leading-relaxed text-ink-2">
              {STATEMENT_CONTENT.body}
            </p>

            <Link
              href={STATEMENT_CONTENT.linkHref}
              className="group mt-6 inline-flex items-center gap-2 border-b border-ink pb-1 text-[15px] font-medium text-ink transition-colors hover:border-gilt-600 hover:text-gilt-600"
            >
              <span>{STATEMENT_CONTENT.linkLabel}</span>
              <ArrowRightIcon
                size={15}
                className="transition-transform duration-200 group-hover:translate-x-1"
              />
            </Link>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
