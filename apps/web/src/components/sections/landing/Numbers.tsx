"use client";

import { NUMBERS_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import type { VideoManifest } from "../../../lib/video-resolve";
import { GuillocheRosette } from "../../engraving";
import { VideoSlot } from "../../shared/VideoSlot";
import { Odometer } from "../../ui/Odometer";

export interface NumbersProps {
  manifest: ArtManifest;
  videoManifest?: VideoManifest;
}

/**
 * S7 Numbers (revamp-v2 section 6):
 * Coin on the marble Ionic capital (A13, automatically swapped for founder video loop V02
 * when dropped into public/video/coin-turn.*) alongside four strictly sourced figures.
 */
export function Numbers({ manifest, videoManifest }: NumbersProps) {
  return (
    <section
      id="numbers"
      aria-label="Market evidence"
      className="relative z-20 w-full bg-paper section-y overflow-hidden"
    >
      <div className="pad-x grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
        {/* Left: Ionic capital coin painting / V02 loop with subtle guilloche backdrop */}
        <div className="lg:col-span-5 relative flex items-center justify-center">
          <GuillocheRosette
            size={420}
            tone="ink"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.06]"
          />
          <div className="relative z-10 w-full max-w-[340px] sm:max-w-[400px]">
            <VideoSlot
              id="V02"
              posterArtId="A13"
              artManifest={manifest}
              videoManifest={videoManifest}
              sizes="(min-width: 1024px) 400px, 80vw"
              className="w-full"
            />
          </div>
        </div>

        {/* Right: Statement + 2x2 hairline engraved stats grid */}
        <div className="lg:col-span-7 space-y-10">
          <div className="space-y-4">
            <p className="font-mono-label text-muted">{NUMBERS_CONTENT.label}</p>
            <h2
              className="font-display text-ink max-w-[24ch]"
              style={{ fontSize: "clamp(32px, 3.6vw, 60px)" }}
            >
              {NUMBERS_CONTENT.statement}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-hairline">
            {NUMBERS_CONTENT.stats.map((stat, idx) => (
              <div
                key={stat.value}
                className={`py-7 sm:py-8 border-b border-hairline ${
                  idx % 2 === 0 ? "sm:pr-8 sm:border-r" : "sm:pl-8"
                }`}
              >
                <Odometer
                  value={stat.value}
                  className="font-display-num text-[clamp(48px,5.6vw,84px)] text-ink"
                />
                <p className="mt-3 max-w-[30ch] text-[15px] leading-[1.48] text-ink-2">
                  {stat.label}
                </p>
                <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  {stat.source}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
