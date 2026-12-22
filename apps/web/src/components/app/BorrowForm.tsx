"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import {
  clearBorrowDraft,
  readBorrowDraft,
  resolveDraftRestore,
  resolveDraftWrite,
  writeBorrowDraft,
} from "../../lib/data/autopilot/protect-draft";
import { DEFAULT_PROTECT_WARNING_BPS, USDC_UNIT } from "../../lib/data/autopilot/protect-logic";
import {
  useDevStateParam,
  useOrielAccount,
  useOrielActiveLoan,
  useOrielAutopilot,
  useOrielBalances,
  useOrielManifest,
  useOrielNav,
  useOrielPool,
  useOrielScenario,
  useOwnerCallAction,
  usePreviewQueryParam,
} from "../../lib/data/hooks";
import { V03_MANIFEST } from "../../lib/data/v03-proofs";
import { useWallet } from "../../lib/data/wallet-context";
import { formatAmount7Plain, onboardGrant, ORIEL_PREVIEW_ENABLED } from "../../lib/data/wave1-logic";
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
import { ReadErrorStrip, ValueSkeleton } from "../ui/LiveDataPrimitives";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";
import { ProtectBorrowDrawer } from "./autopilot/ProtectBorrowDrawer";
import { CreditCalibrator } from "./CreditCalibrator";
import {
  buildPreviewOwnerCallState,
  type OwnerCallPreviewMode,
  OwnerCallSheet,
} from "./OwnerCallSheet";

const FIXTURE_COLLATERAL_SHARES = 12_000_000_000_000n; // 1,200,000 ORSH (fixture mode only)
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
 * - In testnet mode: reads live Oriel account shares from getBalances, active loan from
 *   getActiveLoan, live NAV from getNav, and live pool liquidity from poolState.
 *   Never renders fixture numbers or V03_FOUNDER balances in live mode.
 * - In fixture mode: preserves Demo data replay cleanly, plus read-only ?sheet= preview support.
 */
