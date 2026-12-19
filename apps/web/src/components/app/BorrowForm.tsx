"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import {
  useDevStateParam,
  useOrielManifest,
  useOrielNav,
  useOrielPool,
  useOrielScenario,
} from "../../lib/data/hooks";
import { txExplorerUrl } from "../../lib/explorer";
import {
  computeLiquidationNav,
  computeLtvBps,
  computeMaxBorrow,
  formatBps,
  formatNav,
  formatShares,
  formatUnits,
  formatUsdc,
  parseUnits,
  shortenAddress,
} from "../../lib/format";
import { GuillocheRosette, MicroTextBorder, SerialStamp, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowRightIcon } from "../ui/Icons";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";

const COLLATERAL_SHARES = 12_000_000_000_000n; // 1,200,000 ORSH (7 decimals)
const MAX_LTV_BPS = 8500;
const WARN_LTV_BPS = 8700;
const LIQ_LTV_BPS = 9000;
const ORIG_FEE_BPS = 25;

type BorrowStep = "idle" | "review" | "building" | "signing" | "submitted" | "confirmed";

export interface BorrowFormProps {
  manifest: ArtManifest;
}

/**
 * Institutional Borrow Desk (/app/borrow):
 * Full-bleed edge-to-edge hairline workstation with 4-metric KPI strip, ledger-line draw input,
 * quick LTV target presets, engraved 85/87/90 gilt slider with snap lock, exact CAP-71
 * authorization preview, and sticky live Astrolabe risk preview rail.
 */
