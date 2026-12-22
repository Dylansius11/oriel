"use client";

import { projectProtection } from "@oriel/sdk/autopilot";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../../../lib/cn";
import {
  computeSimulatorNavBounds,
  DEFAULT_PROTECT_WARNING_BPS,
  formatShortUsdc,
  PROTECT_LIQUIDATION_BPS,
  summarizeProtectSimulation,
  USDC_UNIT,
} from "../../../lib/data/autopilot/protect-logic";
import { formatBps, formatNav, formatShares, formatUsdc } from "../../../lib/format";
import { MicroTextBorder, RegistrationFrame, WaxSeal } from "../../engraving";

export interface ProtectSimulatorProps {
  /** Real Oriel account shares (or projected collateral shares from Borrow) */
  shares: bigint;
  /** Real open loan debt (or projected debt from Borrow) */
  debt: bigint;
  /** Live anchored NAV (7 decimals) */
  anchoredNav: bigint;
  /** Active buffer driving the simulation (synced with Arming form or armed policy) */
  buffer: bigint;
  /** Per-call rescue limit driving the simulation */
  perCall: bigint;
  /** Daily rescue limit driving the simulation */
  dailyCap: bigint;
  /** Owner warning threshold in bps (market uses max(warningBps, 8700)) */
  warningBps: number;
  /** True when projecting from Borrow or default draft because no loan is open yet */
  isProjection: boolean;
  /** Context label when projecting (e.g. "From your Borrow draft" or "Sample 75% LTV projection") */
  projectionSourceLabel?: string;
  /** True when Protect is armed on-chain and user can optionally preview another buffer */
  armedBuffer?: bigint | null;
  /** Callback when user adjusts buffer via simulator chips (syncs arming form when unarmed) */
  onSelectBuffer?: (nextBuffer: bigint) => void;
  /** Optional initial slider NAV (used for preview states at healthy/warning/foreclosure prices) */
  initialNavOverride?: bigint | null;
}

const SCALE_MAX_PCT = 100;

function formatLtvDisplay(bps: number): string {
  if (bps >= 99999) return ">999%";
  return `${(bps / 100).toFixed(2)}%`;
}

/**
 * Protect Simulator (Wave 2 centrepiece):
 * Lets anyone drag today's NAV downward and watch "Without Protect" cross the fixed
 * foreclosure line while "With Protect" steps in and survives (or plainly shows when
 * Protect runs out). All math comes directly from @oriel/sdk/autopilot projectProtection.
 */
