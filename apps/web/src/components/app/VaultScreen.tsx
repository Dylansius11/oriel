"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import {
  useClientQueryParam,
  useDevStateParam,
  useOnboardStatus,
  useOrielAccount,
  useOrielAutopilot,
  useOrielBalances,
  useOrielManifest,
  useOrielNav,
  useOrielPool,
  useOrielPosition,
  useOrielScenario,
  useOwnerCallAction,
  usePreviewQueryParam,
} from "../../lib/data/hooks";
import type { OwnerCallState } from "../../lib/data/owner-call-machine";
import { V03_MANIFEST } from "../../lib/data/v03-proofs";
import { useWallet } from "../../lib/data/wallet-context";
import { formatAmount7Plain, ORIEL_PREVIEW_ENABLED, resolveMoveInState } from "../../lib/data/wave1-logic";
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
  shortenHash,
} from "../../lib/format";
import { RegistrationFrame, WaxSeal } from "../engraving";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../ui/LiveDataPrimitives";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";
import { CustodyTopologyPlate } from "./CustodyTopologyPlate";
import { MoveInFlow } from "./MoveInFlow";
import {
  MoveInPreview,
  parseMoveInPreviewMode,
  resolveSheetPreviewState,
  resolveVaultPreviewSnapshot,
} from "./MoveInPreview";
import { NavVernierScrubber } from "./NavVernierScrubber";
import { buildPreviewOwnerCallState, OwnerCallSheet } from "./OwnerCallSheet";
import { VaultBorrowMorePanel } from "./VaultBorrowMorePanel";
import { VaultRepayPanel } from "./VaultRepayPanel";

type VaultTab = "activity" | "safety" | "autopilot";
type ActionPanelMode = "repay" | "borrow_more" | "collateral";

interface SessionReceiptItem {
  id: string;
  title: string;
  detail: string;
  hash: string;
  ledger: number;
}

