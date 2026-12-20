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
} from "../../lib/data/hooks";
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
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";
import { CustodyTopologyPlate } from "./CustodyTopologyPlate";
import { NavVernierScrubber } from "./NavVernierScrubber";

type VaultTab = "activity" | "safety" | "autopilot";

interface ActivityItem {
  beatId: FixtureBeatId;
  title: string;
  subtitle: string;
  value: string;
  outcome: "success" | "blocked";
  txHash: string;
  ledger: number | null;
}

const HUMAN_ACTIVITY: ReadonlyArray<ActivityItem> = [
  {
    beatId: "B04",
    title: "Borrowed $1,000,000 USDC in 1 signature",
    subtitle: "Your 1,200,000 ORSH stayed inside your own vault",
    value: "+$1,000,000 USDC",
    outcome: "success",
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    ledger: 6316889,
  },
  {
    beatId: "B05",
    title: "Blocked moving locked shares out",
    subtitle: "Smart lock #100 stopped a 100,000 ORSH transfer automatically",
    value: "Blocked (#100)",
    outcome: "blocked",
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    ledger: 6316891,
  },
  {
    beatId: "B03",
    title: "Blocked fake lookalike fund token",
    subtitle: "Issuer check #300 caught an unverified token before signing",
    value: "Blocked (#300)",
    outcome: "blocked",
    txHash: "",
    ledger: null,
  },
  {
    beatId: "B06",
    title: "Share price dipped to $0.9550",
    subtitle: "Loan entered the 87% warning zone safely within the 5% price guard",
    value: "87.5% used",
    outcome: "success",
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    ledger: 6316893,
  },
  {
    beatId: "B09",
    title: "Automatic payoff settled with $0 bad debt",
    subtitle: "Only needed shares sold; 40,177.45 leftover ORSH returned to you",
    value: "+40,177 ORSH kept",
    outcome: "success",
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    ledger: 6316900,
  },
];

export interface VaultScreenProps {
  manifest: ArtManifest;
}

/**
 * High-Clarity Vault Home (/app):
 * Designed so anyone (even a 12-year-old) understands their money in two seconds,
 * while carrying the rich Renaissance contrast of the landing page:
 * - Row 1: Dominant Dark Basalt Treasury Card (with plate-vault A17 glow & warm gold CTA)
 *          paired with a Crisp White Loan Safety & Quick Repay Card.
 * - Row 2: Two side-by-side interactive visual cards ("Where your shares live" + "What if price drops?").
 * - Row 3: Clean plain-English Recent Activity / Security Tests / Auto-Protect card.
 */
