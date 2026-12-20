"use client";

import { cn } from "../../lib/cn";
import type { FixtureBeatId } from "../../lib/data/client";

const MIN_NAV = 0.85;
const MAX_NAV = 1.1;

const FRIENDLY_SCENARIOS: ReadonlyArray<{
  beat: FixtureBeatId;
  label: string;
  price: string;
  tone: "ok" | "ochre" | "oxblood" | "ink";
}> = [
  { beat: "B04", label: "Healthy", price: "$1.00", tone: "ok" },
  { beat: "B06", label: "Warning", price: "$0.955", tone: "ochre" },
  { beat: "B08", label: "Crash", price: "$0.90", tone: "oxblood" },
  { beat: "B09", label: "Paid off", price: "Settled", tone: "ink" },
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
  onScrubNav: (nextNav: number) => void;
  onResetScrub: () => void;
  onSelectBeat: (beat: FixtureBeatId) => void;
}

function toPct(val: number) {
  return Math.min(100, Math.max(0, ((val - MIN_NAV) / (MAX_NAV - MIN_NAV)) * 100));
}

/**
 * Plain-English Interactive Price Simulator ("What if the share price drops?"):
 * Dragging the slider smoothly previews how share price moves affect your loan safety
 * in real time, updating the Basalt Hero Balance and Loan Safety Meter simultaneously.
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
      ? "Auto-payoff triggered"
      : ltvPercent >= 87
        ? "Warning zone"
        : "Safe & healthy";

  const statusToneClass = !hasOpenLoan
    ? "text-ok"
    : ltvPercent >= 90
      ? "text-danger"
      : ltvPercent >= 87
        ? "text-ochre-text"
        : "text-ok";

  return (
    <section
      aria-label="Share price simulator"
      className="flex flex-col justify-between rounded-[18px] border border-hairline bg-vellum p-6 space-y-5"
    >
      {/* Friendly Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-[26px] leading-tight text-ink">
            What if the share price drops?
          </h2>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Drag the slider to test how a price drop affects your loan safety right now.
          </p>
        </div>

        {isScrubbing && (
          <button
            type="button"
            onClick={onResetScrub}
            className="rounded-full bg-gilt-50 border border-gilt-400/50 px-3 py-1 text-[12px] font-semibold text-gilt-800 hover:bg-gilt-200/60 transition-colors cursor-pointer"
          >
            Reset to ${anchoredNav.toFixed(2)}
          </button>
        )}
      </div>

      {/* Big Live Plain-English Outcome Banner */}
      <div className="rounded-[14px] bg-paper p-4 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-[15px] text-ink">
            If share price is{" "}
            <strong className="font-display-num text-[24px] text-ink ml-1">
              ${activeNav.toFixed(4)}
            </strong>
          </div>
          <span className={cn("text-[14px] font-semibold tabular-nums", statusToneClass)}>
            {hasOpenLoan ? `${ltvPercent.toFixed(1)}% . ${statusWord}` : statusWord}
          </span>
        </div>

        {/* Clean Vivid 3-Zone Slider */}
        <div className="space-y-2 pt-1">
          <div className="relative h-8 flex items-center">
            <div className="pointer-events-none absolute inset-x-0 h-3 rounded-full overflow-hidden bg-hairline/70">
              {hasOpenLoan && (
                <div
                  className="absolute inset-y-0 left-0 bg-danger/70"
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
                className="absolute inset-y-0 right-0 bg-ok/35"
                style={{ left: `${hasOpenLoan ? warnPct : 0}%` }}
              />
            </div>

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

          <div className="flex items-center justify-between text-[12px] font-medium text-muted tabular-nums">
            <span className="text-danger">$0.85 Crash</span>
            <span>$0.95</span>
            <span className="text-ink font-semibold">$1.00 Normal</span>
            <span className="text-ok">$1.10 Gain</span>
          </div>
        </div>

        {overStepLimit && (
          <p className="text-[12.5px] font-medium text-ochre-text">
            A jump bigger than 5% ({deltaPct.toFixed(1)}%) is automatically blocked by the price
            guard unless the issuer explicitly approves it.
          </p>
        )}
      </div>

      {/* 4 Friendly One-Click Presets */}
      <div className="space-y-2">
        <span className="block text-[12.5px] font-medium text-muted">
          Or jump to a real recorded scenario:
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {FRIENDLY_SCENARIOS.map((item) => {
            const active = !isScrubbing && activeBeat === item.beat;
            return (
              <button
                key={item.beat}
                type="button"
                onClick={() => onSelectBeat(item.beat)}
                className={cn(
                  "rounded-[10px] border px-3 py-2 text-left transition-all cursor-pointer",
                  active
                    ? item.tone === "oxblood"
                      ? "border-danger bg-danger text-bone"
                      : item.tone === "ochre"
                        ? "border-ochre-text bg-ochre text-ochre-ink"
                        : "border-ink bg-ink text-bone"
                    : "border-hairline bg-paper text-ink hover:border-ink/45",
                )}
              >
                <span className="block text-[13px] font-semibold leading-tight">{item.label}</span>
                <span
                  className={cn(
                    "mt-0.5 block text-[12px] tabular-nums",
                    active ? "opacity-85" : "text-muted",
                  )}
                >
                  {item.price}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
