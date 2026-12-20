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
  formatUnits,
  formatUsdc,
  parseUnits,
  shortenAddress,
} from "../../lib/format";
import { Button } from "../ui/Button";
import { ArrowRightIcon } from "../ui/Icons";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";
import { CreditCalibrator } from "./CreditCalibrator";

const COLLATERAL_SHARES = 12_000_000_000_000n; // 1,200,000 ORSH
const MAX_LTV_BPS = 8500;
const WARN_LTV_BPS = 8700;
const LIQ_LTV_BPS = 9000;
const ORIG_FEE_BPS = 25;

type BorrowStep = "idle" | "review" | "building" | "signing" | "submitted" | "confirmed";

export interface BorrowFormProps {
  manifest: ArtManifest;
}

/**
 * Simple, High-Clarity Borrow Screen (/app/borrow):
 * Left 7 cols: Crisp White Borrow Builder Card with giant readable USDC input,
 *              quick safety presets, visual CreditCalibrator bar, and 1-click review.
 * Right 5 cols: Rich Dark Basalt Live Loan Summary Card with glowing Astrolabe gauge
 *               and plain-English numbers (cash received, fee, APR, auto-payoff price).
 */
export function BorrowForm({ manifest }: BorrowFormProps) {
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

  const handleSliderChange = (nextVal: number) => {
    if (nextVal > maxBorrowNumeric) {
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
        title: `Loan confirmed: ${formatUsdc(parsedDraw, 0)}`,
        description:
          "1,200,000 ORSH stayed locked inside your own vault. Receipt B04 verified.",
        href: txExplorerUrl("d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811"),
        tone: "ok",
      });
    }, 1450);
  };

  const marketShort = shortenAddress(fixtureManifest.contracts["oriel-market"].contractId, 6, 4);
  const orielAccountShort = shortenAddress(fixtureScenario.account, 6, 4);
  const aprText = formatBps(poolData?.aprBps ?? 500);

  return (
    <div className="space-y-6">
      {/* Stale Price Safety Banner */}
      {isNavStale && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[16px] bg-oxblood px-5 py-4 text-bone">
          <div>
            <p className="text-[15px] font-semibold">Borrowing paused: share price is outdated (#402)</p>
            <p className="text-[13.5px] text-bone/80">
              Share price passed the 72-hour freshness rule. Publish a fresh price to resume borrowing.
            </p>
          </div>
          <Button variant="inverted" size="sm" onClick={() => openConsole("issuer")}>
            Update Price
          </Button>
        </div>
      )}

      {/* Clean Readable Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[clamp(32px,3.2vw,44px)] leading-tight text-ink">
            Borrow USDC
          </h1>
          <p className="mt-1 text-[15px] text-ink-2">
            Use your 1,200,000 ORSH to borrow up to{" "}
            <strong className="text-ink">{formatUsdc(maxBorrow, 0)}</strong> while keeping every
            share in your vault.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-vellum border border-hairline px-3.5 py-1.5 text-[13px] font-medium text-ink tabular-nums">
          <span aria-hidden="true" className={cn("size-2 rounded-full", isNavStale ? "bg-danger" : "bg-ok")} />
          <span>Pool cash ready: {formatUsdc(poolCash, 0)}</span>
        </span>
      </div>

      {/* Main 2-Column Layout: Crisp White Builder (7 cols) + Dark Basalt Live Summary (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLS: BORROW BUILDER CARD */}
        <section className="xl:col-span-7 rounded-[20px] border border-hairline bg-vellum p-6 sm:p-7 space-y-6">
          {/* Amount Input Well + Friendly Presets */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="borrow-amount-input" className="text-[15px] font-semibold text-ink">
                How much USDC do you want to borrow?
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: "Safe 50%", bps: 5000 },
                  { label: "Balanced 75%", bps: 7500 },
                  { label: "Demo $1M", bps: 8354 },
                  { label: "Max 85%", bps: 8500 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyTargetLtv(preset.bps)}
                    className="rounded-full border border-hairline bg-paper px-3 py-1 text-[12.5px] font-medium text-ink hover:border-ink/55 transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-3 rounded-[14px] border-2 bg-paper px-4 py-3.5 transition-colors",
                isOverLimit
                  ? "border-danger"
                  : snapAlert
                    ? "border-ochre-text"
                    : "border-hairline focus-within:border-ink",
              )}
            >
              <span className="font-display-num text-[34px] text-muted">$</span>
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
                className="w-full min-w-0 bg-transparent font-display-num text-[clamp(36px,4vw,52px)] leading-none text-ink focus:outline-none"
              />
              <span className="shrink-0 rounded-full bg-vellum border border-hairline px-3 py-1 text-[13px] font-semibold text-ink">
                USDC
              </span>
            </div>
          </div>

          {/* Visual Borrow Limit Bar + Tactile Slider + 1-Signature Signet Card */}
          <CreditCalibrator
            manifest={manifest}
            collateralUsd={collateralUsd}
            parsedDraw={parsedDraw}
            feeAmount={feeAmount}
            maxBorrow={maxBorrow}
            ltvBps={ltvBps}
            navDropPct={navDropPct}
            sliderNumeric={sliderNumeric}
            sliderUpperUsdc={sliderUpperUsdc}
            isOverLimit={isOverLimit}
            snapAlert={snapAlert}
            orielAccountShort={orielAccountShort}
            onSliderChange={handleSliderChange}
            onApplyMax={applyMax}
          />

          {/* Review & Sign Panel */}
          {(step === "review" || step === "building" || step === "signing" || step === "submitted") && (
            <div className="rounded-[14px] border-2 border-ink bg-paper p-5 space-y-4 animate-receipt-print">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-semibold text-ink">Ready to sign in Freighter</h2>
                <span className="rounded-full bg-ok-fill px-3 py-0.5 text-[12px] font-semibold text-ok">
                  1 signature
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
                <div className="rounded-[10px] bg-vellum p-3">
                  <span className="block text-[12px] text-muted">Market contract</span>
                  <span className="font-mono font-medium text-ink">{marketShort}</span>
                </div>
                <div className="rounded-[10px] bg-vellum p-3">
                  <span className="block text-[12px] text-muted">Your smart vault</span>
                  <span className="font-mono font-medium text-ink">{orielAccountShort}</span>
                </div>
              </div>

              {step !== "review" && (
                <div className="flex items-center justify-between text-[12.5px] font-medium text-muted pt-1">
                  <span className={step === "building" ? "text-ink font-semibold" : "text-ok"}>
                    1. Preparing transaction
                  </span>
                  <span className={step === "signing" ? "text-ink font-semibold" : step === "submitted" ? "text-ok" : ""}>
                    2. Waiting for signature
                  </span>
                  <span className={step === "submitted" ? "text-ink font-semibold" : ""}>
                    3. Confirming on-chain
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-1">
                <Button variant="primary" size="lg" loading={step !== "review"} onClick={executeBorrow}>
                  Confirm &amp; Borrow {formatUsdc(parsedDraw, 0)}
                </Button>
                <Button variant="secondary" size="lg" disabled={step !== "review"} onClick={() => setStep("idle")}>
                  Edit amount
                </Button>
              </div>
            </div>
          )}

          {/* Success Receipt */}
          {step === "confirmed" && (
            <div className="rounded-[14px] border border-ok/40 bg-ok-fill/60 p-5 space-y-3 animate-receipt-print">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex rounded-full bg-ok px-3 py-0.5 text-[12px] font-semibold text-bone">
                  Loan Opened
                </span>
                <a
                  href={txExplorerUrl("d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811")}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-[13px] font-medium text-ink underline"
                >
                  Receipt on Stellar Expert
                </a>
              </div>
              <p className="font-display text-[24px] text-ink">
                {formatUsdc(parsedDraw, 0)} sent to your account.
              </p>
              <p className="text-[14px] text-ink-2">
                All 1,200,000 ORSH stayed safely inside your own smart vault.
              </p>
              <Button variant="primary" size="md" onClick={() => router.push("/app")}>
                Go to Your Vault
                <ArrowRightIcon size={14} />
              </Button>
            </div>
          )}

          {/* Primary Action Button */}
          {step === "idle" && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="primary"
                size="lg"
                disabled={!canProceed}
                disabledReason={
                  isNavStale
                    ? "Share price is outdated (#402)."
                    : isOverLimit
                      ? "Amount is over the 85% safety limit."
                      : "Enter an amount above $0."
                }
                onClick={() => setStep("review")}
              >
                Review &amp; Borrow {formatUsdc(parsedDraw, 0)}
                <ArrowRightIcon size={15} />
              </Button>
              <span className="text-[13px] text-muted">
                0.25% one-time fee . {aprText} variable APR
              </span>
            </div>
          )}
        </section>

        {/* RIGHT 5 COLS: DARK BASALT LIVE SIMULATION CARD */}
        <aside
          data-surface="basalt"
          className="xl:col-span-5 rounded-[20px] bg-basalt text-bone p-6 sm:p-7 space-y-6 shadow-[var(--shadow-basalt)]"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[24px] text-bone">Live Loan Preview</h2>
            <span className="rounded-full bg-bone/10 px-3 py-1 text-[12px] font-medium text-gilt-200">
              Simulated USDC
            </span>
          </div>

          <AstrolabeDial
            ltvPercent={ltvPct}
            statusLabel={
              isOverLimit
                ? "Over 85% Limit"
                : ltvBps >= WARN_LTV_BPS
                  ? "Warning Zone"
                  : "Within Safe Limit"
            }
            statusCode={isOverLimit ? "#200" : undefined}
            statusTone={isOverLimit ? "oxblood" : "ok"}
            navText={`$${formatNav(navPrice)}`}
            liquidationNavText={liqNav > 0n ? `$${formatNav(liqNav)}` : "None"}
            surface="dark"
          />

          <dl className="divide-y divide-bone/12 border-t border-bone/12 text-[14px]">
            <div className="flex items-center justify-between py-3">
              <dt className="text-bone/70">Cash you receive</dt>
              <dd className="font-semibold text-bone tabular-nums">
                <Odometer value={formatUsdc(parsedDraw, 2)} triggerOnView={false} />
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-bone/70">One-time fee (0.25%)</dt>
              <dd className="text-bone/85 tabular-nums">
                <Odometer value={formatUsdc(feeAmount, 2)} triggerOnView={false} />
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-bone/70">Total loan balance</dt>
              <dd className="font-semibold text-gilt-200 tabular-nums">
                <Odometer value={formatUsdc(totalDebt, 2)} triggerOnView={false} />
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-bone/70">Price drop before auto-payoff</dt>
              <dd
                className={cn(
                  "font-semibold tabular-nums",
                  navDropPct !== null && navDropPct <= 5 ? "text-[#fca5a5]" : "text-[#86efac]",
                )}
              >
                {navDropPct === null ? "None" : `-${navDropPct.toFixed(1)}%`}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-bone/70">Annual interest rate</dt>
              <dd className="font-semibold text-bone tabular-nums">{aprText}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
