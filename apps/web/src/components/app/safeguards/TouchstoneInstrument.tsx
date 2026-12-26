"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../../lib/cn";
import {
  computeTouchstoneScale,
  decodeTouchstoneRefusal,
  formatUnitsDisplay4,
  formatUnitsPlain7,
  priceUnitsToPercent,
  resolveTouchstoneMode,
  TouchstoneReleaseGate,
} from "../../../lib/data/safeguards/logic";
import { TOUCHSTONE_RECORDED } from "../../../lib/data/safeguards/receipts";
import type {
  TouchstoneInput,
  TouchstonePoolWithLimits,
  TouchstoneResult,
  TouchstoneStatus,
} from "../../../lib/data/safeguards/types";
import { ledgerExplorerUrl } from "../../../lib/explorer";
import { formatBps, formatUnits, parseUnits, shortenAddress } from "../../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
  SerialStamp,
  WaxSeal,
} from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowUpRightIcon } from "../../ui/Icons";

export type TouchstoneAnswerState =
  | { kind: "idle" }
  | { kind: "waiting"; submittedSpot: string; poolLabel: "deep" | "thin" }
  | {
      kind: "accepted";
      navPrice: string;
      spotPrice: string;
      deviationBps: number;
      ledger: number;
    }
  | {
      kind: "refused";
      code: number;
      name: string;
      ledger: number;
    }
  | {
      kind: "rate-limited";
      retryAfterSeconds: number;
    }
  | {
      kind: "failed";
      message: string;
    };

export interface TouchstoneInstrumentProps {
  config: TouchstoneStatus | null;
  configLoading?: boolean;
  configError?: string | null;
  onCheckQuote: (request: TouchstoneInput) => Promise<TouchstoneResult>;
  /** Optional initial verdict state for deterministic testing or visual review harnesses. */
  initialAnswer?: TouchstoneAnswerState;
  /** Optional initial selected pool label. */
  initialPoolLabel?: "deep" | "thin";
  /** Optional initial slider spot price (decimal string). */
  initialSpotPrice?: string;
}

const DEFAULT_RECORDED_NAV = TOUCHSTONE_RECORDED.acceptedQuote.navPrice;
const DEFAULT_RECORDED_SPOT = TOUCHSTONE_RECORDED.acceptedQuote.spotPrice;

function formatPoolDepthDisplay(depthStr: string): string {
  const units = parseUnits(depthStr, 7);
  if (units === null) return `${depthStr} USDC`;
  return `${formatUnits(units, { decimals: 7, maxFractionDigits: 0 })} USDC`;
}

function getPoolDepthForRequest(pool: TouchstonePoolWithLimits): string {
  const minUnits = parseUnits(pool.minDepthUsdc, 7);
  if (minUnits === null || minUnits <= 0n) {
    return pool.label === "thin" ? "10000" : "5000000";
  }
  if (pool.label === "thin") {
    const thinUnits = minUnits / 4n > 0n ? minUnits / 4n : 1n;
    return formatUnitsPlain7(thinUnits);
  }
  return formatUnitsPlain7(minUnits * 2n);
}

/**
 * Section 1: Touchstone Price Check Instrument.
 * Opening moment of /app/proof: horizontal engraved price scale with fixed issuer NAV
 * mark and allowed band. Fires POST /api/touchstone strictly on release with one request in flight.
 * When the route is disabled, displays the recorded 2026-12-20 refusals and never computes
 * an answer locally in the browser.
 */
