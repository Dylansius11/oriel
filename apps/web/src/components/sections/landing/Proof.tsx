"use client";

import { useRef, useState } from "react";
import { PROOF_CONTENT } from "../../../content/landing";
import type { ArtManifest } from "../../../lib/art-catalog";
import type { VideoManifest } from "../../../lib/video-resolve";
import { BankDraftSlip } from "../../shared/BankDraftSlip";
import { VideoSlot } from "../../shared/VideoSlot";
import { Button } from "../../ui/Button";
import { ArrowLeftIcon, ArrowRightIcon } from "../../ui/Icons";

export interface ProofProps {
  manifest: ArtManifest;
  videoManifest?: VideoManifest;
}

/**
 * S8 Proof "Don't trust us. Verify." (revamp-v2 section 6):
 * Full-bleed sky atmosphere (V01 video loop if dropped in, else A14 hand-clouds with slow CSS drift),
 * fronting a draggable horizontal rail of bank-draft receipt slips linking directly to stellar.expert.
 */
export function Proof({ manifest, videoManifest }: ProofProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  });
  const [dragging, setDragging] = useState(false);

  const nudgeRail = (dir: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    const step = Math.min(440, el.clientWidth * 0.82);
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Let links & buttons receive normal clicks without capturing drag
    if ((e.target as HTMLElement).closest("a, button")) return;
    const el = railRef.current;
    if (!el) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
    };
    setDragging(true);
    el.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active || !railRef.current) return;
    const dx = e.clientX - dragState.current.startX;
    railRef.current.scrollLeft = dragState.current.scrollLeft - dx;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    setDragging(false);
    railRef.current?.releasePointerCapture(e.pointerId);
  };

  return (
    <section
      id="proof"
      aria-label="On-chain testnet receipts"
      data-surface="basalt"
      data-nav-theme="dark"
      className="surface-basalt relative z-20 w-full overflow-hidden bg-basalt py-20 sm:py-28 border-t border-bone/12"
    >
      {/* Background: V01 sky loop if present, else A14 hand-clouds with slow drift */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="h-full w-full animate-cloud-drift opacity-45">
          <VideoSlot
            id="V01"
            posterArtId="A14"
            artManifest={manifest}
            videoManifest={videoManifest}
            fill
            sizes="100vw"
            posterClassName="object-cover object-center"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-basalt/80 via-basalt/55 to-basalt/90" />
      </div>

      {/* Foreground header */}
      <div className="relative z-10 pad-x flex flex-col md:flex-row md:items-end md:justify-between gap-6 pb-10 sm:pb-12">
        <div>
          <p className="font-mono-label text-gilt-200">{PROOF_CONTENT.label}</p>
          <h2
            className="mt-3 font-display text-bone"
            style={{ fontSize: "var(--t-section)" }}
          >
            {PROOF_CONTENT.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => nudgeRail(-1)}
              aria-label="Previous receipt"
              className="inline-flex size-11 items-center justify-center rounded-[var(--r-pill)] border border-bone/28 text-bone transition-colors hover:border-bone hover:bg-bone/10 active:scale-[0.97] cursor-pointer"
            >
              <ArrowLeftIcon size={16} />
            </button>
            <button
              type="button"
              onClick={() => nudgeRail(1)}
              aria-label="Next receipt"
              className="inline-flex size-11 items-center justify-center rounded-[var(--r-pill)] border border-bone/28 text-bone transition-colors hover:border-bone hover:bg-bone/10 active:scale-[0.97] cursor-pointer"
            >
              <ArrowRightIcon size={16} />
            </button>
          </div>
          <Button variant="inverted-secondary" size="md" href={PROOF_CONTENT.linkHref}>
            {PROOF_CONTENT.linkLabel}
            <ArrowRightIcon size={13} />
          </Button>
        </div>
      </div>

      {/* Draggable bank-draft receipt rail */}
      <div
        ref={railRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative z-10 flex gap-5 overflow-x-auto pad-x pb-4 snap-x snap-mandatory oriel-scroll-dark ${
          dragging ? "cursor-grabbing select-none" : "cursor-grab"
        }`}
      >
        {PROOF_CONTENT.slips.map((slip) => (
          <div
            key={slip.beatId}
            className="w-[86vw] sm:w-[400px] lg:w-[430px] shrink-0 snap-start"
          >
            <BankDraftSlip slip={slip} className="h-full" />
          </div>
        ))}
      </div>
    </section>
  );
}