export function BorrowForm({ manifest: _manifest }: BorrowFormProps) {
  const router = useRouter();
  const devState = useDevStateParam();
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { activeBeat, setActiveBeat, openConsole } = useAppSession();
  const { data: navData } = useOrielNav(activeBeat);
  const { data: poolData } = useOrielPool(activeBeat);
  const { push } = useToast();

  const navPrice = navData?.price ?? 10_000_000n;
  const isNavStale = devState === "stale-nav" || Boolean(navData?.stale);
  const collateralUsd = (COLLATERAL_SHARES * navPrice) / 10_000_000n;

  const maxBorrow = useMemo(
    () => computeMaxBorrow(COLLATERAL_SHARES, navPrice, MAX_LTV_BPS, ORIG_FEE_BPS),
    [navPrice],
  );
  // Theoretical 92% ceiling so the slider can demonstrate hitting and snapping back at 85%
  const sliderUpperUsdc = useMemo(() => {
    const val = (COLLATERAL_SHARES * navPrice) / 10_000_000n;
    return Number((val * 92n) / 100n / 10_000_000n);
  }, [navPrice]);

  const [rawInput, setRawInput] = useState("1000000");
  const [snapAlert, setSnapAlert] = useState(false);
  const [step, setStep] = useState<BorrowStep>("idle");

  useEffect(() => {
    if (devState === "overlimit") {
      setRawInput("1050000");
    } else if (devState === "confirm") {
      setStep("review");
    } else if (devState === "success") {
      setStep("confirmed");
    }
  }, [devState]);

  const parsedDraw = useMemo(() => parseUnits(rawInput, 7) ?? 0n, [rawInput]);
  const feeAmount = useMemo(
    () => (parsedDraw * BigInt(ORIG_FEE_BPS) + 9_999n) / 10_000n,
    [parsedDraw],
  );
  const totalDebt = parsedDraw + feeAmount;
  const ltvBps = useMemo(
    () => computeLtvBps(totalDebt, COLLATERAL_SHARES, navPrice),
    [totalDebt, navPrice],
  );
  const liqNav = useMemo(
    () => computeLiquidationNav(totalDebt, COLLATERAL_SHARES, LIQ_LTV_BPS),
    [totalDebt],
  );
  const navDropPct =
    liqNav > 0n && navPrice > 0n
      ? ((Number(navPrice) - Number(liqNav)) / Number(navPrice)) * 100
      : null;

  const isOverLimit = ltvBps > MAX_LTV_BPS || parsedDraw > maxBorrow;
  const poolCash = poolData?.availableCash ?? 20_000_000_000_000n;
  const isOverPoolCash = parsedDraw > poolCash && activeBeat !== "B04";
  const canProceed = parsedDraw > 0n && !isOverLimit && !isNavStale && !isOverPoolCash;

  const sliderNumeric = Number(parsedDraw / 10_000_000n);
  const maxBorrowNumeric = Number(maxBorrow / 10_000_000n);
  const ltvPct = ltvBps / 100;

  const tick85Left = (85 / 92) * 100;
  const tick87Left = (87 / 92) * 100;
  const tick90Left = (90 / 92) * 100;

  const handleSliderChange = (nextVal: number) => {
    if (nextVal > maxBorrowNumeric) {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore unsupported vibration
        }
      }
      setSnapAlert(true);
      setRawInput(
        formatUnits(maxBorrow, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""),
      );
      return;
    }
    setSnapAlert(false);
    setRawInput(String(nextVal));
    if (step !== "idle") setStep("idle");
  };

  const applyTargetLtv = (targetBps: number) => {
    setSnapAlert(false);
    const draw = computeMaxBorrow(COLLATERAL_SHARES, navPrice, targetBps, ORIG_FEE_BPS);
    setRawInput(formatUnits(draw, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""));
    if (step !== "idle") setStep("idle");
  };

  const applyMax = () => applyTargetLtv(MAX_LTV_BPS);

  const executeBorrow = () => {
    setStep("building");
    window.setTimeout(() => setStep("signing"), 420);
    window.setTimeout(() => setStep("submitted"), 950);
    window.setTimeout(() => {
      setStep("confirmed");
      setActiveBeat("B04");
      push({
        title: `Loan #1 confirmed: ${formatUsdc(parsedDraw, 0)}`,
        description:
          "1,200,000 ORSH remain locked inside your Oriel account. Verified demo receipt B04.",
        serial: "NO. B04 . LEDGER 6316889",
        href: txExplorerUrl("d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811"),
        tone: "ok",
      });
    }, 1450);
  };

  const fundIssuerShort = shortenAddress(fixtureManifest.assets.fundShare.issuer, 6, 4);
  const marketShort = shortenAddress(fixtureManifest.contracts["oriel-market"].contractId, 6, 4);
  const aprText = formatBps(poolData?.aprBps ?? 500);

  return (
    <div className="w-full">
      {/* Stale NAV pause guard */}
      {isNavStale && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-oxblood bg-oxblood px-5 lg:px-7 py-3.5 text-bone">
          <div className="flex items-center gap-3">
            <WaxSeal label="NavStale" code="#402" tone="bone" size="sm" />
            <p className="text-[13.5px]">
              NAV feed exceeded the 72-hour freshness ceiling. New borrows and foreclosures are
              paused until the issuer publishes a fresh NAV.
            </p>
          </div>
          <Button variant="inverted" size="sm" onClick={() => openConsole("issuer")}>
            Publish fresh NAV
          </Button>
        </div>
      )}

      {/* Full-bleed Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 py-5">
        <div>
          <span className="font-mono-label text-muted">SINGLE-SIGNATURE CREDIT DESK</span>
          <h1 className="mt-1 font-display text-[clamp(32px,3.2vw,48px)] leading-[1.03] text-ink">
            Borrow up to {formatUsdc(maxBorrow, 2)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
          <span>COLLATERAL 1,200,000 ORSH ({fundIssuerShort})</span>
          <span className="opacity-40">.</span>
          <span className={isNavStale ? "text-oxblood font-medium" : "text-ok"}>
            NAV ${formatNav(navPrice)} {isNavStale ? "STALE" : "FRESH"}
          </span>
        </div>
      </div>

      {/* Full-bleed 4-Column Institutional Credit Terms Strip */}
      <section
        aria-label="Borrow terms summary"
        className="grid grid-cols-2 lg:grid-cols-4 border-b border-hairline bg-vellum divide-y lg:divide-y-0 sm:divide-x divide-hairline"
      >
        <div className="px-4 sm:px-5 lg:px-7 py-4 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Collateral value (NAV)
          </span>
          <span className="mt-1.5 block font-mono text-[17px] sm:text-[22px] font-medium text-ink tabular-nums">
            ${formatUnits(collateralUsd, { maxFractionDigits: 2 })}
          </span>
          <span className="mt-0.5 block font-mono text-[10.5px] text-sim">
            1,200,000 ORSH . Simulated
          </span>
        </div>
        <div className="px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Max opening borrow (85%)
          </span>
          <span className="mt-1.5 block font-mono text-[17px] sm:text-[22px] font-medium text-ink tabular-nums">
            {formatUsdc(maxBorrow, 2)}
          </span>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
            OverMaxLtv #200 enforced
          </span>
        </div>
        <div className="px-4 sm:px-5 lg:px-7 py-4 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Pool available cash
          </span>
          <span className="mt-1.5 block font-mono text-[17px] sm:text-[22px] font-medium text-ink tabular-nums">
            {formatUsdc(poolCash, 0)}
          </span>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
            Beat {activeBeat} liquidity
          </span>
        </div>
        <div className="px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Borrow APR / Origination
          </span>
          <span className="mt-1.5 block font-mono text-[17px] sm:text-[22px] font-medium text-ink tabular-nums">
            {aprText} <span className="text-[13px] sm:text-[14px] text-muted">/ 0.25% fee</span>
          </span>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
            Variable kink rate model
          </span>
        </div>
      </section>

      {/* Main 12-Column Full-Bleed Hairline Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 border-b border-hairline">
        {/* Left Desk (8 cols): Amount Builder + Gilt Slider + CAP-71 Authorization */}
        <div className="xl:col-span-8 xl:border-r border-hairline bg-vellum p-6 lg:p-8 space-y-7">
          {/* Pinned collateral identity line */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-hairline">
            <div>
              <span className="block font-mono-label text-muted">PINNED COLLATERAL ACCOUNT</span>
              <span className="mt-1 block font-serif text-[22px] text-ink">
                {formatShares(COLLATERAL_SHARES, 0)} ORSH in{" "}
                <span className="font-mono text-[15px] text-ink-2">
                  {shortenAddress(fixtureScenario.account, 6, 4)}
                </span>
              </span>
            </div>
            <div className="text-left sm:text-right">
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
                Simulated fund share
              </span>
              <span className="mt-1 block font-mono text-[11.5px] text-muted tabular-nums">
                ISSUER {fundIssuerShort}
              </span>
            </div>
          </div>

          {/* Ledger-line amount input + institutional LTV target presets */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="borrow-amount-input" className="font-mono-label text-ink">
                DRAW AMOUNT (USDC)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: "50% LTV", bps: 5000 },
                  { label: "75% LTV", bps: 7500 },
                  { label: "83.5% Demo", bps: 8354 },
                  { label: "Max 85%", bps: 8500 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyTargetLtv(preset.bps)}
                    className="border border-hairline bg-paper px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink hover:border-ink cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={cn(
                "flex items-baseline justify-between gap-3 border-b-2 pb-2 transition-colors",
                isOverLimit
                  ? "border-oxblood"
                  : snapAlert
                    ? "border-ochre-text"
                    : "border-ink/30 focus-within:border-ink",
              )}
            >
              <input
                id="borrow-amount-input"
                type="text"
                inputMode="decimal"
                value={rawInput}
                onChange={(e) => {
                  setSnapAlert(false);
                  setRawInput(e.target.value);
                  if (step !== "idle") setStep("idle");
                }}
                aria-invalid={isOverLimit || undefined}
                aria-describedby="borrow-limit-note"
                className="w-full min-w-0 bg-transparent font-display-num text-[clamp(40px,4.8vw,66px)] leading-none text-ink focus:outline-none"
              />
              <span className="shrink-0 font-mono text-[13px] font-medium uppercase tracking-[0.09em] text-muted">
                USDC
              </span>
            </div>

            {/* Engraved gilt slider with 85 / 87 / 90 ticks & snap lock */}
            <div className="pt-4 space-y-3">
              <div className="relative h-6 flex items-center">
                <div className="pointer-events-none absolute inset-x-0 h-[3px] bg-hairline">
                  <div
                    className={cn(
                      "h-full transition-[width] duration-150",
                      isOverLimit ? "bg-oxblood" : "bg-gilt-600",
                    )}
                    style={{
                      width: `${Math.min(100, Math.max(0, (sliderNumeric / Math.max(1, sliderUpperUsdc)) * 100))}%`,
                    }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -top-2 h-4 w-[1.5px] bg-ink"
                    style={{ left: `${tick85Left}%` }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 h-3 w-[1.5px] bg-ochre-text"
                    style={{ left: `${tick87Left}%` }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -top-2 h-4 w-[1.5px] bg-oxblood"
                    style={{ left: `${tick90Left}%` }}
                  />
                </div>

                <input
                  type="range"
                  aria-label="Borrow amount slider"
                  min={0}
                  max={sliderUpperUsdc}
                  step={5000}
                  value={Math.min(sliderUpperUsdc, Math.max(0, sliderNumeric))}
                  onChange={(e) => handleSliderChange(Number(e.target.value))}
                  className="relative z-10 w-full cursor-pointer appearance-none bg-transparent accent-ink"
                />
              </div>

              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted tabular-nums">
                <span>0%</span>
                <span className="flex items-center gap-3">
                  <span className="font-medium text-ink">MAX 85%</span>
                  <span className="text-ochre-text">WARN 87%</span>
                  <span className="text-oxblood">LIQ 90%</span>
                </span>
              </div>
            </div>

            {/* Inline refusal or snap-lock explanation */}
            <div id="borrow-limit-note" className="min-h-[24px]">
              {isOverLimit ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border border-oxblood/40 bg-danger-fill/60 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <WaxSeal label="OverMaxLtv" code="#200" tone="oxblood" size="sm" />
                    <span className="text-[13.5px] text-ink">
                      Opening debt cannot exceed 85.00% LTV ({formatBps(ltvBps)} requested).
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={applyMax}
                    className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood underline cursor-pointer"
                  >
                    Cap to 85%
                  </button>
                </div>
              ) : snapAlert ? (
                <p className="font-mono text-[11.5px] text-ochre-text">
                  Locked at 85.00% opening limit (OverMaxLtv #200). 87% warning and 90% foreclosure
                  are reserved for NAV movement.
                </p>
              ) : (
                <p className="text-[14px] text-ink-2">
                  Your <strong>1,200,000 ORSH</strong> stay locked inside your own Oriel smart
                  account under a market lien. Zero shares ever transfer to the pool.
                </p>
              )}
            </div>
          </div>

          {/* CAP-71 Exact Authorization Confirm Panel */}
          {(step === "review" || step === "building" || step === "signing" || step === "submitted") && (
            <div className="border border-hairline bg-paper p-5 lg:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                <span className="font-mono-label text-ink">CAP-71 AUTHORIZATION PREVIEW</span>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ok">
                  1 Freighter signature
                </span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 font-mono text-[12px] tabular-nums">
                <div className="flex justify-between gap-4 border-b border-hairline/70 pb-2">
                  <dt className="text-muted">Market contract</dt>
                  <dd className="text-ink">{marketShort}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-hairline/70 pb-2">
                  <dt className="text-muted">Oriel account</dt>
                  <dd className="text-ink">{shortenAddress(fixtureScenario.account, 6, 4)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-hairline/70 pb-2">
                  <dt className="text-muted">Invocation</dt>
                  <dd className="text-ink">
                    open_loan(ORSH, 1.2M, {formatUnits(parsedDraw, { maxFractionDigits: 0 })})
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-hairline/70 pb-2">
                  <dt className="text-muted">Lien effect</dt>
                  <dd className="text-ink">Blocks ORSH transfers until debt = 0</dd>
                </div>
              </dl>

              {step !== "review" && (
                <div className="border-t border-hairline pt-3">
                  <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                    <span className={step === "building" ? "text-ink font-medium" : "text-ok"}>
                      1. Build CAP-71 entry
                    </span>
                    <span
                      className={
                        step === "signing"
                          ? "text-ink font-medium"
                          : step === "submitted"
                            ? "text-ok"
                            : ""
                      }
                    >
                      2. Freighter sign
                    </span>
                    <span className={step === "submitted" ? "text-ink font-medium" : ""}>
                      3. Confirm ledger
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2.5 pt-2">
                <Button
                  variant="primary"
                  size="lg"
                  loading={step !== "review"}
                  onClick={executeBorrow}
                >
                  Sign &amp; draw {formatUsdc(parsedDraw, 0)}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={step !== "review"}
                  onClick={() => setStep("idle")}
                >
                  Edit amount
                </Button>
              </div>
            </div>
          )}

          {/* Confirmed receipt banner */}
          {step === "confirmed" && (
            <div className="border border-ok/40 bg-ok-fill/45 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <WaxSeal label="Settled" tone="ok" size="sm" />
                <SerialStamp
                  serial="NO. B04"
                  ledger={6316889}
                  href={txExplorerUrl(
                    "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
                  )}
                />
              </div>
              <p className="font-serif text-[22px] text-ink">
                {formatUsdc(parsedDraw, 0)} landed in your Oriel account.
              </p>
              <p className="text-[14px] text-ink-2">
                1,200,000 ORSH remain in your account under Loan #1&rsquo;s lien.
              </p>
              <Button variant="primary" size="md" onClick={() => router.push("/app")}>
                Inspect Loan #1 in Vault
                <ArrowRightIcon size={13} />
              </Button>
            </div>
          )}

          {/* Primary trigger when idle */}
          {step === "idle" && (
            <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline">
              <Button
                variant="primary"
                size="lg"
                disabled={!canProceed}
                disabledReason={
                  isNavStale
                    ? "NAV is stale (NavStale #402)."
                    : isOverLimit
                      ? "Exceeds 85.00% opening LTV (OverMaxLtv #200)."
                      : "Enter a draw amount above 0."
                }
                onClick={() => setStep("review")}
              >
                Review CAP-71 authorization
                <ArrowRightIcon size={14} />
              </Button>
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                0.25% origination fee . 1 signature . 0 pooled custody
              </span>
            </div>
          )}
        </div>

        {/* Right Rail (4 cols): Live Astrolabe Risk & Loan Terms Breakdown */}
        <aside className="xl:col-span-4 relative overflow-hidden bg-paper/55 flex flex-col justify-between">
          <GuillocheRosette
            size={300}
            tone="ink"
            className="absolute -right-14 -bottom-14 opacity-[0.05]"
          />
          <MicroTextBorder className="border-t-0" />

          <div className="relative z-10 p-6 lg:p-7 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
              <span className="font-mono-label text-muted">LIVE LOAN SIMULATION</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
                Simulated USDC
              </span>
            </div>

            <AstrolabeDial
              ltvPercent={ltvPct}
              statusLabel={
                isOverLimit
                  ? "Over max LTV"
                  : ltvBps >= WARN_LTV_BPS
                    ? "At risk"
                    : "Within limit"
              }
              statusCode={isOverLimit ? "#200" : undefined}
              statusTone={isOverLimit ? "oxblood" : "ok"}
              navText={`$${formatNav(navPrice)}`}
              liquidationNavText={liqNav > 0n ? `$${formatNav(liqNav)}` : "None"}
            />

            <dl className="divide-y divide-hairline border-y border-hairline text-[13px]">
              <div className="flex items-baseline justify-between py-2.5">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  Net USDC drawn
                </dt>
                <dd className="font-mono text-[15px] font-medium text-ink tabular-nums">
                  <Odometer value={formatUsdc(parsedDraw, 2)} triggerOnView={false} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-2.5">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  Origination fee (0.25%)
                </dt>
                <dd className="font-mono text-[13.5px] text-ink-2 tabular-nums">
                  <Odometer value={formatUsdc(feeAmount, 2)} triggerOnView={false} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-2.5">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  Opening debt
                </dt>
                <dd className="font-mono text-[15px] font-medium text-ink tabular-nums">
                  <Odometer value={formatUsdc(totalDebt, 2)} triggerOnView={false} />
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-2.5">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  NAV drop to liquidation
                </dt>
                <dd
                  className={cn(
                    "font-mono text-[13.5px] font-medium tabular-nums",
                    navDropPct !== null && navDropPct <= 5 ? "text-oxblood" : "text-ink",
                  )}
                >
                  {navDropPct === null ? "None" : `-${navDropPct.toFixed(2)}%`}
                </dd>
              </div>
              <div className="flex items-baseline justify-between py-2.5">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  Borrow APR
                </dt>
                <dd className="font-mono text-[13.5px] text-ink tabular-nums">{aprText}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
