"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import {
  useClientQueryParam,
  useOrielAccount,
  useOrielManifest,
  useOrielNav,
  useOrielPool,
  useOrielPosition,
  useOrielScenario,
  useOwnerCallAction,
} from "../../lib/data/hooks";
import type { OwnerCallState } from "../../lib/data/owner-call-machine";
import { V03_FOUNDER, V03_MANIFEST } from "../../lib/data/v03-proofs";
import { useWallet } from "../../lib/data/wallet-context";
import { contractExplorerUrl, txExplorerUrl } from "../../lib/explorer";
import {
  computeLiquidationNav,
  computeLtvBps,
  formatBps,
  formatNav,
  formatShares,
  formatUnits,
  formatUsdc,
  parseUnits,
  shortenAddress,
} from "../../lib/format";
import { RegistrationFrame, WaxSeal } from "../engraving";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";
import { CustodyTopologyPlate } from "./CustodyTopologyPlate";
import { NavVernierScrubber } from "./NavVernierScrubber";
import {
  buildPreviewOwnerCallState,
  type OwnerCallPreviewMode,
  OwnerCallSheet,
} from "./OwnerCallSheet";

type VaultTab = "activity" | "safety" | "autopilot";
type ActionPanelMode = "repay" | "collateral";

interface ActivityItem {
  beatId: FixtureBeatId;
  title: string;
  value: string;
  outcome: "success" | "blocked";
  txHash: string;
  ledger: number | null;
}

const LEDGER_ACTIVITY: ReadonlyArray<ActivityItem> = [
  {
    beatId: "B04",
    title: "Loan #1 opened · 1,200,000 ORSH pledged in place",
    value: "+1,000,000 USDC",
    outcome: "success",
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    ledger: 6316889,
  },
  {
    beatId: "B05",
    title: "Outbound 100,000 ORSH transfer refused",
    value: "LienActive #100",
    outcome: "blocked",
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    ledger: 6316891,
  },
  {
    beatId: "B03",
    title: "Unregistered lookalike ORSH token refused",
    value: "UnknownIssuer #300",
    outcome: "blocked",
    txHash: "",
    ledger: null,
  },
  {
    beatId: "B06",
    title: "NAV marked to $0.9550 · warning zone",
    value: "87.47% LTV",
    outcome: "success",
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    ledger: 6316893,
  },
  {
    beatId: "B09",
    title: "Atomic foreclosure settled · $0 bad debt",
    value: "40,177.45 ORSH kept",
    outcome: "success",
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    ledger: 6316900,
  },
];

const PREVIEW_MODES: ReadonlyArray<OwnerCallPreviewMode> = [
  "ready",
  "refused",
  "signing",
  "submitting",
  "landed",
  "timeout",
];

export interface VaultScreenProps {
  manifest: ArtManifest;
}

/**
 * Engraved Vault Instrument (/app):
 * - In testnet mode: Repay, Repay and close, Move out (TransferAsset / WithdrawFree),
 *   Add collateral, and Release collateral run through useOwnerCallAction() + OwnerCallSheet.
 * - In fixture mode: preserves Demo data replay and opens the calm LienActive #100 certificate
 *   when testing a locked move out.
 */