export function TouchstoneInstrument({
  config,
  configLoading = false,
  configError = null,
  onCheckQuote,
  initialAnswer,
  initialPoolLabel,
  initialSpotPrice,
}: TouchstoneInstrumentProps) {
  const modeState = useMemo(
    () => resolveTouchstoneMode(config, configError),
    [config, configError],
  );

  const pools = modeState.kind === "live" ? modeState.pools : [];
  const defaultPool = useMemo(() => {
    if (pools.length === 0) return null;
    if (initialPoolLabel) {
      return pools.find((p) => p.label === initialPoolLabel) ?? pools[0] ?? null;
    }
    return pools.find((p) => p.label === "deep") ?? pools[0] ?? null;
  }, [pools, initialPoolLabel]);

  const [selectedPoolId, setSelectedPoolId] = useState<string>(defaultPool?.id ?? "");
  const activePool = useMemo(() => {
    if (pools.length === 0) return null;
    return pools.find((p) => p.id === selectedPoolId) ?? defaultPool ?? pools[0] ?? null;
  }, [pools, selectedPoolId, defaultPool]);

  const navUnits = modeState.kind === "live" ? modeState.navUnits : DEFAULT_RECORDED_NAV;
  const maxBandBps = activePool?.maxBandBps ?? 100;
  const scale = useMemo(
    () => computeTouchstoneScale(navUnits, maxBandBps),
    [navUnits, maxBandBps],
  );

  const initialSpotUnits = useMemo(() => {
    if (initialSpotPrice) {
      const parsed = parseUnits(initialSpotPrice, 7);
      if (parsed !== null && parsed > 0n) return parsed;
    }
    return modeState.kind === "live" ? navUnits : DEFAULT_RECORDED_SPOT;
  }, [initialSpotPrice, modeState.kind, navUnits]);

  const [draftSpotUnits, setDraftSpotUnits] = useState<bigint>(initialSpotUnits);
  const [answer, setAnswer] = useState<TouchstoneAnswerState>(initialAnswer ?? { kind: "idle" });
  const [rateLimitRemaining, setRateLimitRemaining] = useState<number>(
    initialAnswer?.kind === "rate-limited" ? initialAnswer.retryAfterSeconds : 0,
  );
  const [isDragging, setIsDragging] = useState(false);

  const gateRef = useRef<TouchstoneReleaseGate>(new TouchstoneReleaseGate());
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (defaultPool && !selectedPoolId) {
      setSelectedPoolId(defaultPool.id);
    }
  }, [defaultPool, selectedPoolId]);

  useEffect(() => {
    if (!initialSpotPrice && modeState.kind === "live") {
      setDraftSpotUnits(modeState.navUnits);
    }
  }, [initialSpotPrice, modeState]);

  // Countdown timer when rate-limited
  useEffect(() => {
    if (answer.kind !== "rate-limited") return;
    if (rateLimitRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setRateLimitRemaining((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [answer.kind, rateLimitRemaining]);

  const isWaiting = answer.kind === "waiting";
  const isRateLimitLocked = answer.kind === "rate-limited" && rateLimitRemaining > 0;
  const isLive = modeState.kind === "live";

  const submitCheck = useCallback(
    async (spotUnits: bigint, pool: TouchstonePoolWithLimits | null) => {
      if (!isLive || !pool) return;
      if (isRateLimitLocked) return;

      const spotPriceStr = formatUnitsPlain7(spotUnits);
      const depthUsdc = getPoolDepthForRequest(pool);

      await gateRef.current.run(async () => {
        setAnswer({ kind: "waiting", submittedSpot: spotPriceStr, poolLabel: pool.label });
        const response = await onCheckQuote({
          poolId: pool.id,
          spotPrice: spotPriceStr,
          depthUsdc,
        });

        if (response.kind === "accepted") {
          setAnswer({
            kind: "accepted",
            navPrice: response.navPrice,
            spotPrice: response.spotPrice,
            deviationBps: response.deviationBps,
            ledger: response.ledger,
          });
        } else if (response.kind === "refused") {
          setAnswer({
            kind: "refused",
            code: response.code,
            name: response.name,
            ledger: response.ledger,
          });
        } else if (response.kind === "rate-limited") {
          setRateLimitRemaining(Math.max(1, Math.ceil(response.retryAfterSeconds)));
          setAnswer({
            kind: "rate-limited",
            retryAfterSeconds: response.retryAfterSeconds,
          });
        } else {
          setAnswer({
            kind: "failed",
            message: response.message,
          });
        }
      });
    },
    [isLive, isRateLimitLocked, onCheckQuote],
  );

  const handleReleaseCommit = useCallback(() => {
    setIsDragging(false);
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    void submitCheck(draftSpotUnits, activePool);
  }, [draftSpotUnits, activePool, submitCheck]);

  const handleSliderChange = (rawSliderVal: string) => {
    const nextUnits = BigInt(rawSliderVal);
    dirtyRef.current = true;
    setDraftSpotUnits(nextUnits);
  };

  const handleSliderKeyUp = (key: string) => {
    if (
      key === "ArrowLeft" ||
      key === "ArrowRight" ||
      key === "ArrowUp" ||
      key === "ArrowDown" ||
      key === "PageUp" ||
      key === "PageDown" ||
      key === "Home" ||
      key === "End"
    ) {
      handleReleaseCommit();
    }
  };

  const handlePoolSwitch = (pool: TouchstonePoolWithLimits) => {
    if (!isLive || isWaiting || isRateLimitLocked) return;
    setSelectedPoolId(pool.id);
    dirtyRef.current = false;
    void submitCheck(draftSpotUnits, pool);
  };

  const handleSnapPreset = (targetUnits: bigint) => {
    if (!isLive || isWaiting || isRateLimitLocked) return;
    setDraftSpotUnits(targetUnits);
    dirtyRef.current = false;
    void submitCheck(targetUnits, activePool);
  };

  const stepUnits = useMemo(() => {
    const span = scale.maxUnits - scale.minUnits;
    const raw = span / 240n;
    return raw > 1_000n ? raw : 1_000n;
  }, [scale.maxUnits, scale.minUnits]);

  const markerPercent = priceUnitsToPercent(draftSpotUnits, scale);
  const decodedRefusal =
    answer.kind === "refused" ? decodeTouchstoneRefusal(answer.code, answer.name) : null;

  // Compute live preset targets relative to the server NAV and band
  const presetTargets = useMemo(() => {
    if (!isLive) return [];
    const lowOutside = scale.minUnits + (scale.bandLowUnits - scale.minUnits) / 2n;
    const highOutside = scale.bandHighUnits + (scale.maxUnits - scale.bandHighUnits) / 2n;
    return [
      { label: "Below band", units: lowOutside },
      { label: "At NAV", units: scale.navUnits },
      { label: "Above band", units: highOutside },
    ];
  }, [isLive, scale]);

  return (
    <section id="price-check" aria-labelledby="touchstone-heading">
      <RegistrationFrame
        surface="vellum"
        tickTone={isLive ? "gilt" : "ink"}
        padded={false}
        className="overflow-hidden"
      >
        <MicroTextBorder
          text={`TOUCHSTONE-GUARD . ${TOUCHSTONE_RECORDED.contractId} . DEPTHTOOTHIN #600 . OUTSIDENAVBAND #601 . `}
          className="border-t-0"
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
          {/* LEFT: ENGRAVED HORIZONTAL PRICE INSTRUMENT */}
          <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Top row: section identity + contract link on one crisp hairline metadata row */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-label text-muted">Price check</span>
                  <a
                    href={TOUCHSTONE_RECORDED.contractUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 border border-hairline bg-paper px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.07em] text-ink-2 hover:border-ink hover:text-ink transition-colors"
                  >
                    <span>{shortenAddress(TOUCHSTONE_RECORDED.contractId, 6, 4)}</span>
                    <ArrowUpRightIcon size={11} />
                  </a>
                </div>
                <h2
                  id="touchstone-heading"
                  className="font-display text-[clamp(26px,2.8vw,34px)] leading-[1.06] text-ink"
                >
                  Drag the market price. Watch the contract answer.
                </h2>
              </div>

              {/* Pool selector: Deep pool vs Thin pool */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-label text-muted">Market pool depth</span>
                  {isLive && activePool ? (
                    <span className="font-mono text-[11px] text-muted tabular-nums">
                      Floor {formatPoolDepthDisplay(activePool.minDepthUsdc)} . Band{" "}
                      {formatBps(activePool.maxBandBps)}
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-sim tabular-nums">
                      Recorded proofs ({TOUCHSTONE_RECORDED.capturedDate})
                    </span>
                  )}
                </div>

                {isLive ? (
                  <fieldset className="m-0 p-0 border-0 min-w-0">
                    <legend className="sr-only">Choose market pool depth</legend>
                    <div className="grid grid-cols-2 overflow-hidden border border-hairline divide-x divide-hairline bg-paper [&>button]:-outline-offset-4">
                      {pools.map((pool) => {
                        const selected = activePool?.id === pool.id;
                        const label = pool.label === "deep" ? "Deep pool" : "Thin pool";
                        const sub =
                          pool.label === "deep"
                            ? `Above ${formatPoolDepthDisplay(pool.minDepthUsdc)} floor`
                            : `Below ${formatPoolDepthDisplay(pool.minDepthUsdc)} floor`;
                        return (
                          <button
                            key={pool.id}
                            type="button"
                            aria-pressed={selected}
                            disabled={isWaiting || isRateLimitLocked}
                            onClick={() => handlePoolSwitch(pool)}
                            className={cn(
                              "min-h-[48px] px-3.5 py-2.5 text-left transition-colors duration-[var(--d-press)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
                              selected
                                ? "bg-ink text-bone"
                                : "bg-vellum text-ink hover:bg-paper-2/70",
                            )}
                          >
                            <span className="block font-mono text-[11.5px] font-medium uppercase tracking-[0.07em]">
                              {label}
                            </span>
                            <span
                              className={cn(
                                "mt-0.5 block font-mono text-[10.5px] tabular-nums",
                                selected ? "text-bone-muted" : "text-muted",
                              )}
                            >
                              {sub}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : (
                  <div className="grid grid-cols-2 border border-hairline divide-x divide-hairline bg-paper text-ink-2">
                    <div className="px-3.5 py-2.5">
                      <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.07em] text-ink">
                        Deep pool (recorded)
                      </span>
                      <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
                        {TOUCHSTONE_RECORDED.acceptedQuote.poolDepthDisplay} . Accepted
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5">
                      <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.07em] text-oxblood">
                        Thin pool (recorded)
                      </span>
                      <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
                        Refused with DepthTooThin #600
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Calibrated Horizontal Price Scale */}
              <div className="border border-hairline bg-paper p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <span className="block font-mono-label text-muted">
                      {isLive ? "TEST MARKET PRICE" : "RECORDED MARKET QUOTE"}
                    </span>
                    <div className="mt-1 flex items-baseline gap-2.5">
                      <span className="font-display-num text-[clamp(34px,4.2vw,48px)] leading-none text-ink">
                        ${formatUnitsDisplay4(isLive ? draftSpotUnits : DEFAULT_RECORDED_SPOT)}
                      </span>
                      {isLive && isDragging && (
                        <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-gilt-600">
                          Release to check
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="block font-mono-label text-muted">Issuer NAV (fixed)</span>
                    <span className="mt-1 block font-mono text-[18px] font-medium text-ink tabular-nums">
                      ${formatUnitsDisplay4(navUnits)}
                    </span>
                  </div>
                </div>

                {/* Engraved Scale Track */}
                <div className="space-y-2 pt-2">
                  {/* Fixed NAV callout above track */}
                  <div className="relative h-4 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    <span
                      className="absolute -translate-x-1/2 whitespace-nowrap text-gilt-600 font-medium"
                      style={{ left: `${scale.navPercent}%` }}
                    >
                      NAV ${formatUnitsDisplay4(scale.navUnits)}
                    </span>
                  </div>

                  <div className="relative h-11 flex items-center">
                    {/* Track rail: outside band hatched, allowed band crisp paper/ok tint */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 h-[8px] border border-hairline bg-vellum overflow-hidden"
                    >
                      {isLive ? (
                        <>
                          <div
                            className="absolute inset-y-0 left-0 oriel-hatch-oxblood border-r border-oxblood/35"
                            style={{ width: `${scale.bandLeftPercent}%` }}
                          />
                          <div
                            className="absolute inset-y-0 bg-ok-fill border-x border-ok/45"
                            style={{
                              left: `${scale.bandLeftPercent}%`,
                              width: `${scale.bandWidthPercent}%`,
                            }}
                          />
                          <div
                            className="absolute inset-y-0 right-0 oriel-hatch-oxblood border-l border-oxblood/35"
                            style={{
                              left: `${scale.bandLeftPercent + scale.bandWidthPercent}%`,
                            }}
                          />
                        </>
                      ) : (
                        <div className="absolute inset-0 oriel-hatch-ink" />
                      )}
                    </div>

                    {/* Fixed Issuer NAV vertical hairline mark */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 bottom-0.5 w-[2px] bg-gilt-600 z-10"
                      style={{ left: `${scale.navPercent}%` }}
                    />

                    {/* Recorded static spot pin when disabled */}
                    {!isLive && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1.5 bottom-1.5 w-[14px] -translate-x-1/2 border-[1.5px] border-ink bg-vellum z-10"
                        style={{
                          left: `${priceUnitsToPercent(DEFAULT_RECORDED_SPOT, scale)}%`,
                        }}
                      />
                    )}

                    {/* Interactive slider ONLY when live */}
                    {isLive && (
                      <input
                        type="range"
                        aria-label="Drag market price and release to check against Touchstone contract"
                        aria-valuemin={Number(scale.minUnits)}
                        aria-valuemax={Number(scale.maxUnits)}
                        aria-valuenow={Number(draftSpotUnits)}
                        aria-valuetext={`$${formatUnitsDisplay4(draftSpotUnits)}`}
                        min={scale.minUnits.toString()}
                        max={scale.maxUnits.toString()}
                        step={stepUnits.toString()}
                        value={draftSpotUnits.toString()}
                        disabled={isWaiting || isRateLimitLocked}
                        onPointerDown={() => setIsDragging(true)}
                        onPointerUp={handleReleaseCommit}
                        onTouchEnd={handleReleaseCommit}
                        onKeyUp={(e) => handleSliderKeyUp(e.key)}
                        onBlur={() => {
                          if (dirtyRef.current) handleReleaseCommit();
                        }}
                        onChange={(e) => handleSliderChange(e.target.value)}
                        className="oriel-vernier-range relative z-20 w-full h-11 disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                    )}
                  </div>

                  {/* Scale labels */}
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-muted tabular-nums">
                    {isLive ? (
                      <>
                        <span>${formatUnitsDisplay4(scale.minUnits)}</span>
                        <span className="text-ok">
                          Band ${formatUnitsDisplay4(scale.bandLowUnits)} to $
                          {formatUnitsDisplay4(scale.bandHighUnits)}
                        </span>
                        <span>${formatUnitsDisplay4(scale.maxUnits)}</span>
                      </>
                    ) : (
                      <>
                        <span>Below band (#601)</span>
                        <span className="text-ink-2">
                          Recorded quote {TOUCHSTONE_RECORDED.acceptedQuote.spotDisplay} (+
                          {formatBps(TOUCHSTONE_RECORDED.acceptedQuote.deviationBps)})
                        </span>
                        <span>Above band (#601)</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Live quick presets + explicit check trigger for keyboard/assistive users */}
                {isLive ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {presetTargets.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={isWaiting || isRateLimitLocked}
                          onClick={() => handleSnapPreset(preset.units)}
                          className="min-h-9 border border-hairline bg-vellum px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-2 hover:border-ink hover:text-ink transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      loading={isWaiting}
                      disabled={isRateLimitLocked}
                      onClick={() => void submitCheck(draftSpotUnits, activePool)}
                    >
                      Check price
                    </Button>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-muted">
                    <span>
                      {configLoading
                        ? "Checking live Touchstone route..."
                        : modeState.reason}
                    </span>
                    <span className="uppercase tracking-[0.07em] text-sim">
                      Slider locked (recorded)
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Quiet honesty line required by brief */}
            <p className="text-[12.5px] leading-relaxed text-muted border-t border-hairline pt-3.5">
              The market price is our test data, the refusal is real, and this check does not price
              Oriel loans yet.
            </p>
          </div>

          {/* RIGHT: HERO CONTRACT ANSWER */}
          <div
            aria-live="polite"
            className="lg:col-span-5 relative overflow-hidden bg-vellum p-5 sm:p-7 flex flex-col justify-between gap-5"
          >
            <GuillocheRosette
              size={280}
              tone="ink"
              className="pointer-events-none absolute -right-14 -bottom-14 opacity-[0.05]"
            />

            {!isLive ? (
              /* RECORDED MODE: Two recorded refusals + recorded signed quote, clearly dated */
              <div className="relative z-10 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <WaxSeal label="Recorded receipts" tone="sim" size="sm" />
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted tabular-nums">
                    Captured {TOUCHSTONE_RECORDED.capturedDate}
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-[28px] leading-[1.08] text-ink">
                    Two recorded contract refusals
                  </h3>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">
                    Live quote simulation is currently disabled on this server. Below are the
                    verified testnet refusals recorded on {TOUCHSTONE_RECORDED.capturedDate}, never
                    computed in your browser.
                  </p>
                </div>

                <div className="divide-y divide-hairline border-y border-hairline">
                  {TOUCHSTONE_RECORDED.refusals.map((refusal) => (
                    <div key={refusal.code} className="py-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <WaxSeal
                          label="Refused by contract"
                          code={`${refusal.name} #${refusal.code}`}
                          tone="oxblood"
                          size="sm"
                        />
                        <span className="font-mono text-[10.5px] text-muted tabular-nums">
                          {refusal.date}
                        </span>
                      </div>
                      <p className="text-[13px] leading-relaxed text-ink-2">{refusal.rulePlain}</p>
                      <div className="flex flex-wrap items-center gap-4 font-mono text-[10.5px] uppercase tracking-[0.07em]">
                        <a
                          href={refusal.contractUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-ink underline underline-offset-4 hover:text-gilt-600"
                        >
                          <span>Contract</span>
                          <ArrowUpRightIcon size={11} />
                        </a>
                        <a
                          href={refusal.deployTxUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 text-muted hover:text-ink"
                        >
                          <span>Deploy tx</span>
                          <ArrowUpRightIcon size={11} />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Recorded accepted signed quote */}
                <div className="bg-paper border border-hairline p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <WaxSeal label="Accepted (recorded)" tone="ok" size="sm" />
                    <SerialStamp
                      serial="SIGNED QUOTE"
                      ledger={TOUCHSTONE_RECORDED.acceptedQuote.ledger}
                      href={TOUCHSTONE_RECORDED.acceptedQuote.txUrl}
                    />
                  </div>
                  <p className="font-mono text-[11.5px] text-ink-2 tabular-nums">
                    NAV {TOUCHSTONE_RECORDED.acceptedQuote.navDisplay} . Spot{" "}
                    {TOUCHSTONE_RECORDED.acceptedQuote.spotDisplay} (+
                    {formatBps(TOUCHSTONE_RECORDED.acceptedQuote.deviationBps)}) . Depth{" "}
                    {TOUCHSTONE_RECORDED.acceptedQuote.poolDepthDisplay}
                  </p>
                </div>
              </div>
            ) : answer.kind === "waiting" ? (
              /* LIVE: WAITING */
              <div className="relative z-10 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <span className="font-mono-label text-gilt-600">Simulating on testnet</span>
                  <h3 className="font-display text-[32px] leading-[1.06] text-ink">
                    Asking touchstone-guard...
                  </h3>
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    Signing the test quote on the server and running a read-only simulation on
                    Stellar testnet. No transaction is submitted.
                  </p>
                </div>

                <dl className="divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Submitted price</dt>
                    <dd className="text-ink">${answer.submittedSpot}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Pool choice</dt>
                    <dd className="text-ink capitalize">{answer.poolLabel} pool</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">In flight</dt>
                    <dd className="inline-flex items-center gap-1 text-gilt-600">
                      <span className="size-1.5 rounded-full bg-current animate-loading-dot" />
                      <span
                        className="size-1.5 rounded-full bg-current animate-loading-dot"
                        style={{ animationDelay: "150ms" }}
                      />
                      <span
                        className="size-1.5 rounded-full bg-current animate-loading-dot"
                        style={{ animationDelay: "300ms" }}
                      />
                    </dd>
                  </div>
                </dl>
              </div>
            ) : answer.kind === "accepted" ? (
              /* LIVE: ACCEPTED */
              <div className="relative z-10 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <WaxSeal label="Accepted" tone="ok" size="md" />
                    <SerialStamp
                      serial="TOUCHSTONE"
                      ledger={answer.ledger}
                      href={ledgerExplorerUrl(answer.ledger)}
                    />
                  </div>
                  <h3 className="font-display text-[clamp(30px,3.2vw,38px)] leading-[1.04] text-ink">
                    Accepted
                  </h3>
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    Pool depth meets the floor and the market price sits inside the allowed band
                    around the issuer NAV.
                  </p>
                </div>

                <dl className="divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Deviation from NAV</dt>
                    <dd className="text-ok font-medium">{formatBps(answer.deviationBps)}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Market price</dt>
                    <dd className="text-ink">${answer.spotPrice}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Issuer NAV</dt>
                    <dd className="text-ink">${answer.navPrice}</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Simulated ledger</dt>
                    <dd>
                      <a
                        href={ledgerExplorerUrl(answer.ledger)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-ink underline underline-offset-4 hover:text-gilt-600"
                      >
                        <span>{answer.ledger}</span>
                        <ArrowUpRightIcon size={11} />
                      </a>
                    </dd>
                  </div>
                </dl>
              </div>
            ) : answer.kind === "refused" && decodedRefusal ? (
              /* LIVE: REFUSED BY CONTRACT */
              <div className="relative z-10 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <WaxSeal
                      label="Refused by contract"
                      code={`${decodedRefusal.name} #${decodedRefusal.code}`}
                      tone="oxblood"
                      size="md"
                    />
                    <SerialStamp
                      serial="TOUCHSTONE"
                      ledger={answer.ledger}
                      href={ledgerExplorerUrl(answer.ledger)}
                    />
                  </div>
                  <h3 className="font-display text-[clamp(30px,3.2vw,38px)] leading-[1.04] text-ink">
                    Refused by contract
                  </h3>
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    {decodedRefusal.plainRule}
                  </p>
                </div>

                <dl className="divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Enforced rule</dt>
                    <dd className="text-oxblood font-medium">
                      {decodedRefusal.name} (#{decodedRefusal.code})
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Contract</dt>
                    <dd className="text-ink">touchstone-guard</dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="uppercase tracking-[0.07em] text-muted">Simulated ledger</dt>
                    <dd>
                      <a
                        href={ledgerExplorerUrl(answer.ledger)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-ink underline underline-offset-4 hover:text-gilt-600"
                      >
                        <span>{answer.ledger}</span>
                        <ArrowUpRightIcon size={11} />
                      </a>
                    </dd>
                  </div>
                </dl>
              </div>
            ) : answer.kind === "rate-limited" ? (
              /* LIVE: RATE LIMITED */
              <div className="relative z-10 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <WaxSeal label="Rate limited" tone="ochre" size="md" />
                  <h3 className="font-display text-[30px] leading-[1.06] text-ink">
                    Wait before checking again
                  </h3>
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    {rateLimitRemaining > 0
                      ? `Too many quote checks in a short window. Try again in ${rateLimitRemaining}s.`
                      : "The pause has ended. You can check another price now."}
                  </p>
                </div>

                <div>
                  <Button
                    variant="secondary"
                    size="md"
                    disabled={rateLimitRemaining > 0}
                    onClick={() => void submitCheck(draftSpotUnits, activePool)}
                  >
                    {rateLimitRemaining > 0 ? `Retry in ${rateLimitRemaining}s` : "Check price now"}
                  </Button>
                </div>
              </div>
            ) : answer.kind === "failed" ? (
              /* LIVE: FAILED */
              <div className="relative z-10 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <WaxSeal label="Check failed" tone="ochre" size="md" />
                  <h3 className="font-display text-[30px] leading-[1.06] text-ink">
                    Could not reach contract
                  </h3>
                  <p className="text-[14px] leading-relaxed text-ink-2">{answer.message}</p>
                </div>

                <div>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => void submitCheck(draftSpotUnits, activePool)}
                  >
                    Try again
                  </Button>
                </div>
              </div>
            ) : (
              /* LIVE: IDLE */
              <div className="relative z-10 flex-1 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <span className="font-mono-label text-muted">Contract answer</span>
                  <h3 className="font-display text-[30px] leading-[1.08] text-ink">
                    Move the price and release.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    Try dragging outside the allowed band or switching to the thin pool. On release,
                    the server signs your test quote and simulates{" "}
                    <code className="font-mono text-[12.5px] text-ink">check_signed_quote</code> on
                    Stellar testnet.
                  </p>
                </div>

                <dl className="divide-y divide-hairline border-y border-hairline font-mono text-[11px] tabular-nums">
                  <div className="flex items-center justify-between py-2">
                    <dt className="uppercase tracking-[0.07em] text-muted">Refusal order</dt>
                    <dd className="text-ink-2">Stale #602 -&gt; Thin #600 -&gt; Band #601</dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="uppercase tracking-[0.07em] text-muted">Wallet required</dt>
                    <dd className="text-ink-2">None (read-only simulation)</dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Marker indicator for assistive clarity */}
            <div className="relative z-10 hidden" data-marker-pct={markerPercent.toFixed(2)} />
          </div>
        </div>
      </RegistrationFrame>
    </section>
  );
}
