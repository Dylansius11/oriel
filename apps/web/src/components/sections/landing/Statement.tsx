"use client";

import Link from "next/link";
import { STATEMENT_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { WordReveal } from "../../motion/WordReveal";
import { Art } from "../../ui/Art";
import { ArrowRightIcon } from "../../ui/Icons";

export interface StatementProps {
  manifest: ArtManifest;
}

/**
 * S5 Statement (revamp-v2 section 6):
 * Radical restraint: large Gambetta statement with a word-by-word ink fill on scroll,
 * one generously cropped painting (A08 scholar-tablet), nothing else.
 */
export function Statement({ manifest }: StatementProps) {
  return (
    <section
      id="statement"
      aria-label={STATEMENT_CONTENT.label}
      className="relative z-20 w-full bg-paper section-y"
    >
      <div className="pad-x grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
        {/* One generously framed oil painting crop */}
        <div className="lg:col-span-5 flex justify-center lg:justify-start">
          <div className="w-full max-w-[380px] lg:max-w-[460px]">
            <Art
              id="A08"
              manifest={manifest}
              sizes="(min-width: 1024px) 38vw, 85vw"
              className="w-full"
            />
          </div>
        </div>

        {/* Monumental Gambetta word-by-word ink fill */}
        <div className="lg:col-span-7 space-y-7">
          <p className="font-mono-label text-muted">{STATEMENT_CONTENT.label}</p>

          <WordReveal
            text={STATEMENT_CONTENT.statement}
            as="h2"
            className="font-display text-ink max-w-[19ch]"
            style={{ fontSize: "clamp(38px, 4.9vw, 88px)" }}
          />

          <p className="max-w-[54ch] text-[16px] sm:text-[18px] leading-[1.58] text-ink-2">
            {STATEMENT_CONTENT.body}
          </p>

          <div className="pt-1">
            <Link
              href={STATEMENT_CONTENT.linkHref}
              prefetch={false}
              className="group inline-flex items-center gap-2 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink underline underline-offset-4 decoration-hairline transition-colors hover:text-gilt-600 hover:decoration-gilt-600"
            >
              <span>{STATEMENT_CONTENT.linkLabel}</span>
              <ArrowRightIcon
                size={14}
                className="transition-transform duration-150 group-hover:translate-x-1"
              />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
