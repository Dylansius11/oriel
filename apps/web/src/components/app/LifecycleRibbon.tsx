"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { txExplorerUrl } from "../../lib/explorer";
import { shortenHash } from "../../lib/format";
import { SerialStamp, WaxSeal } from "../engraving";
import type { BankDraftSlipData } from "../shared/BankDraftSlip";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

interface ChapterGroup {
  roman: string;
  label: string;
  beats: ReadonlyArray<FixtureBeatId>;
}

const CHAPTERS: ReadonlyArray<ChapterGroup> = [
  { roman: "I", label: "Custody Setup", beats: ["B01", "B02a", "B02b", "B02c"] },
  { roman: "II", label: "Pinning & Borrow", beats: ["B03", "B04", "B05"] },
  { roman: "III", label: "NAV & Step Guards", beats: ["B06", "B07", "B08"] },
  { roman: "IV", label: "Atomic Settlement", beats: ["B09", "B10"] },
];

export interface LifecycleRibbonProps {
  manifest: ArtManifest;
  slips: ReadonlyArray<BankDraftSlipData>;
  selectedBeat: FixtureBeatId;
  onSelectBeat: (beat: FixtureBeatId) => void;
}

/**
 * Bespoke Oriel Instrument #5: 12-Beat Interactive Lifecycle Story Ribbon + Dossier Inspector.
 * Organizes all 12 testnet beats into 4 visual architectural chapters with color-coded landed
 * vs. refusal guard nodes (#300, #100, #401), paired with an engraved Wax Scroll (A12)
 * split inspector and one-click "Inspect this Beat in Vault ->" navigation.
 */