export function ProtectSimulator({
  shares,
  debt,
  anchoredNav,
  buffer,
  perCall,
  dailyCap,
  warningBps,
  isProjection,
  projectionSourceLabel,
  armedBuffer = null,
  onSelectBuffer,
  initialNavOverride = null,
}: ProtectSimulatorProps) {
  const safeAnchoredNav = anchoredNav > 0n ? anchoredNav : 10_000_000n;
  const effectiveWarningBps = Math.max(warningBps || DEFAULT_PROTECT_WARNING_BPS, DEFAULT_PROTECT_WARNING_BPS);

  const bounds = useMemo(
    () =>
      computeSimulatorNavBounds({
        anchoredNav: safeAnchoredNav,
        shares,
        debt,
        buffer,
        perCall,
        dailyCap,
        warningBps: effectiveWarningBps,
        liquidationBps: PROTECT_LIQUIDATION_BPS,
      }),
    [buffer, dailyCap, debt, effectiveWarningBps, perCall, safeAnchoredNav, shares],
  );

  // Default to the survival preset only when explicitly overridden; otherwise start at Today's NAV
  const [selectedNav, setSelectedNav] = useState<bigint>(
    () => initialNavOverride ?? safeAnchoredNav,
  );
  const [userDragged, setUserDragged] = useState(Boolean(initialNavOverride));

  useEffect(() => {
    if (initialNavOverride !== null) {
      setSelectedNav(initialNavOverride);
      setUserDragged(true);
      return;
    }
    if (!userDragged) {
      setSelectedNav(safeAnchoredNav);
    }
  }, [initialNavOverride, safeAnchoredNav, userDragged]);

  // Clamp selectedNav into bounds if loan or buffer shifts bounds dramatically
  const activeNav = useMemo(() => {
    if (selectedNav > bounds.maxNav) return bounds.maxNav;
    if (selectedNav < bounds.minNav) return bounds.minNav;
    return selectedNav;
  }, [bounds.maxNav, bounds.minNav, selectedNav]);

  const projection = useMemo(
    () =>
      projectProtection({
        shares,
        debt,
        nav: activeNav,
        warningBps: effectiveWarningBps,
        liquidationBps: PROTECT_LIQUIDATION_BPS,
        buffer,
        perCall,
        dailyCap,
      }),
    [activeNav, buffer, dailyCap, debt, effectiveWarningBps, perCall, shares],
  );

  // Anchor LTV at today's NAV determines a fixed bar floor so the foreclosure line never jumps while dragging
  const todayLtvPct = useMemo(() => {
    if (shares <= 0n || debt <= 0n || safeAnchoredNav <= 0n) return 75;
    const todayProj = projectProtection({
      shares,
      debt,
      nav: safeAnchoredNav,
      warningBps: effectiveWarningBps,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
      buffer: 0n,
      perCall: 0n,
      dailyCap: 0n,
    });
    return todayProj.ltvWithoutBps / 100;
  }, [debt, effectiveWarningBps, safeAnchoredNav, shares]);

  const scaleMinPct = todayLtvPct < 48 ? 0 : 45;
  const scaleSpan = SCALE_MAX_PCT - scaleMinPct;
  const toBarPct = (ltvPct: number) =>
    Math.min(100, Math.max(0, ((ltvPct - scaleMinPct) / scaleSpan) * 100));

  const warningLinePct = toBarPct(effectiveWarningBps / 100);
  const foreclosureLinePct = toBarPct(PROTECT_LIQUIDATION_BPS / 100);

  const withoutLtvPct = projection.ltvWithoutBps / 100;
  const withLtvPct = projection.ltvWithBps / 100;
  const withoutBarPct = toBarPct(withoutLtvPct);
  const withBarPct = toBarPct(withLtvPct);

  const summary = useMemo(
    () =>
      summarizeProtectSimulation({
        nav: activeNav,
        debt,
        buffer,
        projection,
        warningBps: effectiveWarningBps,
        liquidationBps: PROTECT_LIQUIDATION_BPS,
      }),
    [activeNav, buffer, debt, effectiveWarningBps, projection],
  );

  const navDropPct =
    safeAnchoredNav > 0n
      ? ((Number(activeNav) - Number(safeAnchoredNav)) / Number(safeAnchoredNav)) * 100
      : 0;

  const navSpan = Number(bounds.maxNav - bounds.minNav);
  const toTrackPct = (nav: bigint) => {
    if (navSpan <= 0) return 100;
    const raw = (Number(nav - bounds.minNav) / navSpan) * 100;
    return Math.min(100, Math.max(0, raw));
  };

  const quickBuffers = useMemo(() => {
    // Scale quick buffer test chips sensibly to the loan debt size
    const base =
      debt >= 500_000n * USDC_UNIT
        ? [0n, 20_000n * USDC_UNIT, 40_000n * USDC_UNIT, 60_000n * USDC_UNIT]
        : [0n, 2_000n * USDC_UNIT, 4_000n * USDC_UNIT, 6_000n * USDC_UNIT];
    if (armedBuffer && armedBuffer > 0n && !base.includes(armedBuffer)) {
      return [...base, armedBuffer].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    }
    return base;
  }, [armedBuffer, debt]);

  const isPreviewingDifferentBuffer =
    armedBuffer !== null && armedBuffer !== buffer;

  return (
    <RegistrationFrame surface="vellum" padded={false} className="overflow-hidden">
      <MicroTextBorder
        text={`ORIEL PROTECT SIMULATOR . WARNING ${formatBps(effectiveWarningBps)} . FORECLOSURE 90.00% . BUFFER ${formatShortUsdc(buffer)} . CONTRACT MATH . `}
        className="border-t-0"
      />

      <div className="p-5 sm:p-6 space-y-6">
        {/* 1. Narrative Headline + Selected NAV Readout */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-[60ch]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-label text-gilt-600">
                PROTECT SIMULATOR · AUTOMATIC RESCUE
              </span>
              {isProjection && (
                <span className="border border-hairline bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-2">
                  {projectionSourceLabel ?? "Projection · no open loan"}
                </span>
              )}
            </div>
            <h3 className="font-display text-[clamp(24px,2.8vw,34px)] leading-[1.08] tracking-[-0.02em] text-ink">
              {summary.headline}
            </h3>
            <p className="text-[14px] leading-relaxed text-ink-2">{summary.subline}</p>
          </div>

          <div className="shrink-0 border border-hairline bg-paper px-4 py-3 min-w-[168px]">
            <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              Simulated NAV
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
              <span className="font-display-num text-[28px] leading-none text-ink">
                ${formatNav(activeNav)}
              </span>
              <span
                className={cn(
                  "font-mono text-[11px] font-medium",
                  navDropPct < -0.05 ? "text-oxblood" : "text-muted",
                )}
              >
                {navDropPct < -0.05 ? `${navDropPct.toFixed(1)}%` : "Today"}
              </span>
            </div>
          </div>
        </div>

        {/* 2. Twin Comparison Gauge: Without Protect vs With Protect against FIXED Foreclosure Line */}
        <div className="border border-hairline bg-paper p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
            <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink">
              Same price drop · two outcomes
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10.5px] text-muted tabular-nums">
              <span>{formatShares(shares, 0)} test ORSH</span>
              <span>·</span>
              <span>{formatUsdc(debt, 0)} debt</span>
            </div>
          </div>

          {/* Track 1 Metadata (clean above bar stage; never crossed by vertical lines) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink">
                Without Protect
              </span>
              <WaxSeal
                label={summary.withoutStatus.label}
                tone={summary.withoutStatus.tone}
                size="sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px] tabular-nums">
              <span className="text-muted">
                Foreclosed at{" "}
                <strong className="text-ink">
                  {projection.liquidationNavWithout > 0n
                    ? `$${formatNav(projection.liquidationNavWithout)}`
                    : "None"}
                </strong>
              </span>
              <span
                className={cn(
                  "font-medium",
                  summary.withoutForeclosed ? "text-oxblood" : "text-ink",
                )}
              >
                {formatLtvDisplay(projection.ltvWithoutBps)} LTV
              </span>
            </div>
          </div>

          {/* Dedicated Twin-Bar Stage: fixed vertical lines slice ONLY the bars, zero text collisions */}
          <div className="relative pt-7 pb-1 space-y-2.5">
            {/* Fixed Warning Vertical Rule (87%, label right-aligned left of line so it never collides with Foreclosure) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 z-10 border-l border-dashed border-ochre-text/75"
              style={{ left: `${warningLinePct}%` }}
            >
              <span className="absolute top-0.5 right-0 -translate-x-1.5 whitespace-nowrap font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] text-ochre-text">
                {Math.round(effectiveWarningBps / 100)}%
              </span>
            </div>

            {/* Fixed Foreclosure Vertical Rule (90%) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] bg-oxblood"
              style={{ left: `${foreclosureLinePct}%` }}
            >
              <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap bg-oxblood px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-bone">
                Foreclosure
              </span>
            </div>

            {/* BAR A: WITHOUT PROTECT */}
            <div
              className="relative h-8 w-full border border-hairline bg-vellum overflow-hidden"
              role="img"
              aria-label={`Without Protect: ${summary.withoutStatus.label}, ${formatLtvDisplay(projection.ltvWithoutBps)} LTV`}
            >
              <div
                className={cn(
                  "@container h-full flex items-center px-2.5 overflow-hidden transition-[width,background-color] duration-[var(--d-fast)]",
                  summary.withoutForeclosed
                    ? "bg-oxblood"
                    : projection.ltvWithoutBps >= effectiveWarningBps
                      ? "bg-ochre-text"
                      : "bg-ink",
                )}
                style={{ width: `${withoutBarPct}%` }}
              >
                {withoutBarPct >= 34 && (
                  <span className="whitespace-nowrap font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-bone">
                    <span className="@[12rem]:hidden">
                      {summary.withoutForeclosed ? "Crossed line" : "Without"}
                    </span>
                    <span className="hidden @[12rem]:inline">
                      {summary.withoutForeclosed ? "Crossed foreclosure line" : "Without Protect"}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* BAR B: WITH PROTECT */}
            <div
              className="relative h-8 w-full border border-hairline bg-vellum overflow-hidden"
              role="img"
              aria-label={`With Protect: ${summary.withStatus.label}, ${formatLtvDisplay(projection.ltvWithBps)} LTV`}
            >
              {/* Ghost comparison shadow showing how much exposure Protect trimmed */}
              {withoutBarPct > withBarPct && (
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 bg-ok-fill/85 border-r border-dashed border-ok/65"
                  style={{
                    left: `${withBarPct}%`,
                    width: `${Math.max(0, withoutBarPct - withBarPct)}%`,
                  }}
                />
              )}
              <div
                className={cn(
                  "@container relative z-[1] h-full flex items-center px-2.5 overflow-hidden transition-[width,background-color] duration-[var(--d-fast)]",
                  summary.withForeclosed
                    ? "bg-oxblood"
                    : summary.totalSpent > 0n
                      ? "bg-ok"
                      : "bg-gilt-600",
                )}
                style={{ width: `${withBarPct}%` }}
              >
                {withBarPct >= 34 && (
                  <span className="whitespace-nowrap font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-bone">
                    <span className="@[12rem]:hidden">
                      {summary.verdict === "saved"
                        ? "Stays safe"
                        : summary.withForeclosed
                          ? "Past limit"
                          : "Protected"}
                    </span>
                    <span className="hidden @[12rem]:inline">
                      {summary.verdict === "saved"
                        ? "Stays inside safety line"
                        : summary.withForeclosed
                          ? "Past Protect limit"
                          : "With Protect"}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Track 2 Metadata (clean below bar stage; never crossed by vertical lines) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink">
                With Protect
              </span>
              <WaxSeal
                label={summary.withStatus.label}
                tone={summary.withStatus.tone}
                size="sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px] tabular-nums">
              <span className="text-muted">
                Foreclosed at{" "}
                <strong className="text-ink">
                  {projection.liquidationNavWith > 0n
                    ? `$${formatNav(projection.liquidationNavWith)}`
                    : debt > 0n
                      ? "Cleared"
                      : "None"}
                </strong>
              </span>
              <span
                className={cn(
                  "font-medium",
                  summary.withForeclosed
                    ? "text-oxblood"
                    : summary.totalSpent > 0n
                      ? "text-ok"
                      : "text-ink",
                )}
              >
                {formatLtvDisplay(projection.ltvWithBps)} LTV
              </span>
            </div>
          </div>
        </div>

        {/* 3. Draggable NAV Price Track (Today's NAV downward) */}
        <div className="border border-hairline bg-paper p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="protect-nav-slider"
              className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink"
            >
              Drag NAV downward from today
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {bounds.presets.map((preset) => {
                const isSelected = activeNav === preset.nav;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setUserDragged(true);
                      setSelectedNav(preset.nav);
                    }}
                    className={cn(
                      "rounded-[var(--r-xs)] border px-2.5 py-1 font-mono text-[10.5px] transition-colors cursor-pointer",
                      isSelected
                        ? "border-ink bg-ink text-bone"
                        : "border-hairline bg-vellum text-ink hover:border-ink",
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative pt-2 pb-1">
            {/* Visual rail with engraved event ticks */}
            <div className="relative h-2 w-full bg-hairline">
              {/* Filled track from activeNav to today (shows magnitude of price drop) */}
              <div
                aria-hidden="true"
                className="absolute inset-y-0 bg-gilt-600/80"
                style={{
                  left: `${toTrackPct(activeNav)}%`,
                  right: "0%",
                }}
              />

              {/* Tick: Protect first rescues */}
              {projection.rescueNav !== null &&
                projection.rescueNav >= bounds.minNav &&
                projection.rescueNav <= bounds.maxNav && (
                  <span
                    aria-hidden="true"
                    title={`Protect first acts at $${formatNav(projection.rescueNav)}`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-[2px] bg-ochre-text"
                    style={{ left: `${toTrackPct(projection.rescueNav)}%` }}
                  />
                )}

              {/* Tick: Unprotected foreclosure */}
              {projection.liquidationNavWithout >= bounds.minNav &&
                projection.liquidationNavWithout <= bounds.maxNav && (
                  <span
                    aria-hidden="true"
                    title={`Without Protect foreclosed at $${formatNav(projection.liquidationNavWithout)}`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-5 w-[2px] bg-oxblood"
                    style={{ left: `${toTrackPct(projection.liquidationNavWithout)}%` }}
                  />
                )}

              {/* Tick: Protected foreclosure */}
              {projection.liquidationNavWith > 0n &&
                projection.liquidationNavWith >= bounds.minNav &&
                projection.liquidationNavWith <= bounds.maxNav && (
                  <span
                    aria-hidden="true"
                    title={`With Protect foreclosed at $${formatNav(projection.liquidationNavWith)}`}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-5 w-[2px] bg-ok"
                    style={{ left: `${toTrackPct(projection.liquidationNavWith)}%` }}
                  />
                )}
            </div>

            <input
              id="protect-nav-slider"
              type="range"
              min={Number(bounds.minNav)}
              max={Number(bounds.maxNav)}
              step={5_000}
              value={Number(activeNav)}
              aria-label="Simulated fund share NAV price"
              aria-valuetext={`$${formatNav(activeNav)}, Without Protect ${summary.withoutStatus.label} at ${formatLtvDisplay(projection.ltvWithoutBps)}, With Protect ${summary.withStatus.label} at ${formatLtvDisplay(projection.ltvWithBps)}`}
              onChange={(e) => {
                setUserDragged(true);
                setSelectedNav(BigInt(Math.round(Number(e.target.value))));
              }}
              className="mt-2 h-8 w-full cursor-ew-resize accent-ink touch-pan-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-muted tabular-nums">
            <span>${formatNav(bounds.minNav)}</span>
            <div className="flex flex-wrap items-center gap-3">
              {projection.rescueNav !== null && (
                <span>
                  Protect acts <strong className="text-ochre-text">${formatNav(projection.rescueNav)}</strong>
                </span>
              )}
              {projection.liquidationNavWithout > 0n && (
                <span>
                  No Protect <strong className="text-oxblood">${formatNav(projection.liquidationNavWithout)}</strong>
                </span>
              )}
              {projection.liquidationNavWith > 0n && (
                <span>
                  With Protect <strong className="text-ok">${formatNav(projection.liquidationNavWith)}</strong>
                </span>
              )}
            </div>
            <span>Today ${formatNav(bounds.maxNav)}</span>
          </div>
        </div>

        {/* 4. Instant Buffer Selector + Rescue Step Ledger */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Quick Buffer Switcher (immediately updates both tracks) */}
          {onSelectBuffer && (
            <div className="lg:col-span-5 border border-hairline bg-paper p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  Simulated Protect buffer
                </span>
                {isPreviewingDifferentBuffer && armedBuffer !== null && (
                  <button
                    type="button"
                    onClick={() => onSelectBuffer(armedBuffer)}
                    className="font-mono text-[10px] uppercase tracking-[0.07em] text-ink underline underline-offset-4 hover:text-gilt-600 cursor-pointer"
                  >
                    Reset to armed ({formatShortUsdc(armedBuffer)})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {quickBuffers.map((candidate) => {
                  const active = candidate === buffer;
                  return (
                    <button
                      key={candidate.toString()}
                      type="button"
                      onClick={() => onSelectBuffer(candidate)}
                      className={cn(
                        "rounded-[var(--r-xs)] border px-2.5 py-1 font-mono text-[11px] tabular-nums transition-colors cursor-pointer",
                        active
                          ? "border-ink bg-ink text-bone"
                          : "border-hairline bg-vellum text-ink hover:border-ink",
                      )}
                    >
                      {formatShortUsdc(candidate)}
                    </button>
                  );
                })}
              </div>
              <p className="font-mono text-[10.5px] text-muted leading-snug">
                {armedBuffer !== null
                  ? isPreviewingDifferentBuffer
                    ? `Previewing ${formatShortUsdc(buffer)}. Your on-chain buffer is ${formatShortUsdc(armedBuffer)}.`
                    : `Synced to your armed buffer (${formatShortUsdc(armedBuffer)}). Tap any chip to test another size.`
                  : "Synced with the arming form below. Changing the buffer updates both readings immediately."}
              </p>
            </div>
          )}

          {/* Step-by-step USDC spend */}
          <div
            className={cn(
              "border border-hairline bg-paper p-4 space-y-2.5",
              onSelectBuffer ? "lg:col-span-7" : "lg:col-span-12",
            )}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                Projected rescues down to ${formatNav(activeNav)}
              </span>
              <span className="font-mono text-[11px] text-ink tabular-nums">
                Spent <strong>{formatUsdc(summary.totalSpent, 2)}</strong> · Left{" "}
                <strong>{formatUsdc(summary.bufferRemaining, 2)}</strong>
              </span>
            </div>

            {projection.steps.length > 0 ? (
              <ol className="divide-y divide-hairline border border-hairline bg-vellum">
                {projection.steps.map((step, idx) => (
                  <li
                    key={`${step.nav.toString()}-${step.paid.toString()}-${step.ltvAfterBps}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 font-mono text-[11.5px] tabular-nums"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-[10px] text-muted">0{idx + 1}</span>
                      <span className="text-ink">
                        At <strong>${formatNav(step.nav)}</strong>
                      </span>
                    </div>
                    <span className="text-ok font-medium">
                      Spends {formatUsdc(step.paid, 2)}
                    </span>
                    <span className="text-muted">
                      {formatLtvDisplay(step.ltvBeforeBps)} →{" "}
                      <strong className="text-ink">{formatLtvDisplay(step.ltvAfterBps)}</strong>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="font-mono text-[11px] text-ink-2">
                {buffer <= 0n
                  ? "With a $0 buffer, Protect cannot spend USDC at any price."
                  : projection.rescueNav !== null
                    ? `No rescue needed down to $${formatNav(activeNav)}. First rescue triggers at $${formatNav(projection.rescueNav)}.`
                    : "No rescue step applies for the current debt and buffer."}
              </p>
            )}
          </div>
        </div>

        {/* 5. Plain Honesty Footer */}
        <p className="font-mono text-[10.5px] leading-relaxed text-muted">
          Projection from contract math assuming continuous price steps and available daily budget.
          Protect does not make a loan safe against sharp price gaps and cannot guarantee a helper
          bot is online.
        </p>
      </div>
    </RegistrationFrame>
  );
}