export function BorrowForm({ manifest }: BorrowFormProps) {
  const router = useRouter();
  const devState = useDevStateParam();
  const sheetParam = usePreviewQueryParam("sheet");
  const autopilotPreviewParam = usePreviewQueryParam("autopilot");
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { mode, activeBeat, setActiveBeat, openConsole } = useAppSession();
  const { session, isFixtureSession, derivedOrielAddress, openModal, connectFixtureDemo } =
    useWallet();
  const accountQuery = useOrielAccount(activeBeat);
  const navQuery = useOrielNav(activeBeat);
  const poolQuery = useOrielPool(activeBeat);

  const isLiveMode = mode === "testnet";
  const hasLiveWallet = isLiveMode && Boolean(session) && !isFixtureSession;
  const liveOrielAddress = hasLiveWallet
    ? (derivedOrielAddress ?? accountQuery.data?.address ?? null)
    : null;

  const accountBalancesQuery = useOrielBalances(liveOrielAddress);
  const activeLoanQuery = useOrielActiveLoan(liveOrielAddress);
  const autopilotQuery = useOrielAutopilot(liveOrielAddress);
  const { push } = useToast();

  // What the person typed, tied to the account it was typed for. Null means "use the default".
  const [typed, setTyped] = useState<{ account: string | null; value: string } | null>(null);
  const typedInput = typed && typed.account === liveOrielAddress ? typed.value : null;
  const restoredDrafts = useRef(new Set<string>());
  const [snapAlert, setSnapAlert] = useState(false);
  const [step, setStep] = useState<BorrowStep>("idle");
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const [protectDrawerOpen, setProtectDrawerOpen] = useState(false);
  const [protectSkipped, setProtectSkipped] = useState(false);

  const ownerCall = useOwnerCallAction({
    onLanded: async (landed) => {
      if (landed.descriptor.kind === "arm_protect") {
        setProtectDrawerOpen(false);
        push({
          title: "Protect armed",
          description: "Returned to Borrow with your entered amount intact.",
          tone: "ok",
        });
      } else if (landed.descriptor.kind === "open_loan") {
        clearBorrowDraft();
      }
    },
  });

  useEffect(() => {
    if (ORIEL_PREVIEW_ENABLED && autopilotPreviewParam === "arm-open") {
      setProtectDrawerOpen(true);
    }
  }, [autopilotPreviewParam]);

  const liveDataLoading =
    isLiveMode &&
    (navQuery.isLoading ||
      poolQuery.isLoading ||
      (hasLiveWallet && (accountBalancesQuery.isLoading || activeLoanQuery.isLoading)));

  const liveReadError =
    isLiveMode &&
    (navQuery.isError ||
      poolQuery.isError ||
      (hasLiveWallet && (accountBalancesQuery.isError || activeLoanQuery.isError)));

  const retryLiveReads = () => {
    void Promise.all([
      navQuery.refetch(),
      poolQuery.refetch(),
      hasLiveWallet ? accountBalancesQuery.refetch() : Promise.resolve(),
      hasLiveWallet ? activeLoanQuery.refetch() : Promise.resolve(),
    ]);
  };

  const usePreviewCollateral = ORIEL_PREVIEW_ENABLED && devState === "with-collateral" && !hasLiveWallet;

  const collateralShares: bigint = usePreviewCollateral
    ? (parseUnits(onboardGrant.shares, 7) ?? 1_200_000_000_000n)
    : isLiveMode
      ? (accountBalancesQuery.data?.shares ?? 0n)
      : FIXTURE_COLLATERAL_SHARES;

  const navPrice: bigint | null = isLiveMode
    ? (navQuery.data?.price ?? null)
    : (navQuery.data?.price ?? 10_000_000n);

  const poolCash: bigint | null = isLiveMode
    ? (poolQuery.data?.availableCash ?? null)
    : (poolQuery.data?.availableCash ?? 20_000_000_000_000n);

  const safeNavPrice = navPrice ?? 0n;
  const safePoolCash = poolCash ?? 0n;
  const isNavStale = devState === "stale-nav" || Boolean(navQuery.data?.stale);
  const collateralUsd = (collateralShares * safeNavPrice) / 10_000_000n;

  const maxBorrow = useMemo(
    () => computeMaxBorrow(collateralShares, safeNavPrice, MAX_LTV_BPS, ORIG_FEE_BPS),
    [collateralShares, safeNavPrice],
  );

  // Testnet (and preview) default: 75% LTV, capped by pool cash, following live reads.
  const defaultInput = useMemo(() => {
    if (devState === "overlimit") return "1050000";
    if (!isLiveMode && !usePreviewCollateral) return "1000000";
    if (collateralShares <= 0n || safeNavPrice <= 0n) return "";
    const target = computeMaxBorrow(collateralShares, safeNavPrice, 7500, ORIG_FEE_BPS);
    const capped = poolCash !== null && target > poolCash ? poolCash : target;
    return capped > 0n
      ? formatUnits(capped, { decimals: 7, maxFractionDigits: 0 }).replaceAll(",", "")
      : "";
  }, [collateralShares, devState, isLiveMode, poolCash, safeNavPrice, usePreviewCollateral]);
  const rawInput = typedInput ?? defaultInput;
  const editInput = (value: string) => setTyped({ account: liveOrielAddress, value });

  // Put back what this account typed earlier in the session, once.
  useEffect(() => {
    if (!liveOrielAddress) return;
    const restore = resolveDraftRestore({
      draft: readBorrowDraft(),
      account: liveOrielAddress,
      restored: restoredDrafts.current,
      typedFor: typed?.account ?? null,
    });
    restoredDrafts.current.add(liveOrielAddress);
    if (restore !== null) setTyped({ account: liveOrielAddress, value: restore });
  }, [liveOrielAddress, typed]);

  useEffect(() => {
    if (devState === "confirm") {
      setStep("review");
    } else if (devState === "success") {
      setStep("confirmed");
    }
  }, [devState]);

  const sliderUpperUsdc = useMemo(() => {
    const val = (collateralShares * safeNavPrice) / 10_000_000n;
    return Math.max(100, Number((val * 92n) / 100n / 10_000_000n));
  }, [collateralShares, safeNavPrice]);

  const parsedDraw = useMemo(() => parseUnits(rawInput, 7) ?? 0n, [rawInput]);
  const feeAmount = useMemo(
    () => (parsedDraw * BigInt(ORIG_FEE_BPS) + 9_999n) / 10_000n,
    [parsedDraw],
  );
  const totalDebt = parsedDraw + feeAmount;

  useEffect(() => {
    const write = resolveDraftWrite({
      account: liveOrielAddress,
      typedInput,
      parsedDraw,
      sharesRaw: collateralShares,
      totalDebtRaw: totalDebt,
    });
    if (write.action === "save") writeBorrowDraft(write.draft);
    else if (write.action === "clear") clearBorrowDraft();
  }, [collateralShares, liveOrielAddress, parsedDraw, totalDebt, typedInput]);
  const ltvBps = useMemo(
    () => computeLtvBps(totalDebt, collateralShares, safeNavPrice),
    [totalDebt, collateralShares, safeNavPrice],
  );
  const liqNav = useMemo(
    () => computeLiquidationNav(totalDebt, collateralShares, LIQ_LTV_BPS),
    [totalDebt, collateralShares],
  );
  const navDropPct =
    liqNav > 0n && safeNavPrice > 0n
      ? ((Number(safeNavPrice) - Number(liqNav)) / Number(safeNavPrice)) * 100
      : null;

  const isOverLimit = maxBorrow > 0n ? ltvBps > MAX_LTV_BPS || parsedDraw > maxBorrow : parsedDraw > 0n;
  const isOverPoolCash =
    poolCash !== null && parsedDraw > safePoolCash && (isLiveMode || activeBeat !== "B04");
  const hasExistingLiveLoan = Boolean(hasLiveWallet && activeLoanQuery.data);
  const hasLiveCollateral = !isLiveMode || collateralShares > 0n;
  const canProceed =
    parsedDraw > 0n &&
    !isOverLimit &&
    !isNavStale &&
    !isOverPoolCash &&
    hasLiveCollateral &&
    !hasExistingLiveLoan &&
    !liveDataLoading &&
    !liveReadError;

  const sliderNumeric = Number(parsedDraw / 10_000_000n);
  const maxBorrowNumeric = Number(maxBorrow / 10_000_000n);
  const ltvPct = ltvBps / 100;

  const pledgePlainStr = formatAmount7Plain(collateralShares);
  const pledgedSharesFormatted = `${formatShares(collateralShares, 2)} ${isLiveMode ? "test ORSH" : "ORSH"}`;

  const handleSliderChange = (nextVal: number) => {
    if (nextVal > maxBorrowNumeric) {
      setSnapAlert(true);
      editInput(formatUnits(maxBorrow, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""));
      return;
    }
    setSnapAlert(false);
    editInput(String(nextVal));
    if (step !== "idle") setStep("idle");
  };

  const applyTargetLtv = (targetBps: number) => {
    setSnapAlert(false);
    const draw = computeMaxBorrow(collateralShares, safeNavPrice, targetBps, ORIG_FEE_BPS);
    const capped =
      isLiveMode && poolCash !== null && draw > poolCash ? poolCash : draw;
    editInput(formatUnits(capped, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""));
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
        pledge: pledgePlainStr,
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
  const orielAccountShort = liveOrielAddress
    ? shortenAddress(liveOrielAddress, 6, 4)
    : usePreviewCollateral
      ? shortenAddress("CPREVIEWORIELACCOUNT777777777777777777777777777777777777", 6, 4)
      : isLiveMode
        ? "Not connected"
        : shortenAddress(fixtureScenario.account, 6, 4);
  const aprText =
    poolQuery.data !== undefined
      ? formatBps(poolQuery.data.aprBps)
      : isLiveMode
        ? null
        : "5.00%";

  const previewState =
    !previewDismissed &&
    sheetParam &&
    PREVIEW_MODES.includes(sheetParam as OwnerCallPreviewMode)
      ? buildPreviewOwnerCallState(sheetParam as OwnerCallPreviewMode)
      : null;

  const activeSheetState = ownerCall.state.phase !== "idle" ? ownerCall.state : previewState;

  // Disconnected in live mode: never display founder or fixture balances
  if (isLiveMode && !hasLiveWallet && !devState && !previewState) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-1">
          <div>
            <h1 className="font-display text-[clamp(30px,3vw,42px)] leading-tight text-ink">
              Borrow test USDC
            </h1>
            <p className="mt-1 text-[13.5px] text-ink-2">
              Connect your Stellar wallet to borrow against test ORSH held in your Oriel account.
            </p>
          </div>
          <span className="inline-flex w-fit shrink-0 whitespace-nowrap items-center gap-2 border border-hairline bg-vellum px-3 py-1.5 font-mono text-[11px] text-ink tabular-nums">
            <span aria-hidden="true" className={cn("size-1.5 rounded-full", isNavStale ? "bg-danger" : "bg-ok")} />
            <span className="text-muted">Pool cash</span>
            {poolQuery.isLoading ? (
              <ValueSkeleton className="h-3.5 w-20" />
            ) : poolCash !== null ? (
              <span className="font-medium">{formatUsdc(poolCash, 0)}</span>
            ) : (
              <span className="text-muted">Unavailable</span>
            )}
          </span>
        </div>

        {liveReadError && (
          <ReadErrorStrip
            message="Could not read live pool or NAV data from Stellar Testnet."
            onRetry={retryLiveReads}
          />
        )}

        <RegistrationFrame surface="vellum" className="space-y-4 max-w-[640px]">
          <span className="font-mono-label text-muted">SELF-CUSTODY BORROW</span>
          <h2 className="font-display text-[28px] leading-tight text-ink">
            Connect your wallet to see your collateral and borrowing limit.
          </h2>
          <p className="text-[14px] leading-relaxed text-ink-2">
            Every number on this screen reads directly from your Oriel account on Stellar Testnet.
            Nothing is borrowed until you review and sign in your wallet.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button variant="primary" size="md" onClick={openModal}>
              Connect wallet
              <ArrowRightIcon size={14} />
            </Button>
            {!isLiveMode && (
              <Button variant="secondary" size="md" onClick={connectFixtureDemo}>
                Demo session
              </Button>
            )}
          </div>
        </RegistrationFrame>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Live RPC Error Strip */}
      {liveReadError && (
        <ReadErrorStrip
          message="Could not read live balances, NAV, or pool liquidity from Stellar Testnet."
          onRetry={retryLiveReads}
        />
      )}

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

      {/* Existing live loan notice */}
      {hasExistingLiveLoan && activeLoanQuery.data && (
        <RegistrationFrame surface="vellum" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="font-mono-label text-gilt-600">ACTIVE LOAN OPEN</span>
            <p className="text-[14px] text-ink">
              Loan #{activeLoanQuery.data.loanId} is already active on your Oriel account. Use
              Borrow more in the Vault to draw additional test USDC against it.
            </p>
          </div>
          <Button variant="primary" size="sm" href="/app">
            Open Vault
            <ArrowRightIcon size={13} />
          </Button>
        </RegistrationFrame>
      )}

      {/* Zero shares in Oriel account in live mode */}
      {hasLiveWallet &&
        !liveDataLoading &&
        !liveReadError &&
        !hasExistingLiveLoan &&
        collateralShares <= 0n && (
          <RegistrationFrame surface="vellum" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="font-mono-label text-muted">NO SHARES IN ORIEL ACCOUNT</span>
              <p className="text-[14px] text-ink">
                Your Oriel account holds 0 test ORSH. Move test shares into your Oriel account first
                to unlock borrowing.
              </p>
            </div>
            <Button variant="primary" size="sm" href="/app">
              Move shares in
              <ArrowRightIcon size={13} />
            </Button>
          </RegistrationFrame>
        )}

      {/* Header Row: 1 title + 1 orienting line + pool cash readout */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-1">
        <div>
          <h1 className="font-display text-[clamp(30px,3vw,42px)] leading-tight text-ink">
            {isLiveMode ? "Borrow test USDC" : "Borrow USDC"}
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-2 tabular-nums">
            {liveDataLoading ? (
              <ValueSkeleton className="h-4 w-72" />
            ) : (
              <>
                Pledge {pledgedSharesFormatted} in place; draw up to {formatUsdc(maxBorrow, 0)}.
              </>
            )}
          </p>
        </div>
        <span className="inline-flex w-fit shrink-0 whitespace-nowrap items-center gap-2 border border-hairline bg-vellum px-3 py-1.5 font-mono text-[11px] text-ink tabular-nums">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", isNavStale ? "bg-danger" : "bg-ok")} />
          <span className="text-muted">Pool cash</span>
          {poolQuery.isLoading ? (
            <ValueSkeleton className="h-3.5 w-20" />
          ) : poolCash !== null ? (
            <span className="font-medium">{formatUsdc(poolCash, 0)}</span>
          ) : (
            <span className="text-muted">Unavailable</span>
          )}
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
                {(isLiveMode
                  ? [
                      { label: "25%", bps: 2500 },
                      { label: "50%", bps: 5000 },
                      { label: "75%", bps: 7500 },
                      { label: "Max 85%", bps: 8500 },
                    ]
                  : [
                      { label: "50%", bps: 5000 },
                      { label: "75%", bps: 7500 },
                      { label: "$1M", bps: 8354 },
                      { label: "Max 85%", bps: 8500 },
                    ]
                ).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={maxBorrow <= 0n}
                    onClick={() => applyTargetLtv(preset.bps)}
                    className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink disabled:opacity-40 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-3 rounded-[var(--r-xs)] border bg-paper px-4 py-3 transition-colors",
                isOverLimit || isOverPoolCash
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
                placeholder="0"
                value={rawInput}
                onChange={(e) => {
                  setSnapAlert(false);
                  editInput(e.target.value);
                  if (step !== "idle") setStep("idle");
                }}
                aria-invalid={isOverLimit || isOverPoolCash || undefined}
                aria-describedby="borrow-limit-note"
                className="w-full min-w-0 bg-transparent font-display-num text-[clamp(34px,3.8vw,48px)] leading-none text-ink focus:outline-none"
              />
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted shrink-0">
                {isLiveMode ? "test USDC" : "USDC"}
              </span>
            </div>

            {isOverPoolCash && poolCash !== null && (
              <p className="border border-oxblood/40 bg-danger-fill/60 px-3.5 py-2 font-mono text-[11.5px] text-ink tabular-nums">
                <strong className="text-oxblood">PoolCashLow (#304)</strong> · Pool has{" "}
                {formatUsdc(poolCash, 2)} available right now.
              </p>
            )}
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
            <div className="space-y-4">
              {/* Optional pre-borrow Protect line (must happen before borrowing) */}
              {!hasExistingLiveLoan && hasLiveCollateral && (
                autopilotQuery.data?.enabled ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border border-ok/35 bg-ok-fill/35 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <WaxSeal label="Protect armed" tone="ok" size="sm" />
                      <span className="font-mono text-[11.5px] text-ink tabular-nums">
                        {formatUsdc(autopilotQuery.data.buffer, 2)} buffer at{" "}
                        {formatBps(Math.max(autopilotQuery.data.warningBps, DEFAULT_PROTECT_WARNING_BPS))} LTV
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProtectDrawerOpen(true)}
                      className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-ink underline underline-offset-4 hover:text-gilt-600 cursor-pointer"
                    >
                      View rule
                    </button>
                  </div>
                ) : protectSkipped ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border border-hairline bg-paper px-3.5 py-2 font-mono text-[11px] text-muted">
                    <span>Skipped Protect for now.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setProtectSkipped(false);
                        setProtectDrawerOpen(true);
                      }}
                      className="text-ink underline underline-offset-4 hover:text-gilt-600 cursor-pointer"
                    >
                      Arm Protect first
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-hairline bg-paper px-4 py-3">
                    <div className="space-y-0.5 min-w-0">
                      <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-gilt-600">
                        Optional · before borrowing
                      </span>
                      <p className="text-[13px] text-ink">
                        <strong>Arm Protect first</strong> to reserve a USDC rescue buffer. It
                        cannot be armed after a loan opens.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setProtectDrawerOpen(true)}
                      >
                        Arm Protect first
                      </Button>
                      <button
                        type="button"
                        onClick={() => setProtectSkipped(true)}
                        className="px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted hover:text-ink cursor-pointer"
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                )
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-hairline">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!canProceed}
                  disabledReason={
                    isNavStale
                      ? "NAV is stale (#302)."
                      : hasExistingLiveLoan
                        ? "Close or use Borrow more on your existing loan in the Vault."
                        : !hasLiveCollateral
                          ? "Move test ORSH into your Oriel account first."
                          : isOverPoolCash
                            ? "Exceeds available pool cash."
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
                  0.25% origination · {aprText ? `${aprText} APR` : "Loading APR..."}
                </span>
              </div>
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
                Test USDC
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
              navText={navPrice !== null ? `$${formatNav(navPrice)}` : "--"}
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
                <dd className="font-mono font-medium text-bone tabular-nums">
                  {aprText ?? <ValueSkeleton surface="dark" className="h-4 w-14" />}
                </dd>
              </div>
            </dl>
          </RegistrationFrame>
        </aside>
      </div>

      {/* Optional Arm Protect Drawer (keeps Borrow amounts intact) */}
      <ProtectBorrowDrawer
        open={protectDrawerOpen}
        onClose={() => setProtectDrawerOpen(false)}
        onSkip={() => {
          setProtectDrawerOpen(false);
          setProtectSkipped(true);
        }}
        sharesRaw={collateralShares}
        projectedDebtRaw={totalDebt}
        navRaw={safeNavPrice > 0n ? safeNavPrice : 10_000_000n}
        policy={autopilotQuery.data ?? null}
        policyLoading={hasLiveWallet && autopilotQuery.isLoading}
        policyError={hasLiveWallet && autopilotQuery.isError}
        onRetryPolicy={() => void autopilotQuery.refetch()}
        accountUsdcRaw={
          usePreviewCollateral
            ? 6_000n * USDC_UNIT
            : hasLiveWallet
              ? (accountBalancesQuery.data?.usdc ?? null)
              : null
        }
        accountUsdcLoading={hasLiveWallet && accountBalancesQuery.isLoading}
        accountUsdcError={hasLiveWallet && accountBalancesQuery.isError}
        checkBalance={hasLiveWallet || usePreviewCollateral}
        actionBusy={ownerCall.state.phase === "building" || ownerCall.state.phase === "submitting"}
        onSubmitArm={(req) => {
          if (isLiveMode) {
            if (!session || isFixtureSession) {
              openModal();
              return;
            }
            void ownerCall.simulate(req);
            return;
          }
          setProtectDrawerOpen(false);
          push({
            title: "Protect arming preview",
            description: "Connect a Stellar wallet on testnet to sign Arm Protect.",
            tone: "info",
          });
        }}
      />

      {/* Shared Review / Refusal / Signing / Receipt Sheet */}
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