export function LifecycleRibbon({
  manifest,
  slips,
  selectedBeat,
  onSelectBeat,
}: LifecycleRibbonProps) {
  const router = useRouter();
  const { setActiveBeat } = useAppSession();
  const { push } = useToast();
  const [copiedHash, setCopiedHash] = useState(false);

  const slipMap = new Map(slips.map((s) => [s.beatId as FixtureBeatId, s]));
  const selected = slipMap.get(selectedBeat) ?? slips[0];

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      push({ title: "Transaction hash copied", description: shortenHash(hash, 8, 6), tone: "info" });
      window.setTimeout(() => setCopiedHash(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const inspectInVault = () => {
    setActiveBeat(selectedBeat);
    router.push("/app");
  };

  return (
    <div className="space-y-5">
      {/* 4-CHAPTER VISUAL LIFECYCLE RIBBON */}
      <div className="border border-hairline bg-vellum p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
            12-BEAT PROTOCOL LIFECYCLE TIMELINE (CLICK ANY NODE TO INSPECT)
          </span>
          <div className="flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full bg-ok" />
              <span>Settled (9)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rotate-45 bg-oxblood" />
              <span>Refused Guard (3)</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {CHAPTERS.map((chap) => (
            <div key={chap.roman} className="border border-hairline bg-paper p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-ink">
                  {chap.roman}. {chap.label}
                </span>
                <span className="font-mono text-[9px] text-muted">
                  {chap.beats.length} beats
                </span>
              </div>

              <div className="relative flex items-center justify-between gap-1.5 pt-1">
                {/* Connecting horizontal hairline rule */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 top-[18px] h-px bg-hairline"
                />

                {chap.beats.map((bId) => {
                  const slip = slipMap.get(bId);
                  if (!slip) return null;
                  const isSelected = bId === selectedBeat;
                  const isRefused = slip.outcome === "refused";
                  return (
                    <button
                      key={bId}
                      type="button"
                      onClick={() => onSelectBeat(bId)}
                      aria-pressed={isSelected}
                      title={`${bId}: ${slip.title}`}
                      className="relative z-10 flex flex-col items-center gap-1.5 group cursor-pointer focus-visible:outline-none"
                    >
                      <span
                        className={cn(
                          "flex size-7 items-center justify-center border transition-all duration-150",
                          isRefused ? "rotate-45 rounded-[2px]" : "rounded-full",
                          isSelected
                            ? isRefused
                              ? "border-oxblood bg-oxblood text-bone scale-110 shadow-sm"
                              : "border-gilt-600 bg-ink text-bone scale-110 shadow-sm"
                            : isRefused
                              ? "border-oxblood/60 bg-danger-fill text-oxblood group-hover:border-oxblood"
                              : "border-ok/60 bg-vellum text-ok group-hover:border-ink",
                        )}
                      >
                        <span
                          className={cn(
                            "size-2",
                            isRefused ? "-rotate-45 bg-current" : "rounded-full bg-current",
                          )}
                        />
                      </span>
                      <span
                        className={cn(
                          "font-mono text-[9.5px] uppercase tracking-[0.05em] tabular-nums transition-colors",
                          isSelected ? "font-semibold text-ink" : "text-muted group-hover:text-ink",
                        )}
                      >
                        {bId}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SPLIT-PANE SELECTED RECEIPT DOSSIER (WITH WAX SCROLL A12 VIGNETTE) */}
      {selected && (
        <div className="border border-ink/35 bg-vellum p-5 lg:p-6 shadow-[var(--shadow-layer)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left 8 cols: Narrative + Wax Seal + Hash Verification */}
            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-hairline">
                <div className="flex flex-wrap items-center gap-3">
                  <SerialStamp
                    serial={`BEAT ${selected.beatId}`}
                    ledger={selected.ledger ?? "PREFLIGHT SIMULATION"}
                  />
                  {selected.outcome === "refused" ? (
                    <WaxSeal
                      label="Refused"
                      code={selected.refusalCode}
                      tone="oxblood"
                      size="sm"
                    />
                  ) : (
                    <WaxSeal label="Settled on testnet" tone="ok" size="sm" />
                  )}
                </div>

                {selected.simulated && (
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
                    Simulated inputs
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-[clamp(26px,2.5vw,36px)] leading-[1.06] text-ink">
                  {selected.title}
                </h2>
                <p className="max-w-[66ch] text-[15px] leading-relaxed text-ink-2">
                  {selected.explanation}
                </p>
              </div>

              {/* Outcome Highlight + Cryptographic Proof Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-paper px-4 py-3 font-mono text-[11.5px] tabular-nums">
                <span className="font-medium text-ink">{selected.highlight}</span>
                {selected.txHash ? (
                  <div className="flex items-center gap-2">
                    <span className="text-muted">TX {shortenHash(selected.txHash, 8, 6)}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyHash(selected.txHash)}
                      aria-label="Copy transaction hash"
                      className="inline-flex size-6 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
                    >
                      {copiedHash ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
                    </button>
                  </div>
                ) : (
                  <span className="text-muted">Refused before submission (no tx hash by design)</span>
                )}
              </div>
            </div>

            {/* Right 4 cols: Wax Scroll Art Vignette + Action Buttons */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-hairline pt-5 lg:pt-0 lg:pl-6">
              <div className="flex items-center gap-4">
                <div className="relative size-20 shrink-0 rounded-full border border-hairline bg-paper p-2 flex items-center justify-center">
                  <div className="relative size-16">
                    <Art id="A12" manifest={manifest} fill priority sizes="64px" />
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
                    CRYPTOGRAPHIC DOSSIER
                  </span>
                  <span className="block font-serif text-[18px] leading-tight text-ink">
                    Jump directly into this ledger state
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button variant="primary" size="md" onClick={inspectInVault} className="w-full">
                  Inspect Beat {selectedBeat} in Vault
                  <ArrowRightIcon size={13} />
                </Button>
                {selected.txHash && (
                  <a
                    href={txExplorerUrl(selected.txHash)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 border border-hairline bg-paper font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink transition-colors hover:border-ink"
                  >
                    <span>Verify on Stellar Expert</span>
                    <ArrowUpRightIcon size={12} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
