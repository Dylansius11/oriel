"use client";

import { cn } from "../../lib/cn";
import type { FixtureBeatId } from "../../lib/data/client";
import { formatUnits } from "../../lib/format";

const MIN_NAV = 0.85;
const MAX_NAV = 1.1;

const BEAT_PRESETS: ReadonlyArray<{
  beat: FixtureBeatId;
  code: string;
  label: string;
  nav: string;
  ltv: string;
  tone: "ok" | "ochre" | "oxblood" | "ink";
}> = [
  { beat: "B04", code: "B04", label: "Active", nav: "$1.0000", ltv: "83.54%", tone: "ok" },
  { beat: "B06", code: "B06", label: "At risk", nav: "$0.9550", ltv: "87.47%", tone: "ochre" },
  { beat: "B08", code: "B08", label: "Foreclosable", nav: "$0.9000", ltv: "92.82%", tone: "oxblood" },
  { beat: "B09", code: "B09", label: "Settled", nav: "$0.9000", ltv: "0.00%", tone: "ink" },
];

export interface NavVernierScrubberProps {
  /** Active beat's real anchored NAV (in USD float, e.g. 1.0000) */
  anchoredNav: number;
  /** Currently displayed / scrubbed NAV (in USD float) */
  activeNav: number;
  /** True when user is manually scrubbing off the anchored beat NAV */
  isScrubbing: boolean;
  /** Liquidation NAV price (e.g. 0.9282) */
  liqNav: number;
  /** Warning 87% LTV NAV price (e.g. 0.9603) */
  warnNav: number;
  /** Live collateral USD value (7 decimals) at activeNav */
  collateralUsd: bigint;
  /** Total debt (7 decimals) */
  debtRaw: bigint;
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
 * Bespoke Oriel Instrument #2: Precision Vernier Caliper NAV Stress Scrubber.
 * Dragging smoothly moves NAV from $0.8500 (Foreclosable) to $1.1000 (Safe) and
 * live-updates the Astrolabe Dial, Custody Lien Ring, Collateral vs. Debt Cushion
 * waterfall bar, and 5% Step Guard (#401) bracket across the entire Vault screen.
 */
export function NavVernierScrubber({
  anchoredNav,
  activeNav,
  isScrubbing,
  liqNav,
  warnNav,
  collateralUsd,
  debtRaw,
  hasOpenLoan,
  activeBeat,
  onScrubNav,
  onResetScrub,
  onSelectBeat,
}: NavVernierScrubberProps) {
  const liqPct = hasOpenLoan ? toPct(liqNav) : 0;
  const warnPct = hasOpenLoan ? toPct(warnNav) : 0;
  const thumbPct = toPct(activeNav);

  // 5% Step Guard band around anchoredNav
  const guardLowPct = toPct(anchoredNav * 0.95);
  const guardHighPct = toPct(anchoredNav * 1.05);
  const deltaFromAnchorPct =
    anchoredNav > 0 ? ((activeNav - anchoredNav) / anchoredNav) * 100 : 0;
  const requiresOverride = Math.abs(deltaFromAnchorPct) > 5.01;

  // Collateral vs Debt Cushion bar proportions
  const equityRaw = collateralUsd > debtRaw ? collateralUsd - debtRaw : 0n;
  const debtSharePct =
    collateralUsd > 0n
      ? Math.min(100, (Number(debtRaw) / Number(collateralUsd)) * 100)
      : 0;

  const ticks = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1];

  return (
    <section
      aria-label="Interactive NAV stress simulator"
      className="border-b border-hairline bg-paper px-5 lg:px-7 py-5 space-y-4"
    >
      {/* Header + Live Scrub Readout */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
            VERNIER NAV STRESS SIMULATOR
          </span>
          {isScrubbing ? (
            <span className="inline-flex items-center gap-2 border border-gilt-600/50 bg-gilt-50/75 px-2 py-0.5 font-mono text-[10px] font-medium text-gilt-800 tabular-nums">
              <span>PREVIEW ${activeNav.toFixed(4)}</span>
              <button
                type="button"
                onClick={onResetScrub}
                className="underline hover:text-ink cursor-pointer"
              >
                Reset to {activeBeat}
              </button>
            </span>
          ) : (
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              DRAG CALIPER TO STRESS-TEST LTV LIVE
            </span>
          )}
        </div>

        <span
          className={cn(
            "font-mono text-[10px] uppercase tracking-[0.08em] tabular-nums",
            requiresOverride ? "text-oxblood font-medium" : "text-muted",
          )}
        >
          {requiresOverride
            ? `${deltaFromAnchorPct.toFixed(2)}% MOVE . OVERRIDE REQUIRED (#401)`
            : "5.00% STEP GUARD BAND (#401) ACTIVE"}
        </span>
      </div>

      {/* Engraved Caliper Track + Custom Mechanical Vernier Range */}
      <div className="border border-hairline bg-vellum px-4 sm:px-5 pt-4 pb-3 space-y-2.5">
        <div className="relative h-9 flex items-center">
          {/* Background zone ruler */}
          <div className="pointer-events-none absolute inset-x-0 h-3.5 border border-hairline bg-paper-2 overflow-hidden">
            {/* Oxblood liquidation zone (< liqNav) */}
            {hasOpenLoan && (
              <div
                className="absolute inset-y-0 left-0 bg-oxblood/65"
                style={{ width: `${liqPct}%` }}
              />
            )}
            {/* Ochre warning zone (liqNav .. warnNav) */}
            {hasOpenLoan && (
              <div
                className="absolute inset-y-0 bg-ochre"
                style={{
                  left: `${liqPct}%`,
                  width: `${Math.max(0, warnPct - liqPct)}%`,
                }}
              />
            )}
            {/* Safe gilt/emerald zone (> warnNav) */}
            <div
              className="absolute inset-y-0 right-0 bg-ok/18"
              style={{ left: `${hasOpenLoan ? warnPct : 0}%` }}
            />

            {/* Visual +/- 5% Step Guard (#401) translucent brass bracket */}
            <div
              title="Within 5% single-step NAV guard"
              className="absolute inset-y-0 border-x-2 border-gilt-600/80 bg-gilt-400/15"
              style={{
                left: `${guardLowPct}%`,
                width: `${Math.max(2, guardHighPct - guardLowPct)}%`,
              }}
            />

            {/* Hatched >5% override zones */}
            <div
              className="absolute inset-y-0 left-0 oriel-hatch-oxblood"
              style={{ width: `${guardLowPct}%` }}
            />
          </div>

          {/* Fine vertical caliper ticks */}
          <div className="pointer-events-none absolute inset-x-0 top-0 bottom-0 flex justify-between px-[1px]">
            {Array.from({ length: 26 }, (_, stepIdx) => {
              const tickVal = (MIN_NAV + stepIdx * 0.01).toFixed(2);
              return (
                <span
                  key={tickVal}
                  className={cn(
                    "w-px self-end",
                    stepIdx % 5 === 0 ? "h-2.5 bg-ink/45" : "h-1.5 bg-ink/20",
                  )}
                />
              );
            })}
          </div>

          {/* Floating live NAV tag pinned above mechanical thumb */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2.5 -translate-x-1/2 bg-ink px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-bone tabular-nums whitespace-nowrap"
            style={{ left: `${Math.min(94, Math.max(6, thumbPct))}%` }}
          >
            ${activeNav.toFixed(4)}
          </span>

          {/* Accessible mechanical range input */}
          <input
            type="range"
            aria-label="Simulate Issuer NAV price from $0.85 to $1.10"
            min={MIN_NAV}
            max={MAX_NAV}
            step={0.0025}
            value={Math.min(MAX_NAV, Math.max(MIN_NAV, activeNav))}
            onChange={(e) => onScrubNav(Number(e.target.value))}
            className="oriel-vernier-range relative z-10 w-full"
          />
        </div>

        {/* Scale tick labels */}
        <div className="flex items-center justify-between font-mono text-[9.5px] text-muted tabular-nums">
          {ticks.map((t) => (
            <span key={t} className={t === 1.0 ? "text-ink font-medium" : undefined}>
              ${t.toFixed(2)}
            </span>
          ))}
        </div>

        {/* Live Collateral vs. Debt Cushion Stacked Visual Bar */}
        {hasOpenLoan && (
          <div className="pt-2.5 border-t border-hairline/80 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
              <span className="text-ink-2">
                DEBT <strong className="text-ink">${formatUnits(debtRaw, { maxFractionDigits: 0 })}</strong>{" "}
                ({debtSharePct.toFixed(1)}% OF COLLATERAL)
              </span>
              <span className={equityRaw === 0n ? "text-oxblood font-medium" : "text-ok font-medium"}>
                EQUITY CUSHION ${formatUnits(equityRaw, { maxFractionDigits: 0 })}
              </span>
            </div>

            <div className="relative h-2.5 w-full bg-paper-2 border border-hairline overflow-visible">
              <div
                className={cn(
                  "h-full transition-[width,background-color] duration-200",
                  debtSharePct >= 90
                    ? "bg-oxblood"
                    : debtSharePct >= 87
                      ? "bg-ochre-text"
                      : "bg-ink",
                )}
                style={{ width: `${debtSharePct}%` }}
              />
              {/* 90% Liquidation pin */}
              <span
                aria-hidden="true"
                title="90% Liquidation threshold"
                className="absolute -top-1 -bottom-1 w-[2px] bg-oxblood"
                style={{ left: "90%" }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 4 Calibrated Real Testnet Beat Snaps */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {BEAT_PRESETS.map((r) => {
          const active = !isScrubbing && activeBeat === r.beat;
          return (
            <button
              key={r.beat}
              type="button"
              onClick={() => onSelectBeat(r.beat)}
              className={cn(
                "flex flex-col items-start gap-0.5 border px-3 py-2 text-left transition-colors cursor-pointer",
                active
                  ? r.tone === "oxblood"
                    ? "border-oxblood bg-oxblood text-bone"
                    : r.tone === "ochre"
                      ? "border-ochre-text bg-ochre text-ink"
                      : "border-ink bg-ink text-bone"
                  : "border-hairline bg-vellum text-ink hover:border-ink/55",
              )}
            >
              <div className="flex w-full items-center justify-between gap-1 font-mono text-[9.5px] uppercase tracking-[0.08em]">
                <span className={active ? "opacity-85" : "text-muted"}>{r.code}</span>
                <span className="font-medium">{r.label}</span>
              </div>
              <div className="flex w-full items-baseline justify-between gap-1 font-mono text-[11.5px] tabular-nums">
                <span>{r.nav}</span>
                <span className={active ? "opacity-90" : "text-ink-2"}>{r.ltv}</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
