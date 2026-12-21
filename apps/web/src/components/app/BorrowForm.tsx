"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import {
  useClientQueryParam,
  useDevStateParam,
  useOrielManifest,
  useOrielNav,
  useOrielPool,
  useOrielScenario,
  useOwnerCallAction,
} from "../../lib/data/hooks";
import { V03_FOUNDER, V03_MANIFEST } from "../../lib/data/v03-proofs";
import { useWallet } from "../../lib/data/wallet-context";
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
import { RegistrationFrame, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowRightIcon } from "../ui/Icons";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";
import { CreditCalibrator } from "./CreditCalibrator";
import {
  buildPreviewOwnerCallState,
  type OwnerCallPreviewMode,
  OwnerCallSheet,
} from "./OwnerCallSheet";

const FIXTURE_COLLATERAL_SHARES = 12_000_000_000_000n; // 1,200,000 ORSH
const MAX_LTV_BPS = 8500;
const WARN_LTV_BPS = 8700;
const LIQ_LTV_BPS = 9000;
const ORIG_FEE_BPS = 25;

type BorrowStep = "idle" | "review" | "building" | "signing" | "submitted" | "confirmed";

const PREVIEW_MODES: ReadonlyArray<OwnerCallPreviewMode> = [
  "ready",
  "refused",
  "signing",
  "submitting",
  "landed",
  "timeout",
];

export interface BorrowFormProps {
  manifest: ArtManifest;
}

/**
 * Engraved Borrow Instrument (/app/borrow):
 * - In testnet mode: wired to @oriel/sdk/owner-call buildOpenLoan + shared OwnerCallSheet.
 * - In fixture mode: preserves Demo data replay cleanly, plus read-only ?sheet= preview support.
 */
