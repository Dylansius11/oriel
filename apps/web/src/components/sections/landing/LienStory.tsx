"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LIEN_STORY_CONTENT, type LienBeat } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import { cn } from "../../../lib/cn";
import { ledgerExplorerUrl, txExplorerUrl } from "../../../lib/explorer";
import { scheduleGsapSetup } from "../../../lib/gsap-loader";
import { GuillocheRosette, SerialStamp, WaxSeal } from "../../engraving";
import { useReducedMotion } from "../../motion/useReducedMotion";
import { Art } from "../../ui/Art";
import { ArrowUpRightIcon } from "../../ui/Icons";
import { Odometer } from "../../ui/Odometer";

export interface LienStoryProps {
  manifest: ArtManifest;
}

const SURFACE_CLASSES: Record<LienBeat["surface"], string> = {
  paper: "bg-paper text-ink",
  ochre: "bg-ochre text-ink",
  oxblood: "bg-oxblood text-bone",
};

/**
 * S3 The lien, live (revamp-v2 section 6):
 * Full-bleed pinned desktop story across 4 scroll-driven beats with the paper -> ochre ->
 * oxblood -> paper risk ramp, monumental rolling LTV figure, tilting painted scales (A11),
 * pressed wax seal (A12) on StepTooLarge #401, engraved 1.2M share foreclosure split bar,
 * and a 4-stop ledger chapter rail linking straight to stellar.expert.
 * On mobile (<768px) or reduced motion, renders as four readable static full-bleed panels.
 */