const FIXTURE_LEDGER_ACTIVITY: ReadonlyArray<{
  beatId: FixtureBeatId;
  title: string;
  value: string;
  outcome: "success" | "blocked";
  txHash: string;
  ledger: number | null;
}> = [
  { beatId: "B04", title: "Loan #1 opened · 1,200,000 ORSH pledged in place", value: "+1,000,000 USDC", outcome: "success", txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811", ledger: 6316889 },
  { beatId: "B05", title: "Outbound 100,000 ORSH transfer refused", value: "LienActive #100", outcome: "blocked", txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c", ledger: 6316891 },
  { beatId: "B03", title: "Unregistered lookalike ORSH token refused", value: "UnknownIssuer #300", outcome: "blocked", txHash: "", ledger: null },
  { beatId: "B06", title: "NAV marked to $0.9550 · warning zone", value: "87.47% LTV", outcome: "success", txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413", ledger: 6316893 },
  { beatId: "B09", title: "Atomic foreclosure settled · $0 bad debt", value: "40,177.45 ORSH kept", outcome: "success", txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d", ledger: 6316900 },
];

export interface VaultScreenProps {
  manifest: ArtManifest;
}

/**
 * Engraved Vault Instrument (/app):
 * Keeps live reads, layout, Astrolabe health dial, custody + NAV plates, and Ledger/Refusals/Autopilot tabs.
 * Delegates Move in to MoveInFlow, previews (behind NEXT_PUBLIC_ORIEL_PREVIEW=1) to MoveInPreview,
 * and loan actions to VaultRepayPanel and VaultBorrowMorePanel.
 */
export function VaultScreen({ manifest }: VaultScreenProps) {
  const devState = useDevStateParam();
  const tabParam = useClientQueryParam("tab");
  const sheetParam = usePreviewQueryParam("sheet");
  const moveInPreviewParam = usePreviewQueryParam("movein");
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { mode, activeBeat, setActiveBeat, openConsole } = useAppSession();
  const {
    session,
    isFixtureSession,
    derivedOrielAddress,
    networkGuard,
    openModal,
    connectFixtureDemo,
    recheckNetwork,
  } = useWallet();
  const { push } = useToast();

  const isLiveMode = mode === "testnet";
  const hasLiveWallet = isLiveMode && Boolean(session) && !isFixtureSession;

  const effectiveBeat: FixtureBeatId =
    devState === "at-risk" ? "B06"
      : devState === "foreclosable" ? "B08"
        : devState === "foreclosed" ? "B09"
          : devState === "empty" ? "B02b"
            : activeBeat;

  const accountQuery = useOrielAccount(effectiveBeat);
  const positionQuery = useOrielPosition(effectiveBeat);
  const navQuery = useOrielNav(effectiveBeat);
  const poolQuery = useOrielPool(effectiveBeat);

  const liveOrielAddress = hasLiveWallet
    ? (derivedOrielAddress ?? accountQuery.data?.address ?? null)
    : null;
  const walletBalancesQuery = useOrielBalances(hasLiveWallet ? session?.owner : null);
  const accountBalancesQuery = useOrielBalances(liveOrielAddress);
  const autopilotQuery = useOrielAutopilot(liveOrielAddress);
  const onboardQuery = useOnboardStatus(hasLiveWallet ? session?.owner : null);

  const [tab, setTab] = useState<VaultTab>("activity");
  const [actionPanel, setActionPanel] = useState<ActionPanelMode>("repay");
  const [collateralDelta, setCollateralDelta] = useState(isLiveMode ? "10000" : "50000");
  const [scrubState, setScrubState] = useState<{ beat: FixtureBeatId; nav: number } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [lookalikeBlocked, setLookalikeBlocked] = useState(false);
  const [demoRefusalSheet, setDemoRefusalSheet] = useState<OwnerCallState | null>(null);
  const [previewDismissed, setPreviewDismissed] = useState(false);
  const [addingMoreShares, setAddingMoreShares] = useState(false);
  const [holdingMoveInReceipt, setHoldingMoveInReceipt] = useState(false);
  const [sessionReceipts, setSessionReceipts] = useState<ReadonlyArray<SessionReceiptItem>>([]);
  const [repayProjectedLtv, setRepayProjectedLtv] = useState<number | null>(null);
  const [borrowProjection, setBorrowProjection] = useState<{
    projectedLtv: number | null;
    overMaxLtv: boolean;
  }>({ projectedLtv: null, overMaxLtv: false });

  const recordReceipt = useCallback(
    (item: { title: string; detail: string; hash: string; ledger: number }) => {
      setSessionReceipts((prev) => [{ id: `${item.hash}-${item.ledger}`, ...item }, ...prev]);
    },
    [],
  );

  const ownerCall = useOwnerCallAction({
    onLanded: async (landed) => {
      recordReceipt({
        title: landed.descriptor.title,
        detail: landed.descriptor.summary,
        hash: landed.hash,
        ledger: landed.ledger,
      });
    },
  });

  const vaultPreview =
    ORIEL_PREVIEW_ENABLED && !hasLiveWallet ? resolveVaultPreviewSnapshot(devState) : null;

  useEffect(() => {
    if (tabParam === "autopilot") setTab("autopilot");
    else if (tabParam === "refusals") setTab("safety");
  }, [tabParam]);

  useEffect(() => {
    if (vaultPreview?.initialActionPanel) {
      setActionPanel(vaultPreview.initialActionPanel);
    }
  }, [vaultPreview?.initialActionPanel]);

  const scrubNav = scrubState?.beat === effectiveBeat ? scrubState.nav : null;
  const account = accountQuery.data;
  const position = positionQuery.data ?? null;
  const nav = navQuery.data;
  const pool = poolQuery.data;

  const isForeclosed =
    devState === "foreclosed" ||
    position?.closeReason === "Foreclosed" ||
    position?.closeReason === "ForeclosedBadDebt" ||
    (!isLiveMode && (effectiveBeat === "B09" || effectiveBeat === "B10"));
  const isEmpty = vaultPreview ? !vaultPreview.hasOpenLoan : devState === "empty" || (!position && !isForeclosed);
  const hasOpenLoan = vaultPreview
    ? vaultPreview.hasOpenLoan
    : Boolean(position && position.closeReason === null && !isEmpty && !isForeclosed);
  const activeLoanId = vaultPreview ? vaultPreview.loanId : (position?.id ?? null);

  const accountSharesRaw: bigint = vaultPreview
    ? vaultPreview.sharesRaw
    : isLiveMode
      ? (hasOpenLoan ? (position?.pledgedShares ?? accountBalancesQuery.data?.shares ?? 0n) : (accountBalancesQuery.data?.shares ?? 0n))
      : isEmpty ? 12_000_000_000_000n : isForeclosed ? 401_774_500_000n : (position?.pledgedShares ?? 12_000_000_000_000n);

  const anchoredNavRaw: bigint | null = vaultPreview ? vaultPreview.navRaw : isLiveMode ? (nav?.price ?? null) : (nav?.price ?? 10_000_000n);
  const safeAnchoredNav = anchoredNavRaw ?? 0n;
  const anchoredNavFloat = Number(safeAnchoredNav) / 10_000_000;
  const isScrubbing = scrubNav !== null && safeAnchoredNav > 0n && Math.abs(scrubNav - anchoredNavFloat) > 0.0005;
  const displayNavRaw = isScrubbing ? BigInt(Math.round(scrubNav * 10_000_000)) : safeAnchoredNav;
  const displayNavFloat = Number(displayNavRaw) / 10_000_000;

  const collateralUsd = (accountSharesRaw * displayNavRaw) / 10_000_000n;
  const debtRaw = vaultPreview ? vaultPreview.debtRaw : hasOpenLoan ? (position?.debt ?? (isLiveMode ? 0n : 10_025_000_000_000n)) : 0n;
  const loanDisplayAmountRaw = hasOpenLoan ? (isLiveMode || vaultPreview ? debtRaw : 10_000_000_000_000n) : 0n;
  const accountUsdcRaw: bigint | null = vaultPreview ? vaultPreview.accountUsdcRaw : isLiveMode ? (accountBalancesQuery.data?.usdc ?? null) : null;
  const protectedBufferRaw: bigint = vaultPreview ? vaultPreview.protectedBufferRaw : isLiveMode && autopilotQuery.data?.enabled ? autopilotQuery.data.buffer : 0n;
  const walletSharesRaw: bigint | null = isLiveMode ? (walletBalancesQuery.data?.shares ?? null) : null;

  const maxLineUsd = (collateralUsd * 8500n) / 10_000n;
  const headroomUsd = maxLineUsd > debtRaw ? maxLineUsd - debtRaw : 0n;
  const ltvBps = hasOpenLoan
    ? isScrubbing || vaultPreview
      ? computeLtvBps(debtRaw, accountSharesRaw, displayNavRaw)
      : (position?.ltvBps ?? (isLiveMode ? 0 : 8354))
    : 0;
  const ltvNum = ltvBps / 100;
  const liqNavRaw = hasOpenLoan ? computeLiquidationNav(debtRaw, accountSharesRaw, 9000) : 0n;
  const warnNavRaw = hasOpenLoan ? computeLiquidationNav(debtRaw, accountSharesRaw, 8700) : 0n;
  const liqNavFloat = Number(liqNavRaw) / 10_000_000;
  const warnNavFloat = Number(warnNavRaw) / 10_000_000;
  const navBufferPct = hasOpenLoan && displayNavRaw > 0n ? ((Number(displayNavRaw) - Number(liqNavRaw)) / Number(displayNavRaw)) * 100 : null;

  const showTestTokenLabel = isLiveMode || Boolean(vaultPreview);
  const pledgedDisplay = formatShares(accountSharesRaw, isForeclosed || showTestTokenLabel ? 2 : 0);
  const collateralUsdDisplay = `$${formatUnits(collateralUsd, { maxFractionDigits: 0 })}`;
  const loanAmountDisplay = `$${formatUnits(loanDisplayAmountRaw, { maxFractionDigits: showTestTokenLabel ? 2 : 0 })}`;
  const navDisplay = anchoredNavRaw !== null ? `$${formatNav(displayNavRaw)}` : "--";
  const liqNavDisplay = hasOpenLoan ? `$${formatNav(liqNavRaw)}` : "None";
  const borrowAprText =
    pool !== undefined ? formatBps(pool.aprBps) : isLiveMode && !vaultPreview ? null : "5.00%";
  const isNavStale = Boolean(nav?.stale);
  const poolAvailableCash =
    pool?.availableCash ?? (isLiveMode && !vaultPreview ? 0n : 20_000_000_000_000n);
  const collateralDeltaParsed = useMemo(() => parseUnits(collateralDelta, 7) ?? 0n, [collateralDelta]);

  const status = isEmpty
    ? { label: "Unpledged", tone: "ink" as const }
    : isForeclosed
      ? { label: "Settled", tone: "ok" as const }
      : ltvNum >= 90
        ? { label: "Foreclosable", tone: "oxblood" as const }
        : ltvNum >= 87
          ? { label: "Warning", tone: "ochre" as const }
          : { label: "Healthy", tone: "ok" as const };
  const statusLabel = status.label;
  const statusTone = status.tone;

  const orielAddress = vaultPreview
    ? vaultPreview.account
    : isLiveMode
      ? (liveOrielAddress ?? (onboardQuery.data?.enabled ? onboardQuery.data.account : null))
      : (derivedOrielAddress ?? account?.address ?? fixtureScenario.account);
  const fundIssuerShort = shortenAddress(
    isLiveMode ? V03_MANIFEST.assets.fundShare.issuer : fixtureManifest.assets.fundShare.issuer,
    6,
    4,
  );

  const liveVaultLoading = hasLiveWallet && (accountBalancesQuery.isLoading || positionQuery.isLoading || navQuery.isLoading || poolQuery.isLoading);
  const liveVaultError = hasLiveWallet && (accountBalancesQuery.isError || positionQuery.isError || navQuery.isError || poolQuery.isError);

  const refreshLiveReads = useCallback(async () => {
    await Promise.all([
      accountQuery.refetch(), walletBalancesQuery.refetch(), accountBalancesQuery.refetch(),
      positionQuery.refetch(), navQuery.refetch(), poolQuery.refetch(),
      autopilotQuery.refetch(), onboardQuery.refetch(),
    ]);
  }, [accountBalancesQuery, accountQuery, autopilotQuery, navQuery, onboardQuery, poolQuery, positionQuery, walletBalancesQuery]);

  const moveInPreviewMode = ORIEL_PREVIEW_ENABLED ? parseMoveInPreviewMode(moveInPreviewParam) : null;
  const previewSheetState = ORIEL_PREVIEW_ENABLED && !previewDismissed ? resolveSheetPreviewState(sheetParam) : null;
  const activeSheetState = ownerCall.state.phase !== "idle" ? ownerCall.state : (demoRefusalSheet ?? previewSheetState);

  if (ORIEL_PREVIEW_ENABLED && moveInPreviewMode) return <MoveInPreview mode={moveInPreviewMode} />;

  const isDisconnected = devState === "disconnected" || (isLiveMode && !hasLiveWallet && !vaultPreview && !previewSheetState);

  if (isDisconnected) {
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
          <p className="text-[14px] leading-relaxed text-bone-muted max-w-[44ch]">
            Borrow test USDC while your tokenized fund shares stay inside your own Oriel account on
            Stellar Testnet.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button variant="inverted" size="md" onClick={openModal}>
              Connect wallet
              <ArrowRightIcon size={14} />
            </Button>
            {!isLiveMode && (
              <Button variant="inverted-secondary" size="md" onClick={connectFixtureDemo}>
                Demo session
              </Button>
            )}
          </div>
        </div>
      </RegistrationFrame>
    );
  }

  const moveInShared = {
    accountDeployed: Boolean(account?.deployed),
    wrongNetwork: networkGuard.kind === "mismatch",
    checking:
      onboardQuery.isLoading ||
      walletBalancesQuery.isLoading ||
      accountBalancesQuery.isLoading ||
      positionQuery.isLoading,
    onboardStatus: onboardQuery.data,
    walletShares: walletBalancesQuery.data?.shares ?? null,
    accountShares: accountBalancesQuery.data?.shares ?? null,
    hasActiveLoan: Boolean(positionQuery.activeLoan),
  };

  const shouldShowMoveIn =
    hasLiveWallet &&
    session !== null &&
    (addingMoreShares ||
      holdingMoveInReceipt ||
      resolveMoveInState({
        ...moveInShared,
        fundingInProgress: false,
        rateLimitSeconds: 0,
        justLanded: false,
        explicitAddMore: false,
        hasTriggeredPostThisSession: false,
      }).phase !== "done");

  if (shouldShowMoveIn && session) {
    return (
      <MoveInFlow
        {...moveInShared}
        ownerAddress={session.owner}
        orielAddress={liveOrielAddress}
        walletUsdc={walletBalancesQuery.data?.usdc ?? null}
        accountUsdc={accountBalancesQuery.data?.usdc ?? null}
        balancesLoading={walletBalancesQuery.isLoading || accountBalancesQuery.isLoading}
        balancesError={walletBalancesQuery.isError || accountBalancesQuery.isError}
        addingMoreShares={addingMoreShares}
        onHoldReceiptChange={setHoldingMoveInReceipt}
        onRecordReceipt={recordReceipt}
        onRecheckNetwork={() => void recheckNetwork()}
        onRefreshReads={refreshLiveReads}
        onExitToVault={() => {
          setAddingMoreShares(false);
          setHoldingMoveInReceipt(false);
        }}
      />
    );
  }

  const copyOriel = async () => {
    if (!orielAddress) return;
    try {
      await navigator.clipboard.writeText(orielAddress);
      setCopiedAddr(true);
      push({ title: "Account address copied", description: shortenAddress(orielAddress, 8, 6), tone: "info" });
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

  const handleCollateralAction = (kind: "add_collateral" | "release_collateral") => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || !activeLoanId) return;
      void ownerCall.simulate({ kind, loanId: activeLoanId, amount: collateralDelta });
      return;
    }
    push({
      title: `${kind === "add_collateral" ? "Add" : "Release"} collateral simulated: ${collateralDelta} ORSH`,
      description:
        kind === "add_collateral"
          ? "Demo data preview. Connect a wallet on testnet to pledge shares."
          : "Unpledged shares stay inside your Oriel account.",
      tone: "info",
    });
  };

  const handleTestLienRefusal = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || !session) return;
      const attemptRaw = accountSharesRaw > 1_000_000_000_000n ? 1_000_000_000_000n : accountSharesRaw;
      void ownerCall.simulate({
        kind: "transfer_asset",
        asset: V03_MANIFEST.assets.fundShare.contractId,
        to: session.owner,
        amount: attemptRaw > 0n ? formatAmount7Plain(attemptRaw) : "1",
      });
      return;
    }
    setDemoRefusalSheet(buildPreviewOwnerCallState("refused"));
  };

  const handleMoveOutFree = () => {
    if (isLiveMode) {
      if (!ensureLiveWallet() || accountSharesRaw <= 0n) return;
      void ownerCall.simulate({
        kind: "withdraw_free",
        asset: V03_MANIFEST.assets.fundShare.contractId,
        amount: formatAmount7Plain(accountSharesRaw),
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

  const scrollToActionPanel = (nextPanel: ActionPanelMode) => {
    setActionPanel(nextPanel);
    document.getElementById("quick-repay-box")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const dialProjectedLtv = actionPanel === "repay" ? repayProjectedLtv : actionPanel === "borrow_more" ? borrowProjection.projectedLtv : null;
  const dialProjectionLabel = actionPanel === "borrow_more" ? "After borrow" : "After repay";
  const dialProjectionTone: "ok" | "ochre" | "oxblood" = actionPanel === "borrow_more" ? (borrowProjection.overMaxLtv ? "oxblood" : "ochre") : "ok";

  const liveAutopilotMetrics = autopilotQuery.data?.enabled
    ? [
        { label: "Trigger", value: `${formatBps(autopilotQuery.data.warningBps)} LTV`, tone: "text-ink" },
        { label: "Buffer", value: `$${formatUnits(autopilotQuery.data.buffer, { maxFractionDigits: 2 })}`, tone: "text-ink" },
        {
          label: "Daily cap",
          value: `$${formatUnits(autopilotQuery.data.daySpent, { maxFractionDigits: 0 })} / $${formatUnits(autopilotQuery.data.dailyCap, { maxFractionDigits: 0 })}`,
          tone: "text-ink",
        },
        { label: "Withdraw cap", value: "0%", tone: "text-ok" },
      ]
    : [];

  const basaltMetrics = [
    {
      label: "Debt",
      value: hasOpenLoan ? `$${formatUnits(debtRaw, { maxFractionDigits: 2 })}` : "$0",
      tone: "text-bone",
      sub: !hasOpenLoan ? "No active loan" : activeLoanId ? `Loan #${activeLoanId}` : showTestTokenLabel ? `Debt ${loanAmountDisplay}` : `Principal ${loanAmountDisplay}`,
    },
    {
      label: "Headroom",
      value: `$${formatUnits(headroomUsd, { maxFractionDigits: 0 })}`,
      tone: "text-gilt-200",
      sub: `85% cap · ${borrowAprText ? `${borrowAprText} APR` : "Loading APR"}`,
    },
    {
      label: "NAV buffer",
      value: navBufferPct === null ? "No debt" : navBufferPct <= 0 ? "Threshold hit" : `-${navBufferPct.toFixed(1)}%`,
      tone: navBufferPct === null ? "text-ok-dark" : navBufferPct <= 0 ? "text-danger-dark" : navBufferPct < 4 ? "text-gilt-200" : "text-ok-dark",
      sub: hasOpenLoan ? `Liquidation ${liqNavDisplay}` : "No foreclosure risk",
    },
  ];

  const handleSimulatedFixtureAction = (title: string, description: string) => {
    setActionBusy(true);
    window.setTimeout(() => {
      setActionBusy(false);
      push({ title, description, tone: "ok" });
    }, 360);
  };

  return (
    <div className="space-y-5">
      {liveVaultError && (
        <ReadErrorStrip
          message="Could not read your latest live account or loan data from Stellar Testnet."
          onRetry={() => void refreshLiveReads()}
        />
      )}

      {hasOpenLoan && ltvNum >= 87 && (
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:items-center justify-between gap-4 border px-5 py-3.5",
            ltvNum >= 90 ? "border-oxblood bg-oxblood text-bone" : "border-ochre-text/40 bg-ochre text-ochre-ink",
          )}
        >
          <p className="font-mono text-[12px] tabular-nums">
            {ltvNum >= 90
              ? `NAV ${navDisplay} · ${ltvNum.toFixed(1)}% LTV crossed 90% foreclosure threshold.`
              : `NAV ${navDisplay} · ${ltvNum.toFixed(1)}% LTV entered 87% warning threshold.`}
          </p>
          <Button variant={ltvNum >= 90 ? "inverted" : "primary"} size="sm" onClick={() => openConsole(ltvNum >= 90 ? "keeper" : "issuer")}>
            {ltvNum >= 90 ? "Open keeper" : "Open issuer"}
          </Button>
        </div>
      )}

      {/* ROW 1: BASALT POSITION PLATE (7 COLS) + LOAN HEALTH & ACTIONS (5 COLS) */}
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
              maskImage: "radial-gradient(ellipse 70% 80% at 90% 30%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.3) 55%, transparent 100%)",
              WebkitMaskImage: "radial-gradient(ellipse 70% 80% at 90% 30%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.3) 55%, transparent 100%)",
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
            {orielAddress && (
              <div className="inline-flex items-center gap-2 border border-bone/15 bg-basalt-2/80 px-2.5 py-1 font-mono text-[11px] text-bone-muted tabular-nums">
                <span>ACCT</span>
                <a href={contractExplorerUrl(orielAddress)} target="_blank" rel="noreferrer noopener" className="text-bone hover:text-gilt-200 transition-colors">
                  {shortenAddress(orielAddress, 6, 4)}
                </a>
                <button type="button" onClick={() => void copyOriel()} aria-label="Copy account address" className="text-bone-muted hover:text-bone cursor-pointer">
                  {copiedAddr ? <CheckIcon size={12} className="text-ok-dark" /> : <CopyIcon size={12} />}
                </button>
              </div>
            )}
          </div>

          <div className="relative z-10 space-y-2">
            <span className="block font-mono-label text-bone-muted">
              {isForeclosed ? "RESIDUAL COLLATERAL · TEST ORSH" : hasOpenLoan ? "PLEDGED COLLATERAL · TEST ORSH" : "UNPLEDGED COLLATERAL · TEST ORSH"}
            </span>
            <h1 className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
              {liveVaultLoading ? (
                <ValueSkeleton surface="dark" className="h-12 w-56" />
              ) : (
                <>
                  <Odometer value={collateralUsdDisplay} triggerOnView={false} className="font-display-num text-[clamp(42px,4.8vw,60px)] leading-none text-bone" />
                  <span className="font-mono text-[14px] font-medium text-gilt-200 tabular-nums">
                    {pledgedDisplay} {showTestTokenLabel ? "test ORSH" : "ORSH"}
                  </span>
                </>
              )}
            </h1>
            <p className="font-mono text-[11.5px] text-bone-muted tabular-nums">
              NAV {navDisplay} · Issuer {fundIssuerShort} · Simulated share
              {showTestTokenLabel && accountUsdcRaw !== null ? ` · Account cash ${formatUsdc(accountUsdcRaw, 2)}` : ""}
            </p>
          </div>

          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-bone/12 py-4">
            {basaltMetrics.map((m) => (
              <div key={m.label}>
                <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">{m.label}</span>
                {liveVaultLoading ? (
                  <ValueSkeleton surface="dark" className="mt-1.5 h-6 w-24" />
                ) : (
                  <span className={cn("mt-1 block font-mono text-[20px] font-medium tabular-nums", m.tone)}>{m.value}</span>
                )}
                <span className="block font-mono text-[11px] text-bone-muted tabular-nums">{m.sub}</span>
              </div>
            ))}
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-3">
            {hasOpenLoan ? (
              <>
                <button
                  type="button"
                  onClick={() => scrollToActionPanel("borrow_more")}
                  className="inline-flex min-h-10 items-center gap-2 rounded-[var(--r-xs)] bg-gilt-200 px-5 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink transition-colors duration-[var(--d-press)] hover:bg-gilt-50 active:scale-[0.98] cursor-pointer"
                >
                  <span>Borrow more</span>
                  <ArrowRightIcon size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToActionPanel("repay")}
                  className="inline-flex min-h-10 items-center rounded-[var(--r-xs)] border border-bone/25 px-4 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-bone transition-colors duration-[var(--d-press)] hover:border-bone hover:bg-bone/10 cursor-pointer"
                >
                  Repay
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/app/borrow"
                  className="inline-flex min-h-10 items-center gap-2 rounded-[var(--r-xs)] bg-gilt-200 px-5 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink transition-colors duration-[var(--d-press)] hover:bg-gilt-50 active:scale-[0.98]"
                >
                  <span>{showTestTokenLabel ? "Borrow test USDC" : "Borrow USDC"}</span>
                  <ArrowRightIcon size={13} />
                </Link>
                {hasLiveWallet && (
                  <button
                    type="button"
                    onClick={() => setAddingMoreShares(true)}
                    className="inline-flex min-h-10 items-center rounded-[var(--r-xs)] border border-bone/25 px-4 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-bone transition-colors duration-[var(--d-press)] hover:border-bone hover:bg-bone/10 cursor-pointer"
                  >
                    Move shares in
                  </button>
                )}
              </>
            )}

            <Link
              href="/app/proof"
              className="ml-auto hidden sm:inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-bone-muted hover:text-gilt-200 transition-colors"
            >
              <span>12 receipts</span>
              <ArrowRightIcon size={12} />
            </Link>
          </div>
        </RegistrationFrame>

        {/* RIGHT 5 COLS: LOAN HEALTH & REPAY / BORROW MORE / COLLATERAL */}
        <aside id="quick-repay-box" className="xl:col-span-5 flex">
          <RegistrationFrame surface="vellum" className="flex flex-1 flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-[22px] leading-tight text-ink">Loan health</h2>
                <span className="font-mono text-[11.5px] text-muted tabular-nums">
                  {borrowAprText ? `${borrowAprText} APR` : <ValueSkeleton className="h-3.5 w-16" />}
                </span>
              </div>
              <AstrolabeDial
                ltvPercent={ltvNum}
                projectedLtvPercent={dialProjectedLtv}
                projectionLabel={dialProjectionLabel}
                projectionTone={dialProjectionTone}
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
                  <div className="flex items-center gap-3.5" role="tablist">
                    {(
                      [
                        { id: "repay", label: "Repay" },
                        { id: "borrow_more", label: "Borrow more" },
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
                          "pb-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] border-b transition-colors cursor-pointer whitespace-nowrap",
                          actionPanel === m.id ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {actionPanel === "repay" && (
                    <VaultRepayPanel
                      isLiveMode={isLiveMode}
                      loanId={activeLoanId}
                      debtRaw={debtRaw}
                      sharesRaw={accountSharesRaw}
                      displayNavRaw={displayNavRaw}
                      accountUsdcRaw={accountUsdcRaw}
                      accountBalancesLoading={accountBalancesQuery.isLoading}
                      accountBalancesError={accountBalancesQuery.isError}
                      protectedBufferRaw={protectedBufferRaw}
                      enforceBalanceCheck={vaultPreview?.enforceRepayBalanceCheck}
                      initialFullMode={vaultPreview?.initialFullRepay}
                      actionBusy={actionBusy}
                      onProjectedLtvChange={setRepayProjectedLtv}
                      onSubmitRepay={({ mode: rMode, parsedAmount, projectedLtvBps, releasesLien, request }) => {
                        if (isLiveMode) {
                          if (!ensureLiveWallet() || !activeLoanId) return;
                          void ownerCall.simulate(request);
                          return;
                        }
                        handleSimulatedFixtureAction(
                          rMode === "full" ? "Full repayment simulated" : `Repayment simulated: ${formatUsdc(parsedAmount, 0)}`,
                          releasesLien
                            ? `Full payoff releases the lien on all ${pledgedDisplay} ORSH.`
                            : `LTV moves from ${ltvNum.toFixed(1)}% to ${(projectedLtvBps / 100).toFixed(1)}%.`,
                        );
                      }}
                    />
                  )}

                  {actionPanel === "borrow_more" && (
                    <VaultBorrowMorePanel
                      isLiveMode={isLiveMode}
                      debtRaw={debtRaw}
                      sharesRaw={accountSharesRaw}
                      anchoredNavRaw={safeAnchoredNav}
                      isScrubbing={isScrubbing}
                      isNavStale={isNavStale}
                      poolAvailableCash={poolAvailableCash}
                      loading={liveVaultLoading}
                      actionBusy={actionBusy}
                      initialAmount={vaultPreview?.initialBorrowMore}
                      onProjectionChange={setBorrowProjection}
                      onSubmitBorrowMore={({ amountInput, parsedAmount, projectedLtvBps }) => {
                        if (isLiveMode) {
                          if (!ensureLiveWallet() || !activeLoanId) return;
                          void ownerCall.simulate({ kind: "borrow_more", loanId: activeLoanId, amount: amountInput });
                          return;
                        }
                        handleSimulatedFixtureAction(
                          `Borrow more simulated: ${formatUsdc(parsedAmount, 0)}`,
                          `Projected LTV moves to ${(projectedLtvBps / 100).toFixed(1)}%.`,
                        );
                      }}
                    />
                  )}

                  {actionPanel === "collateral" && (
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
                          {isLiveMode ? "test ORSH" : "ORSH"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="primary" size="sm" disabled={collateralDeltaParsed <= 0n} onClick={() => handleCollateralAction("add_collateral")} className="w-full">
                          Add collateral
                        </Button>
                        <Button variant="secondary" size="sm" disabled={collateralDeltaParsed <= 0n} onClick={() => handleCollateralAction("release_collateral")} className="w-full">
                          Release
                        </Button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <p className="font-mono text-[11.5px] text-ink-2 tabular-nums">
                    {liveVaultLoading ? (
                      <ValueSkeleton className="h-4 w-48" />
                    ) : (
                      `$0 debt · ${pledgedDisplay} ${showTestTokenLabel ? "test ORSH" : "ORSH"} unlocked.`
                    )}
                  </p>
                  <Button variant="primary" size="md" href="/app/borrow" className="w-full">
                    {showTestTokenLabel ? "Borrow test USDC" : "Borrow USDC"}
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
          orielAddress={orielAddress ?? ""}
          pledgedDisplay={pledgedDisplay}
          loanAmountDisplay={loanAmountDisplay}
          loanAmountLabel={showTestTokenLabel ? "Debt" : "Lent"}
          hasOpenLoan={hasOpenLoan}
          isForeclosed={isForeclosed}
          ltvPercent={ltvNum}
          sharesLoading={liveVaultLoading}
          onTestLienRefusal={handleTestLienRefusal}
          onSimulateMoveOut={handleMoveOutFree}
          onMoveInMore={hasLiveWallet ? () => setAddingMoreShares(true) : undefined}
          walletSharesHint={
            hasLiveWallet && walletSharesRaw !== null && walletSharesRaw > 0n
              ? `${formatShares(walletSharesRaw, 2)} test ORSH available in your wallet`
              : null
          }
        />

        <NavVernierScrubber
          anchoredNav={anchoredNavFloat || 1}
          activeNav={displayNavFloat || 1}
          isScrubbing={isScrubbing}
          liqNav={liqNavFloat}
          warnNav={warnNavFloat}
          ltvPercent={ltvNum}
          hasOpenLoan={hasOpenLoan}
          activeBeat={effectiveBeat}
          showBeatPresets={!isLiveMode}
          onScrubNav={(nextNav) => setScrubState({ beat: effectiveBeat, nav: nextNav })}
          onResetScrub={() => setScrubState(null)}
          onSelectBeat={(beat) => {
            setScrubState(null);
            setActiveBeat(beat);
          }}
        />
      </div>

      {/* ROW 3: LEDGER / REFUSALS / AUTOPILOT */}
      <RegistrationFrame surface="vellum" padded={false} aria-label="Account ledger and policy" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline px-5 sm:px-6">
          <div className="flex items-center gap-6" role="tablist">
            {(
              [
                { id: "activity", label: "Ledger" },
                { id: "safety", label: "Refusals" },
                { id: "autopilot", label: "Autopilot" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "py-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors duration-[var(--d-press)] cursor-pointer",
                  tab === item.id ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <Link href="/app/proof" className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted hover:text-ink transition-colors">
            <span>All receipts</span>
            <ArrowRightIcon size={12} />
          </Link>
        </div>

        {tab === "activity" &&
          (isLiveMode ? (
            <div className="p-5 sm:p-6 space-y-4">
              {sessionReceipts.length > 0 ? (
                <ul className="divide-y divide-hairline border border-hairline bg-paper">
                  {sessionReceipts.map((item) => (
                    <li key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
                      <div className="min-w-0">
                        <span className="block text-[13.5px] font-medium text-ink">{item.title}</span>
                        <span className="block text-[12px] text-ink-2 truncate">{item.detail}</span>
                      </div>
                      <a href={txExplorerUrl(item.hash)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink hover:text-gilt-600 shrink-0 tabular-nums">
                        <span>Ledger {item.ledger} · {shortenHash(item.hash, 6, 4)}</span>
                        <ArrowUpRightIcon size={12} />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-hairline bg-paper px-4 py-3.5">
                  <div className="space-y-0.5">
                    <p className="text-[13.5px] font-medium text-ink">
                      {hasOpenLoan && activeLoanId
                        ? `Loan #${activeLoanId} active on your Oriel account`
                        : "No transactions submitted in this browser session yet"}
                    </p>
                    <p className="font-mono text-[11.5px] text-muted">
                      Every transaction you sign appears here with its Stellar Expert receipt.
                    </p>
                  </div>
                  {orielAddress && (
                    <a href={contractExplorerUrl(orielAddress)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.07em] text-ink underline underline-offset-4 hover:text-gilt-600 shrink-0">
                      <span>Account history</span>
                      <ArrowUpRightIcon size={12} />
                    </a>
                  )}
                </div>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {FIXTURE_LEDGER_ACTIVITY.map((row) => (
                <li
                  key={row.beatId}
                  className={cn(
                    "flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-5 sm:px-6 py-3.5 transition-colors",
                    row.beatId === effectiveBeat ? "bg-paper" : "hover:bg-paper/55",
                  )}
                >
                  <div className="flex items-baseline gap-3.5 min-w-0">
                    <span className="font-mono text-[11px] text-muted tabular-nums shrink-0 w-8">{row.beatId}</span>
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
                    <span className={cn(row.outcome === "blocked" ? "text-oxblood font-medium" : "text-ink")}>{row.value}</span>
                    {row.txHash ? (
                      <a href={txExplorerUrl(row.txHash)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.07em] text-muted hover:text-ink">
                        <span>{row.ledger}</span>
                        <ArrowUpRightIcon size={12} />
                      </a>
                    ) : (
                      <span className="text-[10.5px] uppercase tracking-[0.07em] text-muted">Preflight</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ))}

        {tab === "safety" && (
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-hairline">
            <div className="p-5 sm:p-6 space-y-3">
              <WaxSeal label="LienActive" code="#100" tone="oxblood" size="sm" />
              <h3 className="font-display text-[22px] text-ink">Your shares cannot leave while the loan is open</h3>
              <Button variant="danger" size="sm" disabled={isLiveMode && !hasOpenLoan} disabledReason="Open a loan first to test the active lien refusal on-chain." onClick={handleTestLienRefusal}>
                Simulate transfer refusal
              </Button>
            </div>
            <div className="p-5 sm:p-6 space-y-3">
              <WaxSeal label="UnknownIssuer" code="#300" tone="oxblood" size="sm" />
              <h3 className="font-display text-[22px] text-ink">Issuer pinned to {fundIssuerShort}</h3>
              {lookalikeBlocked && <p className="font-mono text-[11.5px] text-oxblood">Refused unregistered lookalike ORSH before signing.</p>}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setLookalikeBlocked(true);
                  push({ title: "Unregistered issuer refused (#300)", description: "Lookalike ORSH failed issuer verification before signing.", tone: "danger" });
                }}
              >
                Simulate lookalike check
              </Button>
            </div>
          </div>
        )}

        {tab === "autopilot" && (
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-9 space-y-4">
              <span className="font-mono-label text-muted">TIER 1 · RESCUE BUFFER</span>
              {isLiveMode ? (
                autopilotQuery.isLoading ? (
                  <div className="space-y-3">
                    <ValueSkeleton className="h-7 w-64" />
                    <ValueSkeleton className="h-16 w-full" />
                  </div>
                ) : autopilotQuery.isError ? (
                  <ReadErrorStrip message="Could not read Autopilot policy from your Oriel account." onRetry={() => void autopilotQuery.refetch()} />
                ) : !autopilotQuery.data?.enabled ? (
                  <div className="space-y-3">
                    <WaxSeal label="Not armed" tone="ink" size="sm" />
                    <h3 className="font-display text-[24px] leading-tight text-ink">Autopilot is not armed on this account.</h3>
                    <p className="text-[14px] leading-relaxed text-ink-2 max-w-[56ch]">
                      Arming authorizes a scoped helper key to repay your loan from a dedicated USDC buffer if LTV rises, with zero permission to withdraw your shares.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <WaxSeal label="Armed" tone="ok" size="sm" />
                      <span className="font-mono text-[11.5px] text-muted tabular-nums">
                        Helper {shortenAddress(autopilotQuery.data.helper, 6, 4)}
                      </span>
                    </div>
                    <h3 className="font-display text-[24px] leading-tight text-ink">
                      Scoped helper repays at {formatBps(autopilotQuery.data.warningBps)} LTV; zero withdraw authority.
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-paper">
                      {liveAutopilotMetrics.map((m) => (
                        <div key={m.label} className="p-3">
                          <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">{m.label}</span>
                          <span className={cn("mt-1 block font-mono text-[15px] font-medium tabular-nums", m.tone)}>{m.value}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )
              ) : (
                <>
                  <h3 className="font-display text-[24px] leading-tight text-ink">
                    Scoped helper repays at 87% LTV; zero withdraw authority.
                  </h3>
                  <div className="grid grid-cols-3 border border-hairline divide-x divide-hairline bg-paper">
                    {[
                      { label: "Trigger", value: "87.0% LTV", tone: "text-ink" },
                      { label: "Buffer", value: "$20,000", tone: "text-ink" },
                      { label: "Withdraw cap", value: "0%", tone: "text-ok" },
                    ].map((m) => (
                      <div key={m.label} className="p-3">
                        <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">{m.label}</span>
                        <span className={cn("mt-1 block font-mono text-[15px] font-medium tabular-nums", m.tone)}>{m.value}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="lg:col-span-3 flex justify-center">
              <div className="w-[128px]">
                <Art id="A18" manifest={manifest} sizes="128px" />
              </div>
            </div>
          </div>
        )}
      </RegistrationFrame>

      {activeSheetState && (
        <OwnerCallSheet
          state={activeSheetState}
          proofHref={
            activeSheetState.phase === "review" && activeSheetState.outcome === "refused" && activeSheetState.refusal.code === 100
              ? txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c")
              : null
          }
          onApprove={() => {
            if (ownerCall.state.phase !== "idle") void ownerCall.approveAndSubmit();
          }}
          onCancel={() => {
            if (ownerCall.state.phase !== "idle") ownerCall.cancel();
            else if (demoRefusalSheet) setDemoRefusalSheet(null);
            else setPreviewDismissed(true);
          }}
        />
      )}
    </div>
  );
}
