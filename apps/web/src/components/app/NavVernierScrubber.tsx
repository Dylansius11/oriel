"use client";

import { cn } from "../../lib/cn";
import type { FixtureBeatId } from "../../lib/data/client";
import { RegistrationFrame } from "../engraving";

const MIN_NAV = 0.85;
const MAX_NAV = 1.1;

const SCENARIOS: ReadonlyArray<{
  beat: FixtureBeatId;
  label: string;
  price: string;
  tone: "ok" | "ochre" | "oxblood" | "ink";
}> = [
  { beat: "B04", label: "Healthy", price: "$1.00", tone: "ok" },
  { beat: "B06", label: "Warning", price: "$0.955", tone: "ochre" },
  { beat: "B08", label: "Stress", price: "$0.90", tone: "oxblood" },
  { beat: "B09", label: "Settled", price: "Closed", tone: "ink" },
];

export interface NavVernierScrubberProps {
  anchoredNav: number;
  activeNav: number;
  isScrubbing: boolean;
  liqNav: number;
  warnNav: number;
  ltvPercent: number;
  hasOpenLoan: boolean;
  activeBeat: FixtureBeatId;
  showBeatPresets?: boolean;
  onScrubNav: (nextNav: number) => void;
  onResetScrub: () => void;
  onSelectBeat: (beat: FixtureBeatId) => void;
}

function toPct(val: number) {
  return Math.min(100, Math.max(0, ((val - MIN_NAV) / (MAX_NAV - MIN_NAV)) * 100));
}

/**
 * Engraved NAV Stress Vernier:
 * Scrub share price live to preview LTV and threshold crossings.
 */
export function NavVernierScrubber({
  anchoredNav,
  activeNav,
  isScrubbing,
  liqNav,
  warnNav,
  ltvPercent,
  hasOpenLoan,
  activeBeat,
  showBeatPresets = true,
  onScrubNav,
  onResetScrub,
  onSelectBeat,
}: NavVernierScrubberProps) {
  const liqPct = hasOpenLoan ? toPct(liqNav) : 0;
  const warnPct = hasOpenLoan ? toPct(warnNav) : 0;
  const deltaPct = anchoredNav > 0 ? ((activeNav - anchoredNav) / anchoredNav) * 100 : 0;
  const overStepLimit = Math.abs(deltaPct) > 5.01;

  const statusWord = !hasOpenLoan
    ? "No open loan"
    : ltvPercent >= 90
      ? "Foreclosable"
      : ltvPercent >= 87
        ? "Warning"
        : "Healthy";

  const statusToneClass = !hasOpenLoan
    ? "text-ok"
    : ltvPercent >= 90
      ? "text-danger"
      : ltvPercent >= 87
        ? "text-ochre-text"
        : "text-ok";

  return (
    <RegistrationFrame
      surface="vellum"
      className="flex flex-col justify-between gap-5"
      aria-label="NAV stress test"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="font-mono-label text-muted">NAV stress</span>
          <h2 className="mt-1 font-display text-[24px] leading-tight text-ink">
            Price sensitivity
          </h2>
        </div>

        {isScrubbing && (
          <button
            type="button"
            onClick={onResetScrub}
            className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink transition-colors hover:border-ink cursor-pointer"
          >
            Reset ${anchoredNav.toFixed(2)}
          </button>
        )}
      </div>

      {/* Calibrated Vernier Well */}
      <div className="border border-hairline bg-paper p-4 space-y-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
              NAV
            </span>
            <span className="font-display-num text-[28px] leading-none text-ink">
              ${activeNav.toFixed(4)}
            </span>
          </div>
          <span className={cn("font-mono text-[12px] font-medium tabular-nums", statusToneClass)}>
            {hasOpenLoan ? `${ltvPercent.toFixed(1)}% · ${statusWord}` : statusWord}
          </span>
        </div>

        {/* Hairline 3-Zone Calibration Track */}
        <div className="space-y-1.5">
          <div className="relative h-7 flex items-center">
            <div className="pointer-events-none absolute inset-x-0 h-[5px] bg-hairline overflow-hidden">
              {hasOpenLoan && (
                <div
                  className="absolute inset-y-0 left-0 bg-oxblood/70"
                  style={{ width: `${liqPct}%` }}
                />
              )}
              {hasOpenLoan && (
                <div
                  className="absolute inset-y-0 bg-ochre"
                  style={{
                    left: `${liqPct}%`,
                    width: `${Math.max(0, warnPct - liqPct)}%`,
                  }}
                />
              )}
              <div
                className="absolute inset-y-0 right-0 bg-ok/30"
                style={{ left: `${hasOpenLoan ? warnPct : 0}%` }}
              />
            </div>

            {hasOpenLoan && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 w-px bg-oxblood"
                style={{ left: `${liqPct}%` }}
              />
            )}

            <input
              type="range"
              aria-label="Test share price from $0.85 to $1.10"
              min={MIN_NAV}
              max={MAX_NAV}
              step={0.0025}
              value={Math.min(MAX_NAV, Math.max(MIN_NAV, activeNav))}
              onChange={(e) => onScrubNav(Number(e.target.value))}
              className="oriel-vernier-range relative z-10 w-full"
            />
          </div>

          <div className="flex items-center justify-between font-mono text-[10.5px] text-muted tabular-nums">
            <span className="text-danger">$0.85</span>
            <span>$0.95</span>
            <span className="text-ink font-medium">$1.00</span>
            <span className="text-ok">$1.10</span>
          </div>
        </div>

        {overStepLimit && (
          <p className="font-mono text-[11px] text-ochre-text tabular-nums">
            Step {deltaPct.toFixed(1)}% exceeds 5.0% guard (#401). Override required.
          </p>
        )}
      </div>

      {/* 4 Recorded Scenario Presets (fixture replay only) */}
      {showBeatPresets ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline">
          {SCENARIOS.map((item) => {
            const active = !isScrubbing && activeBeat === item.beat;
            return (
              <button
                key={item.beat}
                type="button"
                onClick={() => onSelectBeat(item.beat)}
                className={cn(
                  "px-3 py-2 text-left transition-colors duration-[var(--d-press)] cursor-pointer",
                  active
                    ? item.tone === "oxblood"
                      ? "bg-oxblood text-bone"
                      : item.tone === "ochre"
                        ? "bg-ochre text-ochre-ink"
                        : "bg-ink text-bone"
                    : "bg-vellum text-ink hover:bg-paper",
                )}
              >
                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-[0.06em]">
                  {item.label}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block font-mono text-[11.5px] tabular-nums",
                    active ? "opacity-85" : "text-muted",
                  )}
                >
                  {item.price}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="font-mono text-[11px] text-muted">
          Local preview only. Drag the slider to see how NAV changes affect your live LTV.
        </p>
      )}
    </RegistrationFrame>
  );
}