export function BorrowForm({ manifest }: BorrowFormProps) {
  const router = useRouter();
  const devState = useDevStateParam();
  const sheetParam = useClientQueryParam("sheet");
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { mode, activeBeat, setActiveBeat, openConsole } = useAppSession();
  const { session, isFixtureSession, derivedOrielAddress, openModal } = useWallet();
  const { data: navData } = useOrielNav(activeBeat);
  const { data: poolData } = useOrielPool(activeBeat);
  const ownerCall = useOwnerCallAction();
  const { push } = useToast();

  const isLiveMode = mode === "testnet";
  const collateralShares =
    isLiveMode && session?.owner === V03_FOUNDER.owner
      ? V03_FOUNDER.orshBalance
      : FIXTURE_COLLATERAL_SHARES;
  const pledgeDisplayStr = formatUnits(collateralShares, {
    decimals: 7,
    maxFractionDigits: 0,
  }).replaceAll(",", "");
  const pledgedSharesFormatted = `${formatShares(collateralShares, 0)} ORSH`;

  const navPrice = navData?.price ?? 10_000_000n;
  const isNavStale = devState === "stale-nav" || Boolean(navData?.stale);
  const collateralUsd = (collateralShares * navPrice) / 10_000_000n;

  const maxBorrow = useMemo(
    () => computeMaxBorrow(collateralShares, navPrice, MAX_LTV_BPS, ORIG_FEE_BPS),
    [collateralShares, navPrice],
  );
  const sliderUpperUsdc = useMemo(() => {
    const val = (collateralShares * navPrice) / 10_000_000n;
    return Number((val * 92n) / 100n / 10_000_000n);
  }, [collateralShares, navPrice]);

  const [rawInput, setRawInput] = useState("1000000");
  const [snapAlert, setSnapAlert] = useState(false);
  const [step, setStep] = useState<BorrowStep>("idle");
  const [previewDismissed, setPreviewDismissed] = useState(false);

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
    () => computeLtvBps(totalDebt, collateralShares, navPrice),
    [totalDebt, collateralShares, navPrice],
  );
  const liqNav = useMemo(
    () => computeLiquidationNav(totalDebt, collateralShares, LIQ_LTV_BPS),
    [totalDebt, collateralShares],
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
    const draw = computeMaxBorrow(collateralShares, navPrice, targetBps, ORIG_FEE_BPS);
    setRawInput(formatUnits(draw, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""));
    if (step !== "idle") setStep("idle");
  };

  const applyMax = () => applyTargetLtv(MAX_LTV_BPS);

  const handleReviewClick = () => {
    if (isLiveMode) {
      if (!session || isFixtureSession) {
        openModal();
        return;
      }
      void ownerCall.simulate({
        kind: "open_loan",
        asset: V03_MANIFEST.assets.fundShare.contractId,
        pledge: pledgeDisplayStr,
        draw: rawInput,
      });
      return;
    }
    setStep("review");
  };

  const executeFixtureBorrow = () => {
    setStep("building");
    window.setTimeout(() => setStep("signing"), 380);
    window.setTimeout(() => setStep("submitted"), 840);
    window.setTimeout(() => {
      setStep("confirmed");
      setActiveBeat("B04");
      push({
        title: `Loan confirmed: ${formatUsdc(parsedDraw, 0)}`,
        description: `${pledgedSharesFormatted} stayed pledged in your account.`,
        href: txExplorerUrl("d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811"),
        tone: "ok",
      });
    }, 1280);
  };

  const marketShort = shortenAddress(
    isLiveMode
      ? V03_MANIFEST.contracts["oriel-market"].contractId
      : fixtureManifest.contracts["oriel-market"].contractId,
    6,
    4,
  );
  const orielAccountShort = shortenAddress(
    derivedOrielAddress ?? (isLiveMode ? V03_FOUNDER.account : fixtureScenario.account),
    6,
    4,
  );
  const aprText = formatBps(poolData?.aprBps ?? 500);

  const previewState =
    !previewDismissed &&
    sheetParam &&
    PREVIEW_MODES.includes(sheetParam as OwnerCallPreviewMode)
      ? buildPreviewOwnerCallState(sheetParam as OwnerCallPreviewMode)
      : null;

  const activeSheetState = ownerCall.state.phase !== "idle" ? ownerCall.state : previewState;

  return (
    <div className="space-y-5">
      {/* Stale NAV Pause Strip */}
      {isNavStale && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-oxblood bg-oxblood px-5 py-3.5 text-bone">
          <p className="font-mono text-[12px]">
            NavStale (#302) · Borrowing paused past 72h freshness window.
          </p>
          <Button variant="inverted" size="sm" onClick={() => openConsole("issuer")}>
            Publish NAV
          </Button>
        </div>
      )}

      {/* Header Row: 1 title + 1 orienting line + pool cash readout */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-1">
        <div>
          <h1 className="font-display text-[clamp(30px,3vw,42px)] leading-tight text-ink">
            Borrow USDC
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-2 tabular-nums">
            Pledge {pledgedSharesFormatted} in place; draw up to {formatUsdc(maxBorrow, 0)}.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 border border-hairline bg-vellum px-3 py-1.5 font-mono text-[11px] text-ink tabular-nums">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", isNavStale ? "bg-danger" : "bg-ok")} />
          <span className="text-muted">Pool cash</span>
          <span className="font-medium">{formatUsdc(poolCash, 0)}</span>
        </span>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <RegistrationFrame surface="vellum" className="xl:col-span-7 space-y-6">
          {/* Amount Ledger Input */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="borrow-amount-input" className="font-mono-label text-muted">
                DRAW AMOUNT
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: "50%", bps: 5000 },
                  { label: "75%", bps: 7500 },
                  { label: "$1M", bps: 8354 },
                  { label: "Max 85%", bps: 8500 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyTargetLtv(preset.bps)}
                    className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-3 rounded-[var(--r-xs)] border bg-paper px-4 py-3 transition-colors",
                isOverLimit
                  ? "border-oxblood"
                  : snapAlert
                    ? "border-ochre-text"
                    : "border-hairline focus-within:border-ink",
              )}
            >
              <span className="font-display-num text-[32px] text-muted">$</span>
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
                className="w-full min-w-0 bg-transparent font-display-num text-[clamp(34px,3.8vw,48px)] leading-none text-ink focus:outline-none"
              />
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted shrink-0">
                USDC
              </span>
            </div>
          </div>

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
            pledgedSharesLabel={pledgedSharesFormatted}
            onSliderChange={handleSliderChange}
            onApplyMax={applyMax}
          />

          {/* Inline Review State (fixture demo replay only; testnet uses OwnerCallSheet) */}
          {!isLiveMode &&
            (step === "review" || step === "building" || step === "signing" || step === "submitted") && (
              <div className="border border-ink bg-paper p-5 space-y-4 animate-receipt-print">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[22px] text-ink">Approve in wallet</h2>
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-ok">
                    1 signature
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-vellum font-mono text-[12px]">
                  <div className="p-3">
                    <span className="block text-[10px] uppercase tracking-[0.08em] text-muted">
                      Market
                    </span>
                    <span className="text-ink">{marketShort}</span>
                  </div>
                  <div className="p-3">
                    <span className="block text-[10px] uppercase tracking-[0.08em] text-muted">
                      Oriel account
                    </span>
                    <span className="text-ink">{orielAccountShort}</span>
                  </div>
                </div>

                {step !== "review" && (
                  <div className="flex items-center justify-between font-mono text-[11px] text-muted pt-1">
                    <span className={step === "building" ? "text-ink font-medium" : "text-ok"}>
                      1. Simulate
                    </span>
                    <span className={step === "signing" ? "text-ink font-medium" : step === "submitted" ? "text-ok" : ""}>
                      2. Wallet sign
                    </span>
                    <span className={step === "submitted" ? "text-ink font-medium" : ""}>
                      3. Confirm
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  <Button variant="primary" size="md" loading={step !== "review"} onClick={executeFixtureBorrow}>
                    Sign &amp; borrow {formatUsdc(parsedDraw, 0)}
                  </Button>
                  <Button variant="secondary" size="md" disabled={step !== "review"} onClick={() => setStep("idle")}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

          {!isLiveMode && step === "confirmed" && (
            <div className="border border-ok/40 bg-ok-fill/45 p-5 space-y-3 animate-receipt-print">
              <div className="flex items-center justify-between gap-2">
                <WaxSeal label="Settled" tone="ok" size="sm" />
                <a
                  href={txExplorerUrl("d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811")}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink underline underline-offset-4"
                >
                  Stellar Expert
                </a>
              </div>
              <p className="font-display text-[22px] text-ink">
                {formatUsdc(parsedDraw, 0)} drawn · {pledgedSharesFormatted} pledged in place.
              </p>
              <Button variant="primary" size="sm" onClick={() => router.push("/app")}>
                Return to Vault
                <ArrowRightIcon size={13} />
              </Button>
            </div>
          )}

          {step === "idle" && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-hairline">
              <Button
                variant="primary"
                size="lg"
                disabled={!canProceed}
                disabledReason={
                  isNavStale
                    ? "NAV is stale (#302)."
                    : isOverLimit
                      ? "Exceeds 85% opening LTV cap."
                      : "Enter an amount above $0."
                }
                onClick={handleReviewClick}
              >
                {isLiveMode && (!session || isFixtureSession)
                  ? "Connect wallet to borrow"
                  : "Review borrow"}
                <ArrowRightIcon size={14} />
              </Button>
              <span className="font-mono text-[11px] text-muted tabular-nums">
                0.25% origination · {aprText} APR
              </span>
            </div>
          )}
        </RegistrationFrame>

        {/* RIGHT 5 COLS: BASALT PREVIEW PLATE */}
        <aside className="xl:col-span-5">
          <RegistrationFrame
            surface="basalt"
            tickTone="gilt"
            data-surface="basalt"
            className="bg-basalt space-y-5"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-[22px] text-bone">Loan preview</h2>
              <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-bone-muted">
                Simulated USDC
              </span>
            </div>

            <AstrolabeDial
              ltvPercent={ltvPct}
              statusLabel={
                isOverLimit
                  ? "Over 85% cap"
                  : ltvBps >= WARN_LTV_BPS
                    ? "Warning"
                    : "Healthy"
              }
              statusCode={isOverLimit ? "#303" : undefined}
              statusTone={isOverLimit ? "oxblood" : "ok"}
              navText={`$${formatNav(navPrice)}`}
              liquidationNavText={liqNav > 0n ? `$${formatNav(liqNav)}` : "None"}
              surface="dark"
            />

            <dl className="divide-y divide-bone/12 border-t border-bone/12 text-[13px]">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-bone-muted">You receive</dt>
                <dd className="font-mono font-medium text-bone tabular-nums">
                  <Odometer value={formatUsdc(parsedDraw, 2)} triggerOnView={false} />
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-bone-muted">Origination (0.25%)</dt>
                <dd className="font-mono text-bone tabular-nums">
                  <Odometer value={formatUsdc(feeAmount, 2)} triggerOnView={false} />
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-bone-muted">Total debt</dt>
                <dd className="font-mono font-medium text-gilt-200 tabular-nums">
                  <Odometer value={formatUsdc(totalDebt, 2)} triggerOnView={false} />
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-bone-muted">NAV buffer</dt>
                <dd
                  className={cn(
                    "font-mono font-medium tabular-nums",
                    navDropPct !== null && navDropPct <= 5
                      ? "text-danger-dark"
                      : "text-ok-dark",
                  )}
                >
                  {navDropPct === null ? "None" : `-${navDropPct.toFixed(1)}%`}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-bone-muted">Borrow APR</dt>
                <dd className="font-mono font-medium text-bone tabular-nums">{aprText}</dd>
              </div>
            </dl>
          </RegistrationFrame>
        </aside>
      </div>

      {/* Shared LD-15 Review / Refusal / Signing / Receipt Sheet */}
      {activeSheetState && (
        <OwnerCallSheet
          state={activeSheetState}
          onApprove={() => {
            if (ownerCall.state.phase !== "idle") {
              void ownerCall.approveAndSubmit();
            }
          }}
          onCancel={() => {
            if (ownerCall.state.phase !== "idle") {
              ownerCall.cancel();
            } else {
              setPreviewDismissed(true);
            }
          }}
        />
      )}
    </div>
  );
}