export function VaultScreen({ manifest }: VaultScreenProps) {
  const devState = useClientQueryParam("state");
  const tabParam = useClientQueryParam("tab");
  const sheetParam = useClientQueryParam("sheet");
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { mode, activeBeat, setActiveBeat, openConsole } = useAppSession();
  const { session, isFixtureSession, derivedOrielAddress, openModal, connectFixtureDemo } =
    useWallet();
  const ownerCall = useOwnerCallAction();
  const { push } = useToast();

  const isLiveMode = mode === "testnet";

  const effectiveBeat: FixtureBeatId =
    devState === "at-risk"
      ? "B06"
      : devState === "foreclosable"
        ? "B08"
        : devState === "foreclosed"
          ? "B09"
          : devState === "empty"
            ? "B02b"
            : activeBeat;

  const { data: account } = useOrielAccount(effectiveBeat);
  const { data: position } = useOrielPosition(effectiveBeat);
  const { data: nav } = useOrielNav(effectiveBeat);
  const { data: pool } = useOrielPool(effectiveBeat);

  const [tab, setTab] = useState<VaultTab>("activity");
  const [actionPanel, setActionPanel] = useState<ActionPanelMode>("repay");
  const [repayAmount, setRepayAmount] = useState("250000");
  const [collateralDelta, setCollateralDelta] = useState("50000");
  const [scrubState, setScrubState] = useState<{ beat: FixtureBeatId; nav: number } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [lookalikeBlocked, setLookalikeBlocked] = useState(false);
  const [demoRefusalSheet, setDemoRefusalSheet] = useState<OwnerCallState | null>(null);
  const [previewDismissed, setPreviewDismissed] = useState(false);

  const scrubNav = scrubState?.beat === effectiveBeat ? scrubState.nav : null;

  useEffect(() => {
    if (tabParam === "autopilot") setTab("autopilot");
    else if (tabParam === "refusals") setTab("safety");
  }, [tabParam]);

  const isDisconnected = devState === "disconnected";
  const showConnectedDemo = !isDisconnected && (Boolean(session) || devState !== null || true);

  const isForeclosed =
    devState === "foreclosed" ||
    position?.closeReason === "Foreclosed" ||
    position?.closeReason === "ForeclosedBadDebt" ||
    (!isLiveMode && (effectiveBeat === "B09" || effectiveBeat === "B10"));
  const isEmpty = devState === "empty" || (!position && !isForeclosed);
  const hasOpenLoan = Boolean(position && position.closeReason === null && !isEmpty && !isForeclosed);
  const activeLoanId = position?.id ?? null;

  const sharesRaw = isEmpty
    ? isLiveMode && session?.owner === V03_FOUNDER.owner
      ? V03_FOUNDER.orshBalance
      : 12_000_000_000_000n
    : isForeclosed
      ? 401_774_500_000n
      : (position?.pledgedShares ?? 12_000_000_000_000n);

  const anchoredNavRaw = nav?.price ?? 10_000_000n;
  const anchoredNavFloat = Number(anchoredNavRaw) / 10_000_000;
  const isScrubbing = scrubNav !== null && Math.abs(scrubNav - anchoredNavFloat) > 0.0005;
  const displayNavRaw = isScrubbing
    ? BigInt(Math.round(scrubNav * 10_000_000))
    : anchoredNavRaw;
  const displayNavFloat = Number(displayNavRaw) / 10_000_000;

  const collateralUsd = (sharesRaw * displayNavRaw) / 10_000_000n;
  const debtRaw = hasOpenLoan ? (position?.debt ?? 10_025_000_000_000n) : 0n;
  const principalRaw = hasOpenLoan ? (isLiveMode ? debtRaw : 10_000_000_000_000n) : 0n;
  const maxLineUsd = (collateralUsd * 8500n) / 10_000n;
  const headroomUsd = maxLineUsd > debtRaw ? maxLineUsd - debtRaw : 0n;

  const ltvBps = hasOpenLoan
    ? isScrubbing
      ? computeLtvBps(debtRaw, sharesRaw, displayNavRaw)
      : (position?.ltvBps ?? 8354)
    : 0;
  const ltvNum = ltvBps / 100;

  const liqNavRaw = hasOpenLoan ? computeLiquidationNav(debtRaw, sharesRaw, 9000) : 0n;
  const warnNavRaw = hasOpenLoan ? computeLiquidationNav(debtRaw, sharesRaw, 8700) : 0n;
  const liqNavFloat = Number(liqNavRaw) / 10_000_000;
  const warnNavFloat = Number(warnNavRaw) / 10_000_000;

  const navBufferPct =
    hasOpenLoan && displayNavRaw > 0n
      ? ((Number(displayNavRaw) - Number(liqNavRaw)) / Number(displayNavRaw)) * 100
      : null;

  const pledgedDisplay = formatShares(sharesRaw, isForeclosed ? 2 : 0);
  const collateralUsdDisplay = `$${formatUnits(collateralUsd, { maxFractionDigits: 0 })}`;
  const principalDisplay = `$${formatUnits(principalRaw, { maxFractionDigits: 0 })}`;
  const navDisplay = `$${formatNav(displayNavRaw)}`;
  const liqNavDisplay = hasOpenLoan ? `$${formatNav(liqNavRaw)}` : "None";
  const borrowAprText = formatBps(pool?.aprBps ?? 500);

  const repayParsed = useMemo(() => {
    const raw = parseUnits(repayAmount, 7) ?? 0n;
    return raw > debtRaw ? debtRaw : raw;
  }, [repayAmount, debtRaw]);
  const projectedDebt = debtRaw > repayParsed ? debtRaw - repayParsed : 0n;
  const projectedLtvBps = hasOpenLoan
    ? computeLtvBps(projectedDebt, sharesRaw, displayNavRaw)
    : 0;
  const projectedLtvNum = hasOpenLoan && repayParsed > 0n ? projectedLtvBps / 100 : null;
  const releasesLien = hasOpenLoan && projectedDebt === 0n && repayParsed > 0n;

  const collateralDeltaParsed = useMemo(() => parseUnits(collateralDelta, 7) ?? 0n, [collateralDelta]);

  let statusLabel = "Healthy";
  let statusTone: "ok" | "ochre" | "oxblood" | "ink" = "ok";
  if (isEmpty) {
    statusLabel = "Unpledged";
    statusTone = "ink";
  } else if (isForeclosed) {
    statusLabel = "Settled";
    statusTone = "ok";
  } else if (ltvNum >= 90) {
    statusLabel = "Foreclosable";
    statusTone = "oxblood";
  } else if (ltvNum >= 87) {
    statusLabel = "Warning";
    statusTone = "ochre";
  }

  const orielAddress =
    derivedOrielAddress ??
    account?.address ??
    (isLiveMode ? V03_FOUNDER.account : fixtureScenario.account);
  const fundIssuerShort = shortenAddress(
    isLiveMode
      ? V03_MANIFEST.assets.fundShare.issuer
      : fixtureManifest.assets.fundShare.issuer,
    6,
    4,
  );

  if (isDisconnected || !showConnectedDemo) {
    return (
      <RegistrationFrame
        surface="basalt"
        tickTone="gilt"
        padded={false}
        data-surface="basalt"
        className="overflow-hidden bg-basalt grid grid-cols-1 lg:grid-cols-12"
      >
        <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[440px] overflow-hidden">
          <Art id="A17" manifest={manifest} fill priority sizes="(min-width: 1024px) 50vw, 100vw" />
          <div className="absolute inset-0 bg-gradient-to-t from-basalt via-basalt/45 to-transparent" />
        </div>
        <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-5">
          <span className="font-mono-label text-gilt-200">SELF-CUSTODY VAULT</span>
          <h1 className="font-display text-[clamp(34px,3.6vw,48px)] leading-[1.02] text-bone">
            Connect wallet to open your account.
          </h1>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button variant="inverted" size="md" onClick={openModal}>
              Connect wallet
              <ArrowRightIcon size={14} />
            </Button>
            <Button variant="inverted-secondary" size="md" onClick={connectFixtureDemo}>
              Demo session
            </Button>
          </div>
        </div>
      </RegistrationFrame>
    );
  }

  const copyOriel = async () => {
    try {
      await navigator.clipboard.writeText(orielAddress);
      setCopiedAddr(true);
      push({
        title: "Account address copied",
        description: shortenAddress(orielAddress, 8, 6),
        tone: "info",
      });
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const ensureLiveWallet = (): boolean => {
    if (!session || isFixtureSession) {
      openModal();
      return false;
    }
    return true;
  };

  const handleRepayAction = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || !activeLoanId) return;
      if (releasesLien) {
        void ownerCall.simulate({
          kind: "repay_and_close",
          loanId: activeLoanId,
          maxAmount: repayAmount,
        });
      } else {
        void ownerCall.simulate({
          kind: "repay",
          loanId: activeLoanId,
          amount: repayAmount,
        });
      }
      return;
    }

    setActionBusy(true);
    window.setTimeout(() => {
      setActionBusy(false);
      push({
        title: `Repayment simulated: ${formatUsdc(repayParsed, 0)}`,
        description: releasesLien
          ? "Full payoff releases the lien on all 1,200,000 ORSH."
          : `LTV moves from ${ltvNum.toFixed(1)}% to ${(projectedLtvBps / 100).toFixed(1)}%.`,
        tone: "ok",
      });
    }, 360);
  };

  const handleAddCollateral = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || !activeLoanId) return;
      void ownerCall.simulate({
        kind: "add_collateral",
        loanId: activeLoanId,
        amount: collateralDelta,
      });
      return;
    }
    push({
      title: `Add collateral simulated: ${collateralDelta} ORSH`,
      description: "Demo data preview. Connect a wallet on testnet to pledge additional shares.",
      tone: "info",
    });
  };

  const handleReleaseCollateral = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || !activeLoanId) return;
      void ownerCall.simulate({
        kind: "release_collateral",
        loanId: activeLoanId,
        amount: collateralDelta,
      });
      return;
    }
    push({
      title: `Release collateral simulated: ${collateralDelta} ORSH`,
      description: "Unpledged shares stay inside your Oriel account.",
      tone: "info",
    });
  };

  const handleTestLienRefusal = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || !session) return;
      // Simulates transferring pledged ORSH out via TransferAsset -> triggers real LienActive #100
      void ownerCall.simulate({
        kind: "transfer_asset",
        asset: V03_MANIFEST.assets.fundShare.contractId,
        to: session.owner,
        amount: "100000",
      });
      return;
    }

    // Fixture mode: render the calm LienActive #100 refusal proof certificate (not an error toast)
    setDemoRefusalSheet(buildPreviewOwnerCallState("refused"));
  };

  const handleMoveOutFree = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet()) return;
      const freeStr = formatUnits(sharesRaw, {
        decimals: 7,
        maxFractionDigits: 7,
      }).replaceAll(",", "");
      // Unpledged shares move back to immutable owner via buildWithdrawFree
      void ownerCall.simulate({
        kind: "withdraw_free",
        asset: V03_MANIFEST.assets.fundShare.contractId,
        amount: freeStr,
      });
      return;
    }

    setActiveBeat("B10");
    push({
      title: "Residual shares withdrawn",
      description: "40,177.45 ORSH transferred out at ledger 6316902.",
      href: txExplorerUrl("0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492"),
      tone: "ok",
    });
  };

  const triggerIssuerRefusal = () => {
    setLookalikeBlocked(true);
    push({
      title: "Unregistered issuer refused (#300)",
      description: "Lookalike ORSH failed issuer verification before signing.",
      tone: "danger",
    });
  };

  const previewSheetState =
    !previewDismissed &&
    sheetParam &&
    PREVIEW_MODES.includes(sheetParam as OwnerCallPreviewMode)
      ? buildPreviewOwnerCallState(sheetParam as OwnerCallPreviewMode)
      : null;

  const activeSheetState =
    ownerCall.state.phase !== "idle"
      ? ownerCall.state
      : demoRefusalSheet ?? previewSheetState;

  return (
    <div className="space-y-5">
      {/* Threshold Alert Strip */}
      {hasOpenLoan && ltvNum >= 87 && (
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:items-center justify-between gap-4 border px-5 py-3.5",
            ltvNum >= 90
              ? "border-oxblood bg-oxblood text-bone"
              : "border-ochre-text/40 bg-ochre text-ochre-ink",
          )}
        >
          <p className="font-mono text-[12px] tabular-nums">
            {ltvNum >= 90
              ? `NAV ${navDisplay} · ${ltvNum.toFixed(1)}% LTV crossed 90% foreclosure threshold.`
              : `NAV ${navDisplay} · ${ltvNum.toFixed(1)}% LTV entered 87% warning threshold.`}
          </p>
          <Button
            variant={ltvNum >= 90 ? "inverted" : "primary"}
            size="sm"
            onClick={() => openConsole(ltvNum >= 90 ? "keeper" : "issuer")}
          >
            {ltvNum >= 90 ? "Open keeper" : "Open issuer"}
          </Button>
        </div>
      )}

      {/* ROW 1: BASALT POSITION PLATE (7 COLS) + LOAN HEALTH & ACTIONS PLATE (5 COLS) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <RegistrationFrame
          surface="basalt"
          tickTone="gilt"
          data-surface="basalt"
          aria-label="Position summary"
          className="xl:col-span-7 relative overflow-hidden bg-basalt flex flex-col justify-between gap-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.13]"
            style={{
              maskImage:
                "radial-gradient(ellipse 70% 80% at 90% 30%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.3) 55%, transparent 100%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 70% 80% at 90% 30%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.3) 55%, transparent 100%)",
            }}
          >
            <Art id="A17" manifest={manifest} fill priority sizes="(min-width: 1280px) 55vw, 100vw" />
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <WaxSeal
              label={statusLabel}
              tone={statusTone === "ok" || statusTone === "ink" ? "bone" : statusTone}
              size="sm"
              className={cn(
                statusTone === "ok" && "text-ok-dark [&>svg_*]:stroke-ok-dark",
                statusTone === "ochre" && "text-gilt-200 [&>svg_*]:stroke-gilt-200",
                statusTone === "oxblood" && "text-danger-dark [&>svg_*]:stroke-danger-dark",
              )}
            />

            <div className="inline-flex items-center gap-2 border border-bone/15 bg-basalt-2/80 px-2.5 py-1 font-mono text-[11px] text-bone-muted tabular-nums">
              <span>ACCT</span>
              <a
                href={contractExplorerUrl(orielAddress)}
                target="_blank"
                rel="noreferrer noopener"
                className="text-bone hover:text-gilt-200 transition-colors"
              >
                {shortenAddress(orielAddress, 6, 4)}
              </a>
              <button
                type="button"
                onClick={() => void copyOriel()}
                aria-label="Copy account address"
                className="text-bone-muted hover:text-bone cursor-pointer"
              >
                {copiedAddr ? <CheckIcon size={12} className="text-ok-dark" /> : <CopyIcon size={12} />}
              </button>
            </div>
          </div>

          <div className="relative z-10 space-y-2">
            <span className="block font-mono-label text-bone-muted">
              {isForeclosed ? "RESIDUAL COLLATERAL · ORSH" : "PLEDGED COLLATERAL · ORSH"}
            </span>
            <h1 className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              <Odometer
                value={collateralUsdDisplay}
                triggerOnView={false}
                className="font-display-num text-[clamp(42px,4.8vw,60px)] leading-none text-bone"
              />
              <span className="font-mono text-[14px] font-medium text-gilt-200 tabular-nums">
                {pledgedDisplay} ORSH
              </span>
            </h1>
            <p className="font-mono text-[11.5px] text-bone-muted tabular-nums">
              NAV {navDisplay} · Issuer {fundIssuerShort} · Simulated share
            </p>
          </div>

          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-bone/12 py-4">
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Debt
              </span>
              <span className="mt-1 block font-mono text-[20px] font-medium text-bone tabular-nums">
                {hasOpenLoan ? `$${formatUnits(debtRaw, { maxFractionDigits: 0 })}` : "$0"}
              </span>
              <span className="block font-mono text-[11px] text-bone-muted tabular-nums">
                {hasOpenLoan
                  ? activeLoanId
                    ? `Loan #${activeLoanId} · ${principalDisplay}`
                    : `Principal ${principalDisplay}`
                  : "Settled"}
              </span>
            </div>

            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Headroom
              </span>
              <span className="mt-1 block font-mono text-[20px] font-medium text-gilt-200 tabular-nums">
                ${formatUnits(headroomUsd, { maxFractionDigits: 0 })}
              </span>
              <span className="block font-mono text-[11px] text-bone-muted tabular-nums">
                85% cap · {borrowAprText} APR
              </span>
            </div>

            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                NAV buffer
              </span>
              <span
                className={cn(
                  "mt-1 block font-mono text-[20px] font-medium tabular-nums",
                  navBufferPct === null
                    ? "text-ok-dark"
                    : navBufferPct <= 0
                      ? "text-danger-dark"
                      : navBufferPct < 4
                        ? "text-gilt-200"
                        : "text-ok-dark",
                )}
              >
                {navBufferPct === null
                  ? "No debt"
                  : navBufferPct <= 0
                    ? "Threshold hit"
                    : `-${navBufferPct.toFixed(1)}%`}
              </span>
              <span className="block font-mono text-[11px] text-bone-muted tabular-nums">
                {hasOpenLoan ? `Liquidation ${liqNavDisplay}` : "No foreclosure risk"}
              </span>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-3">
            <Link
              href="/app/borrow"
              className="inline-flex min-h-10 items-center gap-2 rounded-[var(--r-xs)] bg-gilt-200 px-5 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink transition-colors duration-[var(--d-press)] hover:bg-gilt-50 active:scale-[0.98]"
            >
              <span>{hasOpenLoan ? "Borrow more" : "Borrow USDC"}</span>
              <ArrowRightIcon size={13} />
            </Link>

            <a
              href="#quick-repay-box"
              className="inline-flex min-h-10 items-center rounded-[var(--r-xs)] border border-bone/25 px-4 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-bone transition-colors duration-[var(--d-press)] hover:border-bone hover:bg-bone/10"
            >
              Repay
            </a>

            <Link
              href="/app/proof"
              className="ml-auto hidden sm:inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-bone-muted hover:text-gilt-200 transition-colors"
            >
              <span>12 receipts</span>
              <ArrowRightIcon size={12} />
            </Link>
          </div>
        </RegistrationFrame>

        {/* RIGHT 5 COLS: LOAN HEALTH & REPAY / COLLATERAL CONTROLS */}
        <aside id="quick-repay-box" className="xl:col-span-5 flex">
          <RegistrationFrame
            surface="vellum"
            className="flex flex-1 flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-[22px] leading-tight text-ink">
                  Loan health
                </h2>
                <span className="font-mono text-[11.5px] text-muted tabular-nums">
                  {borrowAprText} APR
                </span>
              </div>

              <AstrolabeDial
                ltvPercent={ltvNum}
                projectedLtvPercent={actionPanel === "repay" ? projectedLtvNum : null}
                previewBadge={isScrubbing ? "Simulated NAV" : "LTV"}
                statusLabel={statusLabel}
                statusTone={statusTone}
                navText={navDisplay}
                liquidationNavText={liqNavDisplay}
                surface="light"
              />
            </div>

            <div className="border-t border-hairline pt-4 space-y-3">
              {hasOpenLoan ? (
                <>
                  {/* Compact Repay / Collateral Mode Switcher */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-4" role="tablist">
                      {(
                        [
                          { id: "repay", label: "Repay" },
                          { id: "collateral", label: "Collateral" },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="tab"
                          aria-selected={actionPanel === m.id}
                          onClick={() => setActionPanel(m.id)}
                          className={cn(
                            "pb-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] border-b transition-colors cursor-pointer",
                            actionPanel === m.id
                              ? "border-ink text-ink"
                              : "border-transparent text-muted hover:text-ink",
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {actionPanel === "repay" && (
                      <div className="flex items-center gap-1">
                        {[
                          { label: "25%", val: formatUnits(debtRaw / 4n, { maxFractionDigits: 2 }).replaceAll(",", "") },
                          { label: "50%", val: formatUnits(debtRaw / 2n, { maxFractionDigits: 2 }).replaceAll(",", "") },
                          { label: "Full", val: formatUnits(debtRaw, { maxFractionDigits: 2 }).replaceAll(",", "") },
                        ].map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => setRepayAmount(p.val)}
                            className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-0.5 font-mono text-[10.5px] text-ink transition-colors hover:border-ink cursor-pointer"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {actionPanel === "repay" ? (
                    <>
                      <div className="flex items-center gap-2 rounded-[var(--r-xs)] border border-hairline bg-paper px-3 py-2 focus-within:border-ink transition-colors">
                        <span className="font-display-num text-[22px] text-muted">$</span>
                        <input
                          id="quick-repay-input"
                          type="text"
                          inputMode="decimal"
                          aria-label="Repay USDC amount"
                          value={repayAmount}
                          onChange={(e) => setRepayAmount(e.target.value)}
                          className="w-full min-w-0 bg-transparent font-display-num text-[28px] leading-none text-ink focus:outline-none"
                        />
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted shrink-0">
                          USDC
                        </span>
                      </div>

                      <Button
                        variant="primary"
                        size="md"
                        loading={actionBusy}
                        disabled={repayParsed <= 0n}
                        disabledReason="Enter an amount above 0."
                        onClick={handleRepayAction}
                        className="w-full"
                      >
                        {releasesLien
                          ? `Repay & close (${formatUsdc(repayParsed, 0)})`
                          : `Repay ${formatUsdc(repayParsed, 0)}`}
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 rounded-[var(--r-xs)] border border-hairline bg-paper px-3 py-2 focus-within:border-ink transition-colors">
                        <input
                          id="collateral-delta-input"
                          type="text"
                          inputMode="decimal"
                          aria-label="ORSH share amount"
                          value={collateralDelta}
                          onChange={(e) => setCollateralDelta(e.target.value)}
                          className="w-full min-w-0 bg-transparent font-display-num text-[28px] leading-none text-ink focus:outline-none"
                        />
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted shrink-0">
                          ORSH
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={collateralDeltaParsed <= 0n}
                          onClick={handleAddCollateral}
                          className="w-full"
                        >
                          Add collateral
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={collateralDeltaParsed <= 0n}
                          onClick={handleReleaseCollateral}
                          className="w-full"
                        >
                          Release
                        </Button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <p className="font-mono text-[11.5px] text-ink-2 tabular-nums">
                    $0 debt · {pledgedDisplay} ORSH unlocked.
                  </p>
                  <Button variant="primary" size="md" href="/app/borrow" className="w-full">
                    Borrow USDC
                    <ArrowRightIcon size={13} />
                  </Button>
                </div>
              )}
            </div>
          </RegistrationFrame>
        </aside>
      </div>

      {/* ROW 2: CUSTODY PLATE (6 COLS) + NAV STRESS VERNIER (6 COLS) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <CustodyTopologyPlate
          manifest={manifest}
          orielAddress={orielAddress}
          pledgedDisplay={pledgedDisplay}
          principalDisplay={principalDisplay}
          hasOpenLoan={hasOpenLoan}
          isForeclosed={isForeclosed}
          ltvPercent={ltvNum}
          onTestLienRefusal={handleTestLienRefusal}
          onSimulateMoveOut={handleMoveOutFree}
        />

        <NavVernierScrubber
          anchoredNav={anchoredNavFloat}
          activeNav={displayNavFloat}
          isScrubbing={isScrubbing}
          liqNav={liqNavFloat}
          warnNav={warnNavFloat}
          ltvPercent={ltvNum}
          hasOpenLoan={hasOpenLoan}
          activeBeat={effectiveBeat}
          onScrubNav={(nextNav) => setScrubState({ beat: effectiveBeat, nav: nextNav })}
          onResetScrub={() => setScrubState(null)}
          onSelectBeat={(beat) => {
            setScrubState(null);
            setActiveBeat(beat);
          }}
        />
      </div>

      {/* ROW 3: LEDGER / REFUSALS / AUTOPILOT */}
      <RegistrationFrame
        surface="vellum"
        padded={false}
        aria-label="Account ledger and policy"
        className="overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline px-5 sm:px-6">
          <div className="flex items-center gap-6" role="tablist">
            {(
              [
                { id: "activity", label: "Ledger" },
                { id: "safety", label: "Refusals" },
                { id: "autopilot", label: "Autopilot" },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors duration-[var(--d-press)] cursor-pointer",
                    active
                      ? "border-ink text-ink"
                      : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <Link
            href="/app/proof"
            className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted hover:text-ink transition-colors"
          >
            <span>All receipts</span>
            <ArrowRightIcon size={12} />
          </Link>
        </div>

        {tab === "activity" && (
          <ul className="divide-y divide-hairline">
            {LEDGER_ACTIVITY.map((row) => {
              const isCurrent = row.beatId === effectiveBeat;
              return (
                <li
                  key={row.beatId}
                  className={cn(
                    "flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-5 sm:px-6 py-3.5 transition-colors",
                    isCurrent ? "bg-paper" : "hover:bg-paper/55",
                  )}
                >
                  <div className="flex items-baseline gap-3.5 min-w-0">
                    <span className="font-mono text-[11px] text-muted tabular-nums shrink-0 w-8">
                      {row.beatId}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setScrubState(null);
                        setActiveBeat(row.beatId);
                      }}
                      className="text-left text-[13.5px] font-medium text-ink hover:text-gilt-600 transition-colors truncate cursor-pointer"
                    >
                      {row.title}
                    </button>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-5 pl-11 sm:pl-0 shrink-0 font-mono text-[11.5px] tabular-nums">
                    <span
                      className={cn(
                        row.outcome === "blocked" ? "text-oxblood font-medium" : "text-ink",
                      )}
                    >
                      {row.value}
                    </span>

                    {row.txHash ? (
                      <a
                        href={txExplorerUrl(row.txHash)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.07em] text-muted hover:text-ink"
                      >
                        <span>{row.ledger}</span>
                        <ArrowUpRightIcon size={12} />
                      </a>
                    ) : (
                      <span className="text-[10.5px] uppercase tracking-[0.07em] text-muted">
                        Preflight
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {tab === "safety" && (
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-hairline">
            <div className="p-5 sm:p-6 space-y-3">
              <WaxSeal label="LienActive" code="#100" tone="oxblood" size="sm" />
              <h3 className="font-display text-[22px] text-ink">
                Your shares cannot leave while the loan is open
              </h3>
              <Button variant="danger" size="sm" onClick={handleTestLienRefusal}>
                Simulate transfer refusal
              </Button>
            </div>

            <div className="p-5 sm:p-6 space-y-3">
              <WaxSeal label="UnknownIssuer" code="#300" tone="oxblood" size="sm" />
              <h3 className="font-display text-[22px] text-ink">
                Issuer pinned to {fundIssuerShort}
              </h3>
              {lookalikeBlocked && (
                <p className="font-mono text-[11.5px] text-oxblood">
                  Refused lookalike ORSH (GB6HRE...4EL3) before signing.
                </p>
              )}
              <Button variant="secondary" size="sm" onClick={triggerIssuerRefusal}>
                Simulate lookalike check
              </Button>
            </div>
          </div>
        )}

        {tab === "autopilot" && (
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-9 space-y-4">
              <span className="font-mono-label text-muted">TIER 1 · RESCUE BUFFER</span>
              <h3 className="font-display text-[24px] leading-tight text-ink">
                Scoped helper repays at 87% LTV; zero withdraw authority.
              </h3>
              <div className="grid grid-cols-3 border border-hairline divide-x divide-hairline bg-paper">
                <div className="p-3">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    Trigger
                  </span>
                  <span className="mt-1 block font-mono text-[15px] font-medium text-ink tabular-nums">
                    87.0% LTV
                  </span>
                </div>
                <div className="p-3">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    Buffer
                  </span>
                  <span className="mt-1 block font-mono text-[15px] font-medium text-ink tabular-nums">
                    $20,000
                  </span>
                </div>
                <div className="p-3">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    Withdraw cap
                  </span>
                  <span className="mt-1 block font-mono text-[15px] font-medium text-ok tabular-nums">
                    0%
                  </span>
                </div>
              </div>
            </div>
            <div className="lg:col-span-3 flex justify-center">
              <div className="w-[128px]">
                <Art id="A18" manifest={manifest} sizes="128px" />
              </div>
            </div>
          </div>
        )}
      </RegistrationFrame>

      {/* Shared LD-15 Review / Refusal Proof Moment / Receipt Sheet */}
      {activeSheetState && (
        <OwnerCallSheet
          state={activeSheetState}
          proofHref={
            activeSheetState.phase === "review" &&
            activeSheetState.outcome === "refused" &&
            activeSheetState.refusal.code === 100
              ? txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c")
              : null
          }
          onApprove={() => {
            if (ownerCall.state.phase !== "idle") {
              void ownerCall.approveAndSubmit();
            }
          }}
          onCancel={() => {
            if (ownerCall.state.phase !== "idle") {
              ownerCall.cancel();
            } else if (demoRefusalSheet) {
              setDemoRefusalSheet(null);
            } else {
              setPreviewDismissed(true);
            }
          }}
        />
      )}
    </div>
  );
}
