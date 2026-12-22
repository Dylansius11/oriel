"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { txExplorerUrl } from "../../lib/explorer";
import { shortenHash } from "../../lib/format";
import { RegistrationFrame, SerialStamp, WaxSeal } from "../engraving";
import type { BankDraftSlipData } from "../shared/BankDraftSlip";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

interface ChapterGroup {
  step: string;
  label: string;
  beats: ReadonlyArray<FixtureBeatId>;
}

const CHAPTERS: ReadonlyArray<ChapterGroup> = [
  { step: "01", label: "Setup", beats: ["B01", "B02a", "B02b", "B02c"] },
  { step: "02", label: "Borrow & Lock", beats: ["B03", "B04", "B05"] },
  { step: "03", label: "NAV Stress", beats: ["B06", "B07", "B08"] },
  { step: "04", label: "Settlement", beats: ["B09", "B10"] },
];

export interface LifecycleRibbonProps {
  manifest: ArtManifest;
  slips: ReadonlyArray<BankDraftSlipData>;
  selectedBeat: FixtureBeatId;
  onSelectBeat: (beat: FixtureBeatId) => void;
  historical?: boolean;
}

/**
 * Engraved 12-Beat Lifecycle Ribbon & Spotlight Receipt (/app/proof):
 * Hairline 4-stage chapter rail and clean receipt spotlight (zero icon-in-circle badges,
 * zero rainbow pills).
 */
export function LifecycleRibbon({
  slips,
  selectedBeat,
  onSelectBeat,
  historical = false,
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
      {/* 4-Stage Chapter Rail */}
      <RegistrationFrame surface="vellum" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-label text-muted">Lifecycle</span>
            {historical && (
              <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-sim">
                Historical G2 replay
              </span>
            )}
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full bg-ok" />
              <span>Settled (9)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rotate-45 bg-oxblood" />
              <span>Refused (3)</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-paper">
          {CHAPTERS.map((chap) => (
            <div key={chap.step} className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.07em]">
                <span className="text-ink font-medium">
                  {chap.step} · {chap.label}
                </span>
                <span className="text-muted tabular-nums">{chap.beats.length}</span>
              </div>

              <div className="relative flex items-center justify-between gap-1.5 pt-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 top-[17px] h-px bg-hairline"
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
                      className="relative z-10 flex flex-col items-center gap-1.5 group cursor-pointer"
                    >
                      <span
                        className={cn(
                          "flex size-7 items-center justify-center border transition-colors duration-[var(--d-press)]",
                          isRefused ? "rotate-45" : "rounded-full",
                          isSelected
                            ? isRefused
                              ? "border-oxblood bg-oxblood text-bone"
                              : "border-gilt-600 bg-ink text-bone"
                            : isRefused
                              ? "border-oxblood/60 bg-danger-fill text-oxblood group-hover:border-oxblood"
                              : "border-ok/60 bg-vellum text-ok group-hover:border-ink",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5",
                            isRefused ? "-rotate-45 bg-current" : "rounded-full bg-current",
                          )}
                        />
                      </span>
                      <span
                        className={cn(
                          "font-mono text-[10.5px] tabular-nums transition-colors",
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
      </RegistrationFrame>

      {/* Spotlight Receipt */}
      {selected && (
        <RegistrationFrame surface="vellum" tickTone="gilt">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <SerialStamp
                  serial={`No. ${selected.beatId}`}
                  ledger={selected.ledger ?? "SIMULATION"}
                  href={selected.txHash ? txExplorerUrl(selected.txHash) : null}
                />
                <WaxSeal
                  label={selected.outcome === "refused" ? "Refused" : "Settled"}
                  code={selected.refusalCode}
                  tone={selected.outcome === "refused" ? "oxblood" : "ok"}
                  size="sm"
                />
                {selected.simulated && (
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-sim">
                    Simulated inputs
                  </span>
                )}
              </div>

              <div>
                <h3 className="font-display text-[26px] leading-tight text-ink">
                  {selected.title}
                </h3>
                <p className="mt-1 text-[14px] leading-relaxed text-ink-2 max-w-[60ch]">
                  {selected.explanation}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-y border-hairline py-2.5 font-mono text-[12px] tabular-nums">
                <span className="font-medium text-ink">{selected.highlight}</span>
                {selected.txHash ? (
                  <div className="flex items-center gap-2 text-ink-2">
                    <span>{shortenHash(selected.txHash, 8, 6)}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyHash(selected.txHash)}
                      aria-label="Copy transaction hash"
                      className="inline-flex size-6 items-center justify-center rounded-[var(--r-xs)] hover:bg-paper text-muted hover:text-ink cursor-pointer"
                    >
                      {copiedHash ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-muted">Preflight simulation (no hash)</span>
                )}
              </div>
            </div>

            <div className="lg:col-span-4 flex flex-col gap-2.5 border-t lg:border-t-0 lg:border-l border-hairline pt-4 lg:pt-0 lg:pl-6">
              <Button variant="primary" size="md" onClick={inspectInVault} className="w-full">
                Load {selectedBeat} in Vault
                <ArrowRightIcon size={13} />
              </Button>
              {selected.txHash && (
                <Button
                  variant="secondary"
                  size="md"
                  href={txExplorerUrl(selected.txHash)}
                  external
                  className="w-full"
                >
                  Stellar Expert
                  <ArrowUpRightIcon size={13} />
                </Button>
              )}
            </div>
          </div>
        </RegistrationFrame>
      )}
    </div>
  );
}
