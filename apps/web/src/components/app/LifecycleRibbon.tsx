"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { txExplorerUrl } from "../../lib/explorer";
import { shortenHash } from "../../lib/format";
import type { BankDraftSlipData } from "../shared/BankDraftSlip";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

interface ChapterGroup {
  step: string;
  label: string;
  beats: ReadonlyArray<FixtureBeatId>;
}

const CHAPTERS: ReadonlyArray<ChapterGroup> = [
  { step: "1", label: "Setup & Vault", beats: ["B01", "B02a", "B02b", "B02c"] },
  { step: "2", label: "Borrow & Lock", beats: ["B03", "B04", "B05"] },
  { step: "3", label: "Price Drops", beats: ["B06", "B07", "B08"] },
  { step: "4", label: "Clean Payoff", beats: ["B09", "B10"] },
];

export interface LifecycleRibbonProps {
  manifest: ArtManifest;
  slips: ReadonlyArray<BankDraftSlipData>;
  selectedBeat: FixtureBeatId;
  onSelectBeat: (beat: FixtureBeatId) => void;
}

/**
 * Interactive 4-Stage Story Timeline & Spotlight Receipt Card (/app/proof):
 * Lets anyone click through all 12 recorded steps (9 on-chain successes + 3 blocked attacks),
 * read what happened in plain English with an authentic Wax Scroll (A12) vignette,
 * verify the live hash on Stellar Expert, or jump straight into that state inside /app.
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
      push({ title: "Receipt hash copied", description: shortenHash(hash, 8, 6), tone: "info" });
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
      {/* 4-STAGE CLICKABLE STORY TIMELINE */}
      <div className="rounded-[18px] border border-hairline bg-vellum p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[24px] leading-tight text-ink">
              Step-by-step timeline
            </h2>
            <p className="text-[13.5px] text-ink-2 mt-0.5">
              Click any step below to see its full receipt or preview it live in your Vault.
            </p>
          </div>
          <div className="flex items-center gap-4 text-[12.5px] font-medium text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-ok" />
              <span>Confirmed (9)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-[3px] rotate-45 bg-danger" />
              <span>Blocked Attack (3)</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {CHAPTERS.map((chap) => (
            <div key={chap.step} className="rounded-[14px] bg-paper p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-ink">
                  {chap.step}. {chap.label}
                </span>
                <span className="text-[12px] text-muted">{chap.beats.length} steps</span>
              </div>

              <div className="relative flex items-center justify-between gap-1.5 pt-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 top-[19px] h-[1.5px] bg-hairline"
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
                          "flex size-8 items-center justify-center border-2 transition-all duration-150",
                          isRefused ? "rotate-45 rounded-[4px]" : "rounded-full",
                          isSelected
                            ? isRefused
                              ? "border-danger bg-danger text-bone scale-110 shadow-sm"
                              : "border-gilt-600 bg-ink text-bone scale-110 shadow-sm"
                            : isRefused
                              ? "border-danger/60 bg-danger-fill text-danger group-hover:border-danger"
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
                          "font-mono text-[11px] tabular-nums transition-colors",
                          isSelected ? "font-bold text-ink" : "text-muted group-hover:text-ink",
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

      {/* SPOTLIGHT RECEIPT CARD */}
      {selected && (
        <div className="rounded-[18px] border-2 border-ink/20 bg-vellum p-6 shadow-[var(--shadow-layer)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-full bg-paper px-3 py-1 font-mono text-[12px] font-semibold text-ink">
                  Step {selected.beatId}
                </span>
                {selected.outcome === "refused" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-fill px-3 py-1 text-[12.5px] font-semibold text-danger">
                    Blocked safely ({selected.refusalCode})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-fill px-3 py-1 text-[12.5px] font-semibold text-ok">
                    Confirmed on-chain {selected.ledger ? `. Ledger ${selected.ledger}` : ""}
                  </span>
                )}
                {selected.simulated && (
                  <span className="rounded-full bg-sim-fill px-2.5 py-1 text-[12px] font-medium text-sim">
                    Simulated inputs
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display text-[clamp(26px,2.6vw,34px)] leading-tight text-ink">
                  {selected.title}
                </h3>
                <p className="text-[15px] leading-relaxed text-ink-2 max-w-[64ch]">
                  {selected.explanation}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-paper px-4 py-3 text-[13.5px]">
                <span className="font-semibold text-ink">{selected.highlight}</span>
                {selected.txHash ? (
                  <div className="flex items-center gap-2 font-mono text-[12.5px] text-ink-2">
                    <span>{shortenHash(selected.txHash, 8, 6)}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyHash(selected.txHash)}
                      aria-label="Copy transaction hash"
                      className="inline-flex size-7 items-center justify-center rounded-full hover:bg-vellum text-muted hover:text-ink cursor-pointer"
                    >
                      {copiedHash ? <CheckIcon size={13} className="text-ok" /> : <CopyIcon size={13} />}
                    </button>
                  </div>
                ) : (
                  <span className="text-[12.5px] text-muted">
                    Caught in pre-check (never submitted on-chain)
                  </span>
                )}
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-hairline pt-5 lg:pt-0 lg:pl-6">
              <div className="flex items-center gap-3.5">
                <div className="relative size-16 shrink-0 rounded-full border border-hairline bg-paper p-2 flex items-center justify-center">
                  <div className="relative size-12">
                    <Art id="A12" manifest={manifest} fill priority sizes="56px" />
                  </div>
                </div>
                <div>
                  <span className="block text-[12px] font-medium text-muted">Live preview</span>
                  <span className="block font-display text-[20px] leading-tight text-ink">
                    See this exact moment in Vault
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button variant="primary" size="md" onClick={inspectInVault} className="w-full">
                  Open Step {selectedBeat} in Vault
                  <ArrowRightIcon size={14} />
                </Button>
                {selected.txHash && (
                  <a
                    href={txExplorerUrl(selected.txHash)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-paper text-[13.5px] font-semibold text-ink transition-colors hover:border-ink/50"
                  >
                    <span>Verify on Stellar Expert</span>
                    <ArrowUpRightIcon size={13} />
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