export function VaultScreen({ manifest }: VaultScreenProps) {
  const devState = useClientQueryParam("state");
  const tabParam = useClientQueryParam("tab");
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { session, openModal, connectFixtureDemo } = useWallet();
  const { activeBeat, setActiveBeat, openConsole } = useAppSession();
  const { push } = useToast();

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
  const [repayAmount, setRepayAmount] = useState("250000");
  const [scrubState, setScrubState] = useState<{ beat: FixtureBeatId; nav: number } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [lookalikeBlocked, setLookalikeBlocked] = useState(false);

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
    effectiveBeat === "B09" ||
    effectiveBeat === "B10";
  const isEmpty = devState === "empty" || (!position && !isForeclosed);
  const hasOpenLoan = Boolean(position && position.closeReason === null && !isEmpty && !isForeclosed);

  const sharesRaw = isEmpty
    ? 12_000_000_000_000n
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
  const principalRaw = hasOpenLoan ? 10_000_000_000_000n : 0n;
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

  // Live Repay simulation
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

  let statusLabel = "Safe & Active";
  let statusTone: "ok" | "ochre" | "oxblood" | "ink" = "ok";
  if (isEmpty) {
    statusLabel = "Ready to Borrow";
    statusTone = "ink";
  } else if (isForeclosed) {
    statusLabel = "Paid Off & Unlocked";
    statusTone = "ok";
  } else if (ltvNum >= 90) {
    statusLabel = "Auto-Payoff Ready";
    statusTone = "oxblood";
  } else if (ltvNum >= 87) {
    statusLabel = "Warning: Close to Limit";
    statusTone = "ochre";
  }

  const orielAddress = account?.address ?? fixtureScenario.account;
  const fundIssuerShort = shortenAddress(fixtureManifest.assets.fundShare.issuer, 6, 4);

  // Disconnected Gate
  if (isDisconnected || !showConnectedDemo) {
    return (
      <section className="rounded-[20px] overflow-hidden border border-hairline bg-basalt text-bone grid grid-cols-1 lg:grid-cols-12 shadow-[var(--shadow-basalt)]">
        <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[480px] overflow-hidden">
          <Art id="A17" manifest={manifest} fill priority sizes="(min-width: 1024px) 50vw, 100vw" />
          <div className="absolute inset-0 bg-gradient-to-t from-basalt via-basalt/35 to-transparent" />
        </div>
        <div className="lg:col-span-6 p-8 sm:p-12 flex flex-col justify-center space-y-6">
          <span className="inline-flex w-fit items-center rounded-full bg-gilt-400/20 px-3.5 py-1 text-[12.5px] font-medium text-gilt-200">
            Self-Custody Credit Vault
          </span>
          <h1 className="font-display text-[clamp(36px,4vw,54px)] leading-[1.03] text-bone">
            Connect your wallet to open your vault.
          </h1>
          <p className="text-[16px] leading-relaxed text-bone/75 max-w-[46ch]">
            Borrow USDC against your tokenized fund shares while your shares stay safely inside your
            own smart account.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={openModal}
              className="inline-flex h-12 items-center gap-2 rounded-full bg-gilt-200 px-6 text-[14.5px] font-semibold text-ink hover:bg-gilt-50 transition-colors cursor-pointer"
            >
              <span>Connect Wallet</span>
              <ArrowRightIcon size={15} />
            </button>
            <button
              type="button"
              onClick={connectFixtureDemo}
              className="inline-flex h-12 items-center rounded-full border border-bone/25 px-6 text-[14.5px] font-medium text-bone hover:bg-bone/10 transition-colors cursor-pointer"
            >
              Try Demo Vault
            </button>
          </div>
        </div>
      </section>
    );
  }

  const copyOriel = async () => {
    try {
      await navigator.clipboard.writeText(orielAddress);
      setCopiedAddr(true);
      push({
        title: "Vault address copied",
        description: shortenAddress(orielAddress, 8, 6),
        tone: "info",
      });
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const runSimulatedRepay = () => {
    setActionBusy(true);
    window.setTimeout(() => {
      setActionBusy(false);
      push({
        title: `Repayment simulated: ${formatUsdc(repayParsed, 0)}`,
        description: releasesLien
          ? "Full payoff unlocks all 1,200,000 ORSH immediately."
          : `Loan usage drops from ${ltvNum.toFixed(1)}% down to ${(projectedLtvBps / 100).toFixed(1)}%.`,
        tone: "ok",
      });
    }, 480);
  };

  const triggerLienRefusal = () => {
    push({
      title: "Transfer blocked by smart lock (#100)",
      description:
        "Your vault stopped moving 100,000 locked ORSH while Loan #1 is still open.",
      serial: "LEDGER 6316891",
      href: txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"),
      hrefLabel: "Verify on Stellar Expert",
      tone: "danger",
    });
  };

  const triggerIssuerRefusal = () => {
    setLookalikeBlocked(true);
    push({
      title: "Fake lookalike token blocked (#300)",
      description:
        "Unverified ORSH from another issuer was rejected automatically before signing.",
      tone: "danger",
    });
  };

  const runSimulatedMoveOut = () => {
    setActiveBeat("B10");
    push({
      title: "Leftover shares returned to your wallet",
      description: "40,177.45 ORSH withdrawn cleanly at ledger 6316902.",
      href: txExplorerUrl("0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492"),
      tone: "ok",
    });
  };

  return (
    <div className="space-y-6">
      {/* HIGH-CONTRAST ALERT BANNER ONLY WHEN WARNING OR AUTO-PAYOFF READY */}
      {hasOpenLoan && ltvNum >= 87 && (
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[16px] px-5 py-4",
            ltvNum >= 90
              ? "bg-oxblood text-bone"
              : "bg-ochre text-ochre-ink border border-ochre-text/30",
          )}
        >
          <div className="space-y-0.5">
            <p className="text-[15px] font-semibold">
              {ltvNum >= 90
                ? `Price hit ${navDisplay}: loan passed the 90% limit (${ltvNum.toFixed(1)}%)`
                : `Heads up: share price dipped to ${navDisplay} (${ltvNum.toFixed(1)}% used)`}
            </p>
            <p className={cn("text-[13.5px]", ltvNum >= 90 ? "text-bone/85" : "text-ochre-ink/85")}>
              {ltvNum >= 90
                ? "Automatic payoff can now settle your debt in 1 transaction with $0 bad debt and return leftover shares."
                : "Repay some USDC below or add a safety buffer to move away from the 90% limit."}
            </p>
          </div>
          <Button
            variant={ltvNum >= 90 ? "inverted" : "primary"}
            size="sm"
            onClick={() => openConsole(ltvNum >= 90 ? "keeper" : "issuer")}
          >
            {ltvNum >= 90 ? "Run Auto-Payoff" : "Adjust Price"}
          </Button>
        </div>
      )}

      {/* ROW 1: DOMINANT BASALT TREASURY CARD (LEFT 7 COLS) + LOAN SAFETY & REPAY CARD (RIGHT 5 COLS) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* LEFT: DARK BASALT TREASURY CARD (Connects the Landing Page's rich visual depth into the app!) */}
        <section
          aria-label="Your vault summary"
          data-surface="basalt"
          className="xl:col-span-7 relative overflow-hidden rounded-[20px] bg-basalt text-bone p-6 sm:p-8 flex flex-col justify-between gap-7 shadow-[var(--shadow-basalt)]"
        >
          {/* Atmospheric plate-vault oil backdrop gently glowing on the right */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.22]"
            style={{
              maskImage:
                "radial-gradient(ellipse 75% 85% at 88% 35%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.4) 55%, transparent 100%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 75% 85% at 88% 35%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.4) 55%, transparent 100%)",
            }}
          >
            <Art id="A17" manifest={manifest} fill priority sizes="(min-width: 1280px) 55vw, 100vw" />
          </div>

          {/* Top Bar inside Dark Hero Card: Status Pill + Copyable Vault Address */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[13px] font-semibold",
                statusTone === "oxblood"
                  ? "bg-danger/35 text-[#fca5a5]"
                  : statusTone === "ochre"
                    ? "bg-gilt-400/25 text-gilt-200"
                    : "bg-ok/35 text-[#86efac]",
              )}
            >
              <span aria-hidden="true" className="size-2 rounded-full bg-current" />
              <span>{statusLabel}</span>
            </span>

            <div className="inline-flex items-center gap-2 rounded-full bg-bone/[0.08] px-3 py-1 text-[12.5px] text-bone/80">
              <span>Vault</span>
              <a
                href={contractExplorerUrl(orielAddress)}
                target="_blank"
                rel="noreferrer noopener"
                className="font-mono text-bone hover:text-gilt-200 transition-colors"
              >
                {shortenAddress(orielAddress, 6, 5)}
              </a>
              <button
                type="button"
                onClick={() => void copyOriel()}
                aria-label="Copy vault address"
                className="text-bone/70 hover:text-bone cursor-pointer"
              >
                {copiedAddr ? <CheckIcon size={13} className="text-[#86efac]" /> : <CopyIcon size={13} />}
              </button>
            </div>
          </div>

          {/* Dominant Readable Hero Balance (Strictly 1 H1 on Vault page!) */}
          <div className="relative z-10 space-y-2">
            <p className="text-[15px] font-medium text-bone/75">
              {isForeclosed
                ? "Your remaining fund shares (unlocked)"
                : "Your fund shares value (kept in your vault)"}
            </p>
            <h1 className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Odometer
                value={collateralUsdDisplay}
                triggerOnView={false}
                className="font-display-num text-[clamp(44px,5vw,66px)] leading-none text-bone"
              />
              <span className="text-[16px] font-medium text-gilt-200 tabular-nums">
                {pledgedDisplay} ORSH
              </span>
            </h1>
            <p className="text-[14px] text-bone/65">
              Priced at <strong className="text-bone">{navDisplay}</strong> per share . Simulated
              fund share (Issuer {fundIssuerShort})
            </p>
          </div>

          {/* Clean 3-Metric Highlight Row inside Dark Card */}
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-bone/12 py-4">
            <div>
              <span className="block text-[13px] text-bone/65">You borrowed</span>
              <span className="mt-1 block text-[22px] font-semibold text-bone tabular-nums">
                {principalDisplay}
              </span>
              <span className="block text-[12px] text-bone/55 tabular-nums">
                {hasOpenLoan ? `Total owed $${formatUnits(debtRaw, { maxFractionDigits: 0 })}` : "Paid off . $0 owed"}
              </span>
            </div>

            <div>
              <span className="block text-[13px] text-bone/65">Still available</span>
              <span className="mt-1 block text-[22px] font-semibold text-gilt-200 tabular-nums">
                ${formatUnits(headroomUsd, { maxFractionDigits: 0 })}
              </span>
              <span className="block text-[12px] text-bone/55 tabular-nums">
                Up to 85% limit ({borrowAprText} APR)
              </span>
            </div>

            <div>
              <span className="block text-[13px] text-bone/65">Price drop cushion</span>
              <span
                className={cn(
                  "mt-1 block text-[22px] font-semibold tabular-nums",
                  navBufferPct === null
                    ? "text-[#86efac]"
                    : navBufferPct <= 0
                      ? "text-[#fca5a5]"
                      : navBufferPct < 4
                        ? "text-gilt-200"
                        : "text-[#86efac]",
                )}
              >
                {navBufferPct === null
                  ? "100% Safe"
                  : navBufferPct <= 0
                    ? "Limit hit"
                    : `-${navBufferPct.toFixed(1)}%`}
              </span>
              <span className="block text-[12px] text-bone/55 tabular-nums">
                {hasOpenLoan ? `Auto-payoff at ${liqNavDisplay}` : "No auto-payoff risk"}
              </span>
            </div>
          </div>

          {/* Unmistakable Primary Action Row */}
          <div className="relative z-10 flex flex-wrap items-center gap-3">
            <Link
              href="/app/borrow"
              className="inline-flex h-12 items-center gap-2 rounded-full bg-gilt-200 px-6 text-[14.5px] font-semibold text-ink transition-colors hover:bg-gilt-50 active:scale-[0.98]"
            >
              <span>{hasOpenLoan ? "Borrow More USDC" : "Borrow USDC"}</span>
              <ArrowRightIcon size={15} />
            </Link>

            <a
              href="#quick-repay-box"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-bone/25 bg-bone/[0.06] px-5 text-[14px] font-medium text-bone transition-colors hover:bg-bone/14"
            >
              <span>Repay Loan</span>
            </a>

            <Link
              href="/app/proof"
              className="ml-auto hidden sm:inline-flex items-center gap-1.5 text-[13.5px] font-medium text-bone/75 hover:text-gilt-200 transition-colors"
            >
              <span>View 12 receipts</span>
              <ArrowRightIcon size={13} />
            </Link>
          </div>
        </section>

        {/* RIGHT: CRISP WHITE LOAN SAFETY & QUICK REPAY CARD */}
        <aside
          id="quick-repay-box"
          className="xl:col-span-5 rounded-[20px] border border-hairline bg-vellum p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[24px] leading-tight text-ink">
                Loan safety
              </h2>
              <span className="rounded-full bg-paper px-3 py-1 text-[12.5px] font-semibold text-ink-2 tabular-nums">
                {borrowAprText} / yr
              </span>
            </div>

            <AstrolabeDial
              ltvPercent={ltvNum}
              projectedLtvPercent={projectedLtvNum}
              previewBadge={isScrubbing ? "Simulated price" : "Loan-to-value"}
              statusLabel={statusLabel}
              statusTone={statusTone}
              navText={navDisplay}
              liquidationNavText={liqNavDisplay}
              surface="light"
            />
          </div>

          {/* Simple Quick Repay Control */}
          <div className="border-t border-hairline pt-4 space-y-3.5">
            {hasOpenLoan ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="quick-repay-input" className="text-[14px] font-semibold text-ink">
                    Quick repay (USDC)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[
                      { label: "25%", val: "250625" },
                      { label: "50%", val: "501250" },
                      { label: "Pay full", val: "1002500" },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setRepayAmount(p.val)}
                        className="rounded-full border border-hairline bg-paper px-2.5 py-1 text-[12px] font-medium text-ink hover:border-ink/50 transition-colors cursor-pointer"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-[12px] border border-hairline bg-paper px-3.5 py-2 focus-within:border-ink transition-colors">
                  <span className="text-[18px] font-semibold text-muted">$</span>
                  <input
                    id="quick-repay-input"
                    type="text"
                    inputMode="decimal"
                    value={repayAmount}
                    onChange={(e) => setRepayAmount(e.target.value)}
                    className="w-full min-w-0 bg-transparent font-display-num text-[28px] leading-none text-ink focus:outline-none"
                  />
                  <span className="text-[13px] font-medium text-muted shrink-0">USDC</span>
                </div>

                <Button
                  variant="primary"
                  size="md"
                  loading={actionBusy}
                  disabled={repayParsed <= 0n}
                  disabledReason="Enter an amount above 0."
                  onClick={runSimulatedRepay}
                  className="w-full"
                >
                  {releasesLien
                    ? `Pay off full loan (${formatUsdc(repayParsed, 0)})`
                    : `Repay ${formatUsdc(repayParsed, 0)} (drops LTV to ${(projectedLtvBps / 100).toFixed(1)}%)`}
                </Button>
              </>
            ) : (
              <div className="rounded-[12px] bg-ok-fill/60 p-4 space-y-3">
                <p className="text-[14px] text-ink leading-relaxed">
                  <strong>No debt left!</strong> Your vault holds zero debt and all{" "}
                  {pledgedDisplay} ORSH are unlocked.
                </p>
                <Button variant="primary" size="md" href="/app/borrow" className="w-full">
                  Borrow USDC anytime
                  <ArrowRightIcon size={14} />
                </Button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ROW 2: TWO SIDE-BY-SIDE INTERACTIVE VISUAL LEARNING CARDS (EQUAL HEIGHT, ZERO CLIPPING) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <CustodyTopologyPlate
          manifest={manifest}
          orielAddress={orielAddress}
          pledgedDisplay={pledgedDisplay}
          principalDisplay={principalDisplay}
          hasOpenLoan={hasOpenLoan}
          isForeclosed={isForeclosed}
          ltvPercent={ltvNum}
          onTestLienRefusal={triggerLienRefusal}
          onSimulateMoveOut={runSimulatedMoveOut}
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

      {/* ROW 3: CLEAN READABLE ACTIVITY & SAFETY CHECKS CARD */}
      <section
        aria-label="Activity and safety controls"
        className="rounded-[18px] border border-hairline bg-vellum overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline px-6 py-4">
          <div className="inline-flex rounded-full bg-paper p-1" role="tablist">
            {(
              [
                { id: "activity", label: "Recent Activity" },
                { id: "safety", label: "Security Tests" },
                { id: "autopilot", label: "Auto-Protect" },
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
                    "rounded-full px-4 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                    active ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <Link
            href="/app/proof"
            className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-ink hover:text-gilt-600 transition-colors"
          >
            <span>See all 12 verified receipts</span>
            <ArrowRightIcon size={14} />
          </Link>
        </div>

        {/* TAB 1: CLEAN HUMAN ACTIVITY FEED */}
        {tab === "activity" && (
          <ul className="divide-y divide-hairline">
            {HUMAN_ACTIVITY.map((row) => {
              const isCurrent = row.beatId === effectiveBeat;
              return (
                <li
                  key={row.beatId}
                  className={cn(
                    "flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 transition-colors",
                    isCurrent ? "bg-gilt-50/40" : "hover:bg-paper/55",
                  )}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
                        row.outcome === "blocked"
                          ? "bg-danger-fill text-danger"
                          : "bg-ok-fill text-ok",
                      )}
                    >
                      {row.outcome === "blocked" ? "!" : "✓"}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setScrubState(null);
                          setActiveBeat(row.beatId);
                        }}
                        className="text-left text-[15px] font-semibold text-ink hover:text-gilt-600 transition-colors cursor-pointer"
                      >
                        {row.title}
                      </button>
                      <p className="text-[13.5px] text-ink-2 mt-0.5">{row.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 pl-11 sm:pl-0 shrink-0">
                    <span
                      className={cn(
                        "rounded-full px-3 py-1 text-[13px] font-semibold tabular-nums",
                        row.outcome === "blocked"
                          ? "bg-danger-fill text-danger"
                          : "bg-paper text-ink",
                      )}
                    >
                      {row.value}
                    </span>

                    {row.txHash ? (
                      <a
                        href={txExplorerUrl(row.txHash)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-ink"
                      >
                        <span>Receipt</span>
                        <ArrowUpRightIcon size={13} />
                      </a>
                    ) : (
                      <span className="text-[12.5px] text-muted">Pre-check</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* TAB 2: FRIENDLY SECURITY TESTS */}
        {tab === "safety" && (
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-hairline">
            <div className="p-6 space-y-4">
              <span className="inline-flex rounded-full bg-danger-fill px-3 py-1 text-[12px] font-semibold text-danger">
                Rule #100 . Locked Shares
              </span>
              <h3 className="font-display text-[24px] text-ink">
                Locked shares cannot be moved out
              </h3>
              <p className="text-[14.5px] text-ink-2 leading-relaxed">
                Even if someone tries to send your pledged ORSH out of your vault while a loan is
                open, your smart account blocks it on-chain automatically.
              </p>
              <Button variant="danger" size="md" onClick={triggerLienRefusal}>
                Test locked transfer block
              </Button>
            </div>

            <div className="p-6 space-y-4">
              <span className="inline-flex rounded-full bg-danger-fill px-3 py-1 text-[12px] font-semibold text-danger">
                Rule #300 . Real Issuer Check
              </span>
              <h3 className="font-display text-[24px] text-ink">
                Fake lookalike tokens are rejected
              </h3>
              <p className="text-[14.5px] text-ink-2 leading-relaxed">
                Only fund shares from the official issuer ({fundIssuerShort}) are accepted. Any fake
                copy with the same ticker name is blocked before you even sign.
              </p>
              {lookalikeBlocked && (
                <p className="rounded-[10px] bg-danger-fill/65 px-3.5 py-2.5 text-[13px] font-medium text-danger">
                  Blocked! Fake ORSH from GB6HRE...4EL3 failed preflight verification.
                </p>
              )}
              <Button variant="secondary" size="md" onClick={triggerIssuerRefusal}>
                Test fake token check
              </Button>
            </div>
          </div>
        )}

        {/* TAB 3: AUTO-PROTECT PREVIEW */}
        {tab === "autopilot" && (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-8 space-y-4">
              <span className="inline-flex rounded-full bg-sim-fill px-3 py-1 text-[12px] font-semibold text-sim">
                Preview Feature . Auto-Protect
              </span>
              <h3 className="font-display text-[28px] leading-tight text-ink">
                Automatic rescue buffer at 87%
              </h3>
              <p className="text-[15px] text-ink-2 leading-relaxed max-w-[58ch]">
                Keep a small $20,000 USDC backup inside your vault. If your loan ever hits 87%, a
                limited helper automatically repays debt to protect you from auto-payoff, and can
                never withdraw your funds anywhere else.
              </p>
              <div className="grid grid-cols-3 gap-4 pt-2">
                <div className="rounded-[12px] bg-paper p-3.5">
                  <span className="block text-[12px] text-muted">Activates at</span>
                  <span className="mt-1 block text-[18px] font-semibold text-ink">87% LTV</span>
                </div>
                <div className="rounded-[12px] bg-paper p-3.5">
                  <span className="block text-[12px] text-muted">Backup cash</span>
                  <span className="mt-1 block text-[18px] font-semibold text-ink">$20,000</span>
                </div>
                <div className="rounded-[12px] bg-paper p-3.5">
                  <span className="block text-[12px] text-muted">Withdraw rights</span>
                  <span className="mt-1 block text-[18px] font-semibold text-ok">None (0%)</span>
                </div>
              </div>
            </div>
            <div className="lg:col-span-4 flex justify-center">
              <div className="w-full max-w-[160px]">
                <Art id="A18" manifest={manifest} sizes="160px" />
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