export function LienStory({ manifest }: LienStoryProps) {
  const outerRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const reduced = useReducedMotion();

  const beats = LIEN_STORY_CONTENT.beats;
  const activeBeat = beats[activeIdx] ?? beats[0];
  const isOxblood = activeBeat.surface === "oxblood";
  const isOchre = activeBeat.surface === "ochre";

  useEffect(() => {
    if (reduced || !outerRef.current || !stageRef.current) return;
    if (window.matchMedia("(max-width: 767px)").matches) return;

    return scheduleGsapSetup(outerRef.current, ({ gsap, ScrollTrigger }) => {
      const ctx = gsap.context(() => {
        const mm = gsap.matchMedia();

        mm.add("(min-width: 768px)", () => {
          ScrollTrigger.create({
            trigger: outerRef.current,
            start: "top top",
            end: "bottom bottom",
            pin: stageRef.current,
            pinSpacing: false,
            scrub: 0.4,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              const p = self.progress;
              const next = Math.min(beats.length - 1, Math.floor(p * beats.length));
              setActiveIdx((prev) => (prev === next ? prev : next));
            },
          });
        });
      }, outerRef);

      return () => ctx.revert();
    });
  }, [reduced]);

  const jumpToBeat = useCallback(
    (idx: number) => {
      setActiveIdx(idx);
      const outer = outerRef.current;
      if (!outer || reduced || window.innerWidth < 768) return;
      const rect = outer.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const span = Math.max(1, outer.offsetHeight - window.innerHeight);
      const target = top + span * ((idx + 0.12) / beats.length);
      window.scrollTo({ top: target, behavior: "smooth" });
    },
    [reduced],
  );

  return (
    <section
      ref={outerRef}
      id="lien-story"
      aria-label="The lien, live"
      data-surface={isOxblood ? "oxblood" : undefined}
      data-nav-theme={isOxblood ? "dark" : undefined}
      className="relative z-20 w-full"
    >
      {/* Desktop pinned full-bleed theater */}
      <div className={cn(reduced ? "hidden" : "hidden md:block min-h-[380vh]")}>
        <div
          ref={stageRef}
          className={cn(
            "relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden transition-colors duration-500 ease-[var(--ease-out)]",
            SURFACE_CLASSES[activeBeat.surface],
          )}
        >
          {/* Large subtle guilloche rosette centered behind the LTV numeral */}
          <GuillocheRosette
            size={640}
            tone={isOxblood ? "bone" : "ink"}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.07]"
          />

          {/* Top engraved header row */}
          <div
            className={cn(
              "relative z-10 pad-x pt-24 pb-4 flex items-center justify-between gap-4 border-b",
              isOxblood ? "border-bone/15" : isOchre ? "border-ochre-ink/18" : "border-hairline",
            )}
          >
            <div className="flex items-center gap-4">
              <span
                className={cn(
                  "font-mono-label",
                  isOxblood ? "text-oxblood-soft" : isOchre ? "text-ochre-ink" : "text-muted",
                )}
              >
                {LIEN_STORY_CONTENT.sectionLabel}
              </span>
              <span
                className={cn(
                  "font-mono text-[11px] uppercase tracking-[0.08em] tabular-nums",
                  isOxblood ? "text-bone/70" : isOchre ? "text-ochre-ink/80" : "text-ink-2",
                )}
              >
                BEAT {activeBeat.index} / 04
              </span>
            </div>

            <div className="flex items-center gap-4">
              <span
                className={cn(
                  "font-mono text-[11px] uppercase tracking-[0.08em]",
                  isOxblood ? "text-oxblood-soft/85" : isOchre ? "text-ochre-ink/80" : "text-sim",
                )}
              >
                {LIEN_STORY_CONTENT.provenanceNote}
              </span>
              <WaxSeal
                label={activeBeat.sealLabel}
                code={activeBeat.sealCode}
                tone={activeBeat.sealTone}
                size="sm"
              />
            </div>
          </div>

          {/* Middle monumental exhibition stage: Left story + Center Big LTV + Right Tilting Scales */}
          <div className="relative z-10 pad-x flex-1 grid grid-cols-12 items-center gap-6 py-4">
            {/* Left narrative column */}
            <div className="col-span-4 space-y-5">
              <SerialStamp
                serial={`BEAT ${activeBeat.index} . ${activeBeat.shortLabel.toUpperCase()}`}
                ledger={activeBeat.ledger}
                href={txExplorerUrl(activeBeat.txHash)}
                tone={isOxblood ? "bone" : "ink"}
              />

              <h2 className="font-display text-[clamp(34px,3.2vw,56px)] leading-[1.02]">
                {activeBeat.title}
              </h2>

              <p
                className={cn(
                  "max-w-[40ch] text-[16px] leading-[1.54]",
                  isOxblood ? "text-oxblood-soft" : isOchre ? "text-ochre-ink" : "text-ink-2",
                )}
              >
                {activeBeat.body}
              </p>

              {/* Engraved key readouts */}
              <div
                className={cn(
                  "grid grid-cols-2 gap-4 border-t pt-4",
                  isOxblood ? "border-bone/18" : isOchre ? "border-ochre-ink/20" : "border-hairline",
                )}
              >
                <div>
                  <span
                    className={cn(
                      "block font-mono text-[10px] uppercase tracking-[0.09em]",
                      isOxblood ? "text-oxblood-soft/75" : isOchre ? "text-ochre-ink/75" : "text-muted",
                    )}
                  >
                    Issuer NAV
                  </span>
                  <span className="mt-1 block font-mono text-[18px] font-medium tabular-nums">
                    ${activeBeat.nav}
                  </span>
                </div>
                <div>
                  <span
                    className={cn(
                      "block font-mono text-[10px] uppercase tracking-[0.09em]",
                      isOxblood ? "text-oxblood-soft/75" : isOchre ? "text-ochre-ink/75" : "text-muted",
                    )}
                  >
                    Loan debt
                  </span>
                  <span className="mt-1 block font-mono text-[18px] font-medium tabular-nums">
                    {activeBeat.debt}
                  </span>
                </div>
              </div>

              {/* Beat 03 refusal notice */}
              {activeBeat.refusalNote && (
                <div className="border border-bone/25 bg-oxblood-deep/60 px-4 py-3">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-gilt-200">
                    REFUSED FIRST . STEPTOOLARGE #401
                  </p>
                  <p className="mt-1 text-[13px] leading-snug text-oxblood-soft">
                    {activeBeat.refusalNote}
                  </p>
                </div>
              )}

              {/* Beat 04 atomic foreclosure share split bar */}
              {activeBeat.splitBar && (
                <div className="space-y-2.5 border border-hairline bg-vellum p-4 text-ink">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    <span>1,200,000 ORSH ALLOCATION</span>
                    <span className="text-ok font-medium">{activeBeat.splitBar.badDebt}</span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden border border-ink/20 bg-paper-2">
                    <div
                      className="h-full bg-ink transition-[width] duration-700 ease-[var(--ease-out)]"
                      style={{ width: `${activeBeat.splitBar.soldPct}%` }}
                    />
                    <div
                      className="h-full bg-gilt-400 transition-[width] duration-700 ease-[var(--ease-out)]"
                      style={{ width: `${activeBeat.splitBar.returnedPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                    <span className="text-ink-2">Sold: {activeBeat.splitBar.sold}</span>
                    <span className="font-medium text-gilt-600">
                      Returned: {activeBeat.splitBar.returned}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-hairline pt-2 font-mono text-[10.5px] text-muted tabular-nums">
                    <span>{activeBeat.splitBar.repaid}</span>
                    <span>{activeBeat.splitBar.fee}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Center monumental rolling LTV numeral */}
            <div className="col-span-5 flex flex-col items-center justify-center text-center">
              <span
                className={cn(
                  "font-mono-label mb-2",
                  isOxblood ? "text-gilt-200" : isOchre ? "text-ochre-ink" : "text-muted",
                )}
              >
                LOAN-TO-VALUE RATIO
              </span>
              <Odometer
                value={activeBeat.ltvText}
                className={cn(
                  "font-display-num",
                  isOxblood ? "text-bone" : "text-ink",
                )}
                style={{ fontSize: "clamp(72px, 11.5vw, 196px)" }}
              />
              {/* Engraved risk-zone scale bar (70% to 100% scale so 85/87/90 ticks read accurately) */}
              <div className="mt-5 w-full max-w-[390px]">
                <div
                  className={cn(
                    "relative h-[3px] w-full",
                    isOxblood ? "bg-bone/20" : isOchre ? "bg-ochre-ink/20" : "bg-hairline",
                  )}
                >
                  <div
                    className={cn(
                      "h-full transition-[width] duration-500 ease-[var(--ease-out)]",
                      isOxblood ? "bg-gilt-200" : "bg-gilt-600",
                    )}
                    style={{
                      width: `${
                        activeBeat.ltv <= 0
                          ? 0
                          : Math.min(100, Math.max(0, ((activeBeat.ltv - 70) / 30) * 100))
                      }%`,
                    }}
                  />
                  {[
                    { pct: 85, left: 50, label: "MAX 85" },
                    { pct: 87, left: 56.7, label: "87" },
                    { pct: 90, left: 66.7, label: "LIQ 90" },
                  ].map((mark) => (
                    <span
                      key={mark.pct}
                      aria-hidden="true"
                      className={cn(
                        "absolute -top-1.5 h-3.5 w-[1.5px]",
                        isOxblood ? "bg-bone/75" : "bg-ink/75",
                      )}
                      style={{ left: `${mark.left}%` }}
                    />
                  ))}
                </div>
                <div
                  className={cn(
                    "relative mt-3 h-4 font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums",
                    isOxblood ? "text-oxblood-soft/85" : isOchre ? "text-ochre-ink/85" : "text-muted",
                  )}
                >
                  <span className="absolute left-0">70%</span>
                  <span className="absolute left-[48%] -translate-x-1/2">MAX 85%</span>
                  <span className="absolute left-[69%] -translate-x-1/2">LIQ 90%</span>
                  <span className="absolute right-0">100%</span>
                </div>
              </div>
            </div>

            {/* Right stage: Tilting bronze scales (A11) + Pressed wax seal (A12) on Beat 03 */}
            <div className="col-span-3 relative flex items-center justify-center min-h-[320px]">
              <div
                className="w-full max-w-[290px] transition-transform duration-700 ease-[var(--ease-out)] will-change-transform"
                style={{
                  transform: `rotate(${activeBeat.scalesAngleDeg}deg)`,
                  transformOrigin: "50% 24%",
                }}
              >
                <Art
                  id="A11"
                  manifest={manifest}
                  sizes="(min-width: 1280px) 290px, 24vw"
                  className="w-full"
                />
              </div>

              {/* Pressed painted wax seal (A12) dropping in on Beat 03 refusal */}
              <div
                aria-hidden={activeIdx !== 2}
                className={cn(
                  "pointer-events-none absolute -bottom-2 -left-6 w-[210px] transition-[transform,opacity] duration-350 ease-[var(--ease-stamp)]",
                  activeIdx === 2
                    ? "opacity-100 scale-100 -rotate-6 translate-y-0"
                    : "opacity-0 scale-125 -rotate-12 -translate-y-4",
                )}
              >
                <Art id="A12" manifest={manifest} sizes="210px" className="w-full" />
              </div>
            </div>
          </div>

          {/* Bottom chapter rail: four beats with direct stellar.expert ledger links */}
          <div
            className={cn(
              "relative z-10 pad-x py-4 border-t",
              isOxblood ? "border-bone/15" : isOchre ? "border-ochre-ink/18" : "border-hairline",
            )}
          >
            <div className="grid grid-cols-4 gap-3">
              {beats.map((beat, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <div
                    key={beat.id}
                    className={cn(
                      "flex flex-col justify-between border-t-2 pt-2.5 transition-colors duration-200",
                      isActive
                        ? isOxblood
                          ? "border-gilt-200"
                          : "border-ink"
                        : isOxblood
                          ? "border-bone/18"
                          : isOchre
                            ? "border-ochre-ink/20"
                            : "border-hairline",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToBeat(idx)}
                      className="text-left cursor-pointer group"
                    >
                      <span
                        className={cn(
                          "block font-mono text-[10px] uppercase tracking-[0.09em]",
                          isActive
                            ? isOxblood
                              ? "text-gilt-200"
                              : "text-ink"
                            : isOxblood
                              ? "text-bone/55 group-hover:text-bone"
                              : isOchre
                                ? "text-ochre-ink/65 group-hover:text-ink"
                                : "text-muted group-hover:text-ink",
                        )}
                      >
                        {beat.index} . {beat.shortLabel}
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 block font-serif text-[18px] leading-tight",
                          isActive ? "opacity-100" : "opacity-60 group-hover:opacity-90",
                        )}
                      >
                        LTV {beat.ltvText}
                      </span>
                    </button>
                    <a
                      href={ledgerExplorerUrl(beat.ledger)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className={cn(
                        "mt-1 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums underline-offset-4 hover:underline",
                        isOxblood
                          ? "text-oxblood-soft/80 hover:text-bone"
                          : isOchre
                            ? "text-ochre-ink/80 hover:text-ink"
                            : "text-muted hover:text-ink",
                      )}
                    >
                      <span>LEDGER {beat.ledger}</span>
                      <ArrowUpRightIcon size={11} />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile (<768px) and Reduced Motion: 4 static full-bleed color-ramped editorial panels */}
      <div className={cn(reduced ? "block" : "md:hidden")}>
        <div className="pad-x pt-24 pb-10 bg-paper border-b border-hairline">
          <p className="font-mono-label text-muted">{LIEN_STORY_CONTENT.sectionLabel}</p>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.08em] text-sim">
            {LIEN_STORY_CONTENT.provenanceNote}
          </p>
        </div>

        {beats.map((beat) => {
          const dark = beat.surface === "oxblood";
          const warm = beat.surface === "ochre";
          return (
            <article
              key={beat.id}
              data-surface={dark ? "oxblood" : undefined}
              className={cn(
                "relative overflow-hidden pad-x py-14 border-b",
                SURFACE_CLASSES[beat.surface],
                dark ? "border-bone/15" : warm ? "border-ochre-ink/20" : "border-hairline",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SerialStamp
                  serial={`BEAT ${beat.index} . ${beat.shortLabel.toUpperCase()}`}
                  ledger={beat.ledger}
                  href={txExplorerUrl(beat.txHash)}
                  tone={dark ? "bone" : "ink"}
                />
                <WaxSeal
                  label={beat.sealLabel}
                  code={beat.sealCode}
                  tone={beat.sealTone}
                  size="sm"
                />
              </div>

              <div className="mt-6 flex items-end justify-between gap-4">
                <div>
                  <span
                    className={cn(
                      "block font-mono text-[10px] uppercase tracking-[0.09em]",
                      dark ? "text-gilt-200" : warm ? "text-ochre-ink" : "text-muted",
                    )}
                  >
                    LOAN-TO-VALUE
                  </span>
                  <div className="font-display-num text-[64px] sm:text-[84px] leading-none">
                    {beat.ltvText}
                  </div>
                </div>
                <div
                  className="w-[104px] shrink-0"
                  style={{
                    transform: `rotate(${beat.scalesAngleDeg}deg)`,
                    transformOrigin: "50% 24%",
                  }}
                >
                  <Art id="A11" manifest={manifest} sizes="110px" />
                </div>
              </div>

              <h3 className="mt-6 font-display text-[32px] leading-[1.06]">{beat.title}</h3>
              <p
                className={cn(
                  "mt-3 text-[16px] leading-[1.55]",
                  dark ? "text-oxblood-soft" : warm ? "text-ochre-ink" : "text-ink-2",
                )}
              >
                {beat.body}
              </p>

              {beat.refusalNote && (
                <div className="mt-5 flex items-center gap-4 border border-bone/25 bg-oxblood-deep/60 p-3.5">
                  <div className="w-16 shrink-0">
                    <Art id="A12" manifest={manifest} sizes="64px" />
                  </div>
                  <p className="font-mono text-[11px] leading-relaxed text-oxblood-soft">
                    {beat.refusalNote}
                  </p>
                </div>
              )}

              {beat.splitBar && (
                <div className="mt-5 space-y-2.5 border border-hairline bg-vellum p-4 text-ink">
                  <div className="flex h-3 w-full overflow-hidden border border-ink/20 bg-paper-2">
                    <div className="h-full bg-ink" style={{ width: `${beat.splitBar.soldPct}%` }} />
                    <div className="h-full bg-gilt-400" style={{ width: `${beat.splitBar.returnedPct}%` }} />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] tabular-nums">
                    <span>{beat.splitBar.sold}</span>
                    <span className="font-medium text-gilt-600">{beat.splitBar.returned}</span>
                  </div>
                </div>
              )}

              <div
                className={cn(
                  "mt-6 flex items-center justify-between border-t pt-4 font-mono text-[11px] tabular-nums",
                  dark ? "border-bone/18 text-oxblood-soft" : warm ? "border-ochre-ink/20 text-ochre-ink" : "border-hairline text-muted",
                )}
              >
                <span>NAV ${beat.nav} . DEBT {beat.debt}</span>
                <a
                  href={txExplorerUrl(beat.txHash)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 underline underline-offset-4"
                >
                  <span>Verify</span>
                  <ArrowUpRightIcon size={12} />
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
