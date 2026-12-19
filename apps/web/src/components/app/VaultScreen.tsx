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
  shortenHash,
} from "../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  SerialStamp,
  WaxSeal,
  type WaxSealTone,
} from "../engraving";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { AstrolabeDial } from "./AstrolabeDial";

type VaultTab = "ledger" | "refusals" | "autopilot";
type TicketMode = "repay" | "borrow" | "move-out";

interface LedgerEventRow {
  beatId: FixtureBeatId;
  title: string;
  impact: string;
  counterparty: string;
  ledger: number | null;
  txHash: string;
  outcome: "success" | "refused";
  code?: string;
}

const RECEIPT_TIMELINE: ReadonlyArray<LedgerEventRow> = [
  {
    beatId: "B01",
    title: "Lending pool seeded",
    impact: "+2,000,000 USDC",
    counterparty: "Pool . LP Deposit",
    ledger: 6316881,
    txHash: "4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db",
    outcome: "success",
  },
  {
    beatId: "B02b",
    title: "Oriel smart account deployed",
    impact: "Pre-authorized CREATE",
    counterparty: "CDJBU...Z7REN",
    ledger: 6316885,
    txHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    outcome: "success",
  },
  {
    beatId: "B02c",
    title: "Fund shares deposited to custody",
    impact: "+1,200,000 ORSH",
    counterparty: "Owner -> Oriel Vault",
    ledger: 6316887,
    txHash: "2a4d590051ec193e2d754a65c7cfa6f5d93199088001296badcdc9c273ce026a",
    outcome: "success",
  },
  {
    beatId: "B03",
    title: "Lookalike ORSH token blocked",
    impact: "0 shares accepted",
    counterparty: "Preflight Simulation",
    ledger: null,
    txHash: "",
    outcome: "refused",
    code: "#300",
  },
  {
    beatId: "B04",
    title: "Loan #1 opened (1 signature)",
    impact: "1,000,000 USDC . 83.54%",
    counterparty: "CAP-71 . 0.25% Fee",
    ledger: 6316889,
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    outcome: "success",
  },
  {
    beatId: "B05",
    title: "Pledged share move blocked",
    impact: "100,000 ORSH denied",
    counterparty: "__check_auth Lien",
    ledger: 6316891,
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    outcome: "refused",
    code: "#100",
  },
  {
    beatId: "B06",
    title: "Issuer NAV marked to $0.9550",
    impact: "LTV 87.47% . At risk",
    counterparty: "Simulated NAV Feed",
    ledger: 6316893,
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    outcome: "success",
  },
  {
    beatId: "B07",
    title: "Unapproved 5.76% NAV jump blocked",
    impact: "$0.9000 jump denied",
    counterparty: "5% Step Guard",
    ledger: null,
    txHash: "",
    outcome: "refused",
    code: "#401",
  },
  {
    beatId: "B08",
    title: "Issuer override NAV to $0.9000",
    impact: "LTV 92.82% . Foreclosable",
    counterparty: "Explicit Override",
    ledger: 6316895,
    txHash: "7f418358cf551cc042be09270e5e466724b7f8bc73f331896d6b57644314f45a",
    outcome: "success",
  },
  {
    beatId: "B09",
    title: "Atomic keeper foreclosure",
    impact: "0 bad debt . +40,177 ORSH",
    counterparty: "Allowlisted Keeper",
    ledger: 6316900,
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    outcome: "success",
  },
  {
    beatId: "B10",
    title: "Residual shares returned to owner",
    impact: "40,177.45 ORSH freed",
    counterparty: "Lien Released",
    ledger: 6316902,
    txHash: "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
    outcome: "success",
  },
];

const STRESS_REGIMES: ReadonlyArray<{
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

export interface VaultScreenProps {
  manifest: ArtManifest;
}

/**
 * Institutional Prime-Brokerage Credit Workstation (/app):
 * - Full-bleed edge-to-edge layout spanning 100% viewport width with 1px hairline divisions.
 * - Top 5-column KPI ledger strip (Collateral Value, Principal, Total Debt, 85% Headroom, Liq Buffer/APR).
 * - Main 12-column hairline split:
 *   - Left 8 cols: Self-Custody Position header (plate-vault inlay), Interactive NAV Stress Regime Strip,
 *     Custody & Invariants Spec Grid, and Full-Width Tabular Ledger / Refusals / Autopilot workspace.
 *   - Right 4 cols: Sticky Astrolabe Risk Instrument + Integrated Execution Desk Ticket (Repay | Borrow | Move Out)
 *     with live Before -> After LTV simulation + On-Chain Guardrail Verification links.
 */
export function VaultScreen({ manifest }: VaultScreenProps) {
  const devState = useClientQueryParam("state");
  const tabParam = useClientQueryParam("tab") as VaultTab | null;
  const actionParam = useClientQueryParam("action");
  const fixtureManifest = useOrielManifest();
  const fixtureScenario = useOrielScenario();

  const { session, openModal, connectFixtureDemo } = useWallet();
  const { activeBeat, setActiveBeat, openConsole } = useAppSession();
  const { push } = useToast();

  // Map ?state= dev switcher cleanly to fixture beats so every state is screenshottable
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

  const [tab, setTab] = useState<VaultTab>("ledger");
  const [ticketMode, setTicketMode] = useState<TicketMode>("repay");
  const [repayAmount, setRepayAmount] = useState("250000");
  const [actionBusy, setActionBusy] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [refusalProven, setRefusalProven] = useState<{ lien: boolean; issuer: boolean }>({
    lien: false,
    issuer: false,
  });

  useEffect(() => {
    if (tabParam === "ledger" || tabParam === "autopilot" || tabParam === "refusals") {
      setTab(tabParam);
    }
  }, [tabParam]);

  useEffect(() => {
    if (actionParam === "repay") setTicketMode("repay");
  }, [actionParam]);

  const isDisconnected = devState === "disconnected";
  const showConnectedDemo = !isDisconnected && (Boolean(session) || devState !== null || true);

  // Core derived position figures (100% from @oriel/sdk fixture or testnet snapshots)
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
  const navPrice = nav?.price ?? 10_000_000n;
  const collateralUsd = (sharesRaw * navPrice) / 10_000_000n;
  const debtRaw = hasOpenLoan ? (position?.debt ?? 10_025_000_000_000n) : 0n;
  const principalRaw = hasOpenLoan ? 10_000_000_000_000n : 0n;
  const maxLineUsd = (collateralUsd * 8500n) / 10_000n;
  const headroomUsd = maxLineUsd > debtRaw ? maxLineUsd - debtRaw : 0n;

  const ltvBps = hasOpenLoan ? (position?.ltvBps ?? 8354) : 0;
  const ltvNum = ltvBps / 100;
  const liqNavRaw = hasOpenLoan ? computeLiquidationNav(debtRaw, sharesRaw, 9000) : 0n;
  const navBufferPct =
    hasOpenLoan && navPrice > 0n
      ? ((Number(navPrice) - Number(liqNavRaw)) / Number(navPrice)) * 100
      : null;

  const pledgedDisplay = formatShares(sharesRaw, isForeclosed ? 2 : 0);
  const navDisplay = `$${formatNav(navPrice)}`;
  const liqNavDisplay = hasOpenLoan ? `$${formatNav(liqNavRaw)}` : "None";
  const borrowAprText = formatBps(pool?.aprBps ?? 500);

  // Live Repay ticket calculation (Before -> After LTV)
  const repayParsed = useMemo(() => {
    const raw = parseUnits(repayAmount, 7) ?? 0n;
    return raw > debtRaw ? debtRaw : raw;
  }, [repayAmount, debtRaw]);
  const projectedDebt = debtRaw > repayParsed ? debtRaw - repayParsed : 0n;
  const projectedLtvBps = hasOpenLoan
    ? computeLtvBps(projectedDebt, sharesRaw, navPrice)
    : 0;
  const releasesLien = hasOpenLoan && projectedDebt === 0n && repayParsed > 0n;

  let sealLabel = "Active";
  let sealCode: string | undefined;
  let sealTone: WaxSealTone = "ok";
  if (isEmpty) {
    sealLabel = "No loan";
    sealTone = "ink";
  } else if (isForeclosed) {
    sealLabel = "Settled";
    sealTone = "ok";
  } else if (ltvNum >= 90) {
    sealLabel = "Foreclosable";
    sealCode = "#401 OVERRIDE";
    sealTone = "oxblood";
  } else if (ltvNum >= 87) {
    sealLabel = "At risk";
    sealTone = "ochre";
  }

  const orielAddress = account?.address ?? fixtureScenario.account;
  const fundIssuerShort = shortenAddress(fixtureManifest.assets.fundShare.issuer, 6, 4);
  const marketShort = shortenAddress(fixtureManifest.contracts["oriel-market"].contractId, 6, 4);
  const currentLedger = position?.asOfLedger ?? 6316889;

  // Disconnected view: full-bleed architectural custody gate
  if (isDisconnected || !showConnectedDemo) {
    return (
      <section className="w-full min-h-[calc(100dvh-56px)] grid grid-cols-1 lg:grid-cols-12 border-b border-hairline">
        <div className="lg:col-span-6 relative min-h-[340px] lg:min-h-full overflow-hidden bg-paper-2 border-b lg:border-b-0 lg:border-r border-hairline">
          <Art
            id="A17"
            manifest={manifest}
            fill
            priority
            sizes="(min-width: 1024px) 50vw, 100vw"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-basalt/65 via-basalt/20 to-transparent" />
          <div className="absolute bottom-6 left-6 right-6 flex items-center justify-between text-bone">
            <SerialStamp serial="ORIEL TREASURY VAULT" ledger={6316900} tone="bone" />
            <span className="font-mono text-[10.5px] uppercase tracking-[0.09em] text-bone/85">
              SELF-CUSTODY . PROTOCOL 30
            </span>
          </div>
        </div>

        <div className="lg:col-span-6 relative flex flex-col justify-between bg-vellum p-8 sm:p-12 lg:p-16 overflow-hidden">
          <GuillocheRosette
            size={380}
            tone="ink"
            className="absolute -right-16 -bottom-16 opacity-[0.06]"
          />
          <div className="relative z-10 space-y-5 max-w-[520px]">
            <p className="font-mono-label text-muted">INSTITUTIONAL SELF-CUSTODY CREDIT</p>
            <h1 className="font-display text-[clamp(40px,4.4vw,64px)] leading-[1.01] text-ink">
              Connect a Stellar wallet to open your vault.
            </h1>
            <p className="text-[16px] leading-[1.58] text-ink-2">
              Your Oriel smart account derives deterministically from your signer key. Pledged fund
              shares stay inside your own account under an on-chain lien and never enter a pooled
              lending contract.
            </p>
          </div>

          <div className="relative z-10 mt-10 flex flex-wrap items-center gap-3 border-t border-hairline pt-6">
            <Button variant="primary" size="lg" onClick={openModal}>
              Connect wallet
              <ArrowRightIcon size={14} />
            </Button>
            <Button variant="secondary" size="lg" onClick={connectFixtureDemo}>
              Load Alice&rsquo;s testnet desk
            </Button>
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
        title: "Oriel account address copied",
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
        title: `Fixture repayment simulated (${formatUsdc(repayParsed, 2)})`,
        description: releasesLien
          ? "Full payoff releases Loan #1 lien so ORSH can move out freely."
          : `Projected LTV moves from ${formatBps(ltvBps)} to ${formatBps(projectedLtvBps)}.`,
        serial: `LOAN #1 . ${effectiveBeat}`,
        tone: "ok",
      });
    }, 550);
  };

  const triggerLienRefusal = () => {
    setRefusalProven((prev) => ({ ...prev, lien: true }));
    push({
      title: "LienActive (#100) refused transfer",
      description:
        "Your Oriel account's __check_auth blocked moving 100,000 pledged ORSH while Loan #1 is open.",
      serial: "NO. B05 . LEDGER 6316891",
      href: txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"),
      hrefLabel: "Inspect failed tx on Stellar Expert",
      tone: "danger",
    });
  };

  const triggerIssuerRefusal = () => {
    setRefusalProven((prev) => ({ ...prev, issuer: true }));
    push({
      title: "UnknownIssuer (#300) refused lookalike",
      description:
        "Lookalike ORSH from GB6HRE...4EL3 failed preflight pinning before any signature prompt.",
      serial: "NO. B03 . SIMULATION",
      tone: "danger",
    });
  };

  const runSimulatedMoveOut = () => {
    setActiveBeat("B10");
    push({
      title: "Residual shares returned to wallet",
      description: "40,177.45 ORSH moved out cleanly at ledger 6316902.",
      serial: "NO. B10 . LEDGER 6316902",
      href: txExplorerUrl("0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492"),
      tone: "ok",
    });
  };

  // Position of live indicator along NAV stress bar (70% .. 100% LTV scale)
  const stressMarkerPct = Math.min(100, Math.max(0, ((ltvNum - 70) / 30) * 100));

  return (
    <div className="w-full">
      {/* Risk-ramp escalation ribbon (only when AtRisk ochre or Foreclosable oxblood) */}
      {hasOpenLoan && ltvNum >= 87 && (
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b px-5 lg:px-7 py-3",
            ltvNum >= 90
              ? "border-oxblood bg-oxblood text-bone"
              : "border-ochre-text/40 bg-ochre text-ink",
          )}
        >
          <div className="flex flex-wrap items-center gap-3">
            <WaxSeal
              label={ltvNum >= 90 ? "Foreclosable" : "At risk"}
              tone={ltvNum >= 90 ? "bone" : "ochre"}
              size="sm"
            />
            <p className="text-[13.5px]">
              {ltvNum >= 90
                ? `NAV ${navDisplay} pushed LTV to ${formatBps(ltvBps)}. Any allowlisted keeper can settle Loan #1 atomically with 0 bad debt.`
                : `NAV ${navDisplay} crossed the 87.00% warning threshold (LTV ${formatBps(ltvBps)}). Repay debt or arm Autopilot before 90.00%.`}
            </p>
          </div>
          <Button
            variant={ltvNum >= 90 ? "inverted" : "primary"}
            size="sm"
            onClick={() => openConsole(ltvNum >= 90 ? "keeper" : "issuer")}
          >
            {ltvNum >= 90 ? "Open Keeper console" : "Open Demo console"}
          </Button>
        </div>
      )}

      {/* Full-bleed Institutional Account Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
          <div className="flex items-center gap-3">
            <span className="font-mono-label text-muted">CUSTODY VAULT</span>
            <WaxSeal label={sealLabel} code={sealCode} tone={sealTone} size="sm" />
          </div>

          <span aria-hidden="true" className="hidden sm:inline h-4 w-px bg-hairline" />

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-ink-2 tabular-nums">
            <a
              href={contractExplorerUrl(orielAddress)}
              target="_blank"
              rel="noreferrer noopener"
              className="text-ink font-medium underline-offset-4 hover:text-gilt-600 hover:underline"
            >
              {shortenAddress(orielAddress, 8, 6)}
            </a>
            <button
              type="button"
              onClick={() => void copyOriel()}
              aria-label="Copy Oriel account address"
              className="inline-flex size-6 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
            >
              {copiedAddr ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
            </button>
            <span className="text-muted">
              . ORSH Issuer {fundIssuerShort}
            </span>
            <span className="text-[10px] uppercase tracking-[0.08em] text-sim">
              (Simulated fund share)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <SerialStamp
            serial={isEmpty ? "ACCOUNT READY" : `NO. 0001 . ${effectiveBeat}`}
            ledger={currentLedger}
          />
          <Button variant="primary" size="sm" href="/app/borrow">
            {hasOpenLoan ? "Borrow USDC" : "Open credit line"}
            <ArrowRightIcon size={12} />
          </Button>
        </div>
      </div>

      {/* Full-bleed 5-Column Institutional KPI Ledger Strip */}
      <section
        aria-label="Position summary metrics"
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 border-b border-hairline bg-vellum divide-y xl:divide-y-0 md:divide-x divide-hairline"
      >
        <div className="px-4 sm:px-5 lg:px-7 py-4 border-r border-hairline md:border-r-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Collateral value (NAV)
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            ${formatUnits(collateralUsd, { maxFractionDigits: 2 })}
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
            {pledgedDisplay} ORSH @ {navDisplay}
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Principal drawn
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            ${formatUnits(principalRaw, { maxFractionDigits: 2 })}
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
            {hasOpenLoan ? "Loan #1 . Simulated USDC" : "No principal drawn"}
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-7 py-4 border-r border-hairline md:border-r-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Total debt (incl. fee)
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            ${formatUnits(debtRaw, { maxFractionDigits: 2 })}
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
            {hasOpenLoan ? "Includes 0.25% origination fee" : "Lien released . 0 bad debt"}
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Headroom to 85% cap
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            ${formatUnits(headroomUsd, { maxFractionDigits: 2 })}
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
            Max line ${formatUnits(maxLineUsd, { maxFractionDigits: 0 })}
          </span>
        </div>

        <div className="col-span-2 md:col-span-1 px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            NAV buffer / Borrow APR
          </span>
          <div
            className={cn(
              "mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium tabular-nums",
              navBufferPct === null
                ? "text-ok"
                : navBufferPct <= 0
                  ? "text-oxblood"
                  : navBufferPct < 4
                    ? "text-ochre-text"
                    : "text-ink",
            )}
          >
            {navBufferPct === null
              ? "Safe"
              : navBufferPct <= 0
                ? `${navBufferPct.toFixed(2)}% Breached`
                : `-${navBufferPct.toFixed(2)}% NAV`}
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
            Liq {liqNavDisplay} . {borrowAprText} APR
          </span>
        </div>
      </section>

      {/* Main 12-Column Full-Bleed Prime-Brokerage Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 border-b border-hairline">
        {/* LEFT / MAIN WORKSPACE (8 cols) */}
        <div className="xl:col-span-8 xl:border-r border-hairline flex flex-col">
          {/* A. Dominant Self-Custody Position Plate + Interactive NAV Stress Strip */}
          <section className="relative overflow-hidden border-b border-hairline bg-vellum">
            {/* Subtle dimmed plate-vault painting inlaid along the right edge on desktop */}
            <div
              aria-hidden="true"
              className="pointer-events-none hidden lg:block absolute inset-y-0 right-0 w-[38%] opacity-[0.15]"
              style={{
                maskImage:
                  "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.85) 55%, rgba(0,0,0,1) 100%)",
                WebkitMaskImage:
                  "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.85) 55%, rgba(0,0,0,1) 100%)",
              }}
            >
              <Art id="A17" manifest={manifest} fill sizes="32vw" />
            </div>

            <GuillocheRosette
              size={340}
              tone="ink"
              className="absolute -left-20 -bottom-20 opacity-[0.05]"
            />

            <MicroTextBorder className="border-t-0" />

            <div className="relative z-10 px-5 lg:px-7 py-6 sm:py-7 space-y-6">
              {/* Dominant Collateral Numeral (strictly 1 H1 per page) */}
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <span className="font-mono-label text-muted">
                    {isForeclosed
                      ? "RESIDUAL SELF-CUSTODIED SHARES"
                      : "SELF-CUSTODIED COLLATERAL IN PLACE"}
                  </span>
                  <h1 className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <Odometer
                      value={pledgedDisplay}
                      triggerOnView={false}
                      className="font-display-num text-[clamp(44px,4.8vw,74px)] leading-none text-ink"
                    />
                    <span className="font-mono text-[12px] uppercase tracking-[0.09em] text-muted">
                      ORSH . 0 shares moved to pool
                    </span>
                  </h1>
                  {isForeclosed && (
                    <p className="mt-2.5 max-w-[60ch] text-[14px] text-ok">
                      Foreclosure settled atomically at ledger 6316900 with 0 bad debt. Lien
                      released; residual shares are ready to withdraw in the right desk ticket.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openConsole("issuer")}
                    className="border border-hairline bg-paper px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink hover:border-ink transition-colors cursor-pointer"
                  >
                    Simulate NAV mark
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("refusals")}
                    className="border border-hairline bg-paper px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-2 hover:border-ink hover:text-ink transition-colors cursor-pointer"
                  >
                    Test #100 / #300 guards
                  </button>
                </div>
              </div>

              {/* Interactive NAV Stress & Regime Calibration Strip */}
              <div className="border border-hairline bg-paper/92 p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.09em] text-ink">
                    NAV STRESS &amp; RISK REGIME MONITOR (CLICK TO PREVIEW BEAT)
                  </span>
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted tabular-nums">
                    STEP GUARD 5.00% (#401) . MAX AGE 72H (#402)
                  </span>
                </div>

                {/* Engraved risk ramp bar (70% -> 85% max -> 87% warn -> 90% liq -> 100%) */}
                <div className="relative h-2.5 w-full bg-paper-2 border border-hairline overflow-visible">
                  <div
                    className="absolute inset-y-0 left-0 bg-gilt-600/28"
                    style={{ width: "50%" }}
                  />
                  <div
                    className="absolute inset-y-0 bg-ochre"
                    style={{ left: "50%", width: "16.67%" }}
                  />
                  <div
                    className="absolute inset-y-0 right-0 bg-oxblood/75"
                    style={{ left: "66.67%" }}
                  />
                  {/* Threshold vertical ticks */}
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -bottom-1.5 w-[1.5px] bg-ink"
                    style={{ left: "50%" }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -bottom-1.5 w-[1.5px] bg-ochre-text"
                    style={{ left: "56.67%" }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -bottom-1.5 w-[1.5px] bg-oxblood"
                    style={{ left: "66.67%" }}
                  />
                  {/* Live LTV marker */}
                  {hasOpenLoan && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-3.5 rounded-full border-2 border-ink bg-vellum shadow-sm transition-[left] duration-400 ease-[var(--ease-out)]"
                      style={{ left: `${stressMarkerPct}%` }}
                    />
                  )}
                </div>

                {/* Clickable 4-beat institutional scenario strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STRESS_REGIMES.map((r) => {
                    const active = effectiveBeat === r.beat;
                    return (
                      <button
                        key={r.beat}
                        type="button"
                        onClick={() => setActiveBeat(r.beat)}
                        className={cn(
                          "flex flex-col items-start gap-0.5 border px-3 py-2 text-left transition-colors cursor-pointer",
                          active
                            ? r.tone === "oxblood"
                              ? "border-oxblood bg-oxblood text-bone"
                              : r.tone === "ochre"
                                ? "border-ochre-text bg-ochre text-ink"
                                : "border-ink bg-ink text-bone"
                            : "border-hairline bg-vellum text-ink hover:border-ink/50",
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-1 font-mono text-[10px] uppercase tracking-[0.08em]">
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
              </div>
            </div>
          </section>

          {/* B. Custody & Protocol Guardrail Specification Strip (4-col flush hairline row) */}
          <section
            aria-label="Custody and protocol parameters"
            className="grid grid-cols-2 lg:grid-cols-4 border-b border-hairline bg-paper divide-y lg:divide-y-0 sm:divide-x divide-hairline"
          >
            <div className="px-5 py-3.5">
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
                Lien contract
              </span>
              <span className="mt-1 block font-mono text-[12px] font-medium text-ink tabular-nums">
                Market {marketShort}
              </span>
              <span className="block font-mono text-[10px] text-ok">__check_auth active</span>
            </div>
            <div className="px-5 py-3.5">
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
                Issuer pinning
              </span>
              <span className="mt-1 block font-mono text-[12px] font-medium text-ink tabular-nums">
                {fundIssuerShort}
              </span>
              <span className="block font-mono text-[10px] text-muted">UnknownIssuer #300</span>
            </div>
            <div className="px-5 py-3.5">
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
                Risk thresholds
              </span>
              <span className="mt-1 block font-mono text-[12px] font-medium text-ink tabular-nums">
                85% / 87% / 90%
              </span>
              <span className="block font-mono text-[10px] text-muted">Max / Warn / Liq LTV</span>
            </div>
            <div className="px-5 py-3.5">
              <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
                Settlement terms
              </span>
              <span className="mt-1 block font-mono text-[12px] font-medium text-ink tabular-nums">
                3% disc . 1% fee
              </span>
              <span className="block font-mono text-[10px] text-muted">Atomic 1-tx foreclosure</span>
            </div>
          </section>

          {/* C. Full-Width Tabbed Institutional Ledger / Refusals / Autopilot Workspace */}
          <section aria-label="Vault detail tabs" className="flex-1 bg-vellum">
            <div
              role="tablist"
              aria-label="Vault views"
              className="flex items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 overflow-x-auto oriel-scroll"
            >
              <div className="flex items-center gap-6">
                {(
                  [
                    { id: "ledger", label: "Activity Ledger", meta: "11 receipts" },
                    { id: "refusals", label: "On-Chain Refusals", meta: "#100 . #300" },
                    { id: "autopilot", label: "Autopilot Buffer", meta: "Tier 1" },
                  ] as const
                ).map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(t.id)}
                      className={cn(
                        "relative inline-flex min-h-12 items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] whitespace-nowrap transition-colors cursor-pointer",
                        active ? "text-ink" : "text-muted hover:text-ink",
                      )}
                    >
                      <span>{t.label}</span>
                      <span className="text-[10px] opacity-65">{t.meta}</span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[2px] bg-ink"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <Link
                href="/app/proof"
                className="hidden sm:inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted hover:text-ink whitespace-nowrap"
              >
                <span>Full proof registry</span>
                <ArrowRightIcon size={12} />
              </Link>
            </div>

            {/* Tab 1: Full-width dense tabular institutional ledger */}
            {tab === "ledger" && (
              <div className="overflow-x-auto oriel-scroll">
                <table className="w-full min-w-[740px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline bg-paper/65 font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                      <th className="px-5 lg:px-7 py-3 font-medium w-16">Beat</th>
                      <th className="px-4 py-3 font-medium">Event</th>
                      <th className="px-4 py-3 font-medium">Impact / Value</th>
                      <th className="px-4 py-3 font-medium">Mechanism</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-5 lg:px-7 py-3 font-medium text-right">Ledger / Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline text-[13.5px]">
                    {RECEIPT_TIMELINE.map((evt) => {
                      const isCurrent = evt.beatId === effectiveBeat;
                      return (
                        <tr
                          key={evt.beatId}
                          onClick={() => setActiveBeat(evt.beatId)}
                          className={cn(
                            "transition-colors cursor-pointer",
                            isCurrent ? "bg-paper-2/90" : "hover:bg-paper/60",
                          )}
                        >
                          <td className="px-5 lg:px-7 py-3.5 font-mono text-[11px] font-medium tabular-nums">
                            <span className={isCurrent ? "text-gilt-600" : "text-muted"}>
                              {evt.beatId}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-ink">{evt.title}</span>
                              {isCurrent && (
                                <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-gilt-600">
                                  Active
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[12px] text-ink tabular-nums whitespace-nowrap">
                            {evt.impact}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[11.5px] text-ink-2 whitespace-nowrap">
                            {evt.counterparty}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {evt.outcome === "refused" ? (
                              <WaxSeal label="Refused" code={evt.code} tone="oxblood" size="sm" />
                            ) : (
                              <WaxSeal label="Landed" tone="ok" size="sm" />
                            )}
                          </td>
                          <td className="px-5 lg:px-7 py-3.5 text-right whitespace-nowrap">
                            {evt.txHash ? (
                              <a
                                href={txExplorerUrl(evt.txHash)}
                                target="_blank"
                                rel="noreferrer noopener"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink underline-offset-4 hover:text-gilt-600 hover:underline tabular-nums"
                              >
                                <span className="text-muted">{evt.ledger}</span>
                                <span>{shortenHash(evt.txHash, 5, 4)}</span>
                                <ArrowUpRightIcon size={12} />
                              </a>
                            ) : (
                              <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                                Simulation
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 2: On-Chain Refusals proof workbench */}
            {tab === "refusals" && (
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-hairline">
                <div className="p-6 lg:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                      <SerialStamp serial="NO. B05" ledger={6316891} />
                      <WaxSeal label="LienActive" code="#100" tone="oxblood" size="sm" />
                    </div>
                    <h2 className="font-display text-[28px] leading-tight text-ink">
                      Pledged shares cannot leave custody.
                    </h2>
                    <p className="text-[14.5px] leading-relaxed text-ink-2">
                      Every authorization request to your Oriel smart account runs through{" "}
                      <code className="font-mono text-[12.5px] text-ink">__check_auth</code>. Any
                      transfer or allowance call touching a pledged asset fails on-chain while a
                      lien is active.
                    </p>

                    {refusalProven.lien && (
                      <div className="border border-oxblood/35 bg-danger-fill/55 p-4 space-y-2">
                        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood">
                          REFUSED ON-CHAIN . ERROR #100
                        </p>
                        <p className="text-[13px] text-ink-2">
                          100,000 ORSH transfer rejected. Vault balance remained 1,200,000 ORSH.
                        </p>
                        <a
                          href={txExplorerUrl(
                            "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
                          )}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-gilt-600"
                        >
                          <span>Verify ledger 6316891</span>
                          <ArrowUpRightIcon size={12} />
                        </a>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-hairline">
                    <Button variant="danger" size="md" onClick={triggerLienRefusal}>
                      Try to move pledged shares
                    </Button>
                  </div>
                </div>

                <div className="p-6 lg:p-8 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                      <SerialStamp serial="NO. B03" ledger="SIMULATION" />
                      <WaxSeal label="UnknownIssuer" code="#300" tone="oxblood" size="sm" />
                    </div>
                    <h2 className="font-display text-[28px] leading-tight text-ink">
                      Lookalike tokens fail before signing.
                    </h2>
                    <p className="text-[14.5px] leading-relaxed text-ink-2">
                      Collateral is pinned strictly to the canonical SAC address and issuer (
                      {fundIssuerShort}). A lookalike ORSH minted by another issuer is refused in
                      simulation before any wallet prompt appears.
                    </p>

                    {refusalProven.issuer && (
                      <div className="border border-oxblood/35 bg-danger-fill/55 p-4 space-y-1.5">
                        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood">
                          REFUSED IN SIMULATION . ERROR #300
                        </p>
                        <p className="text-[13px] text-ink-2">
                          Issuer GB6HRE...4EL3 does not match registered collateral. No on-chain
                          hash is claimed by design.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-hairline">
                    <Button variant="secondary" size="md" onClick={triggerIssuerRefusal}>
                      Try a lookalike ORSH token
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Autopilot Tier 1 preview frame */}
            {tab === "autopilot" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center p-6 lg:p-8">
                <div className="lg:col-span-8 space-y-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono-label text-muted">AUTOPILOT PROTECT . TIER 1 FRAME</span>
                    <WaxSeal label="Preview" tone="sim" size="sm" />
                  </div>
                  <h2 className="font-display text-[clamp(28px,3vw,42px)] leading-[1.04] text-ink">
                    Scoped rescue buffer armed at 87% LTV.
                  </h2>
                  <p className="max-w-[58ch] text-[14.5px] leading-[1.58] text-ink-2">
                    Before opening a loan, the owner registers a scoped helper key paired with a
                    dedicated USDC buffer inside their Oriel account. The helper may only invoke{" "}
                    <code className="font-mono text-[12.5px] text-ink">repay</code> or{" "}
                    <code className="font-mono text-[12.5px] text-ink">add_collateral</code> when
                    LTV crosses 87% and NAV is fresh. Any other call reverts with{" "}
                    <code className="font-mono text-[12.5px] text-ink">HelperScopeViolation</code>.
                  </p>

                  <div className="grid grid-cols-3 gap-4 border-t border-hairline pt-5">
                    <div>
                      <span className="block font-mono-label text-muted">Trigger</span>
                      <span className="mt-1 block font-mono text-[17px] font-medium text-ink">
                        87.00% LTV
                      </span>
                    </div>
                    <div>
                      <span className="block font-mono-label text-muted">Rescue buffer</span>
                      <span className="mt-1 block font-mono text-[17px] font-medium text-ink">
                        20,000 USDC
                      </span>
                    </div>
                    <div>
                      <span className="block font-mono-label text-muted">Policy lock</span>
                      <span className="mt-1 block font-mono text-[14px] text-ink-2">
                        AccountLocked #101
                      </span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4 flex justify-center">
                  <div className="w-full max-w-[200px]">
                    <Art id="A18" manifest={manifest} sizes="200px" />
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT STICKY RISK & EXECUTION RAIL (4 cols) */}
        <aside className="xl:col-span-4 bg-vellum flex flex-col divide-y divide-hairline">
          {/* 1. Astrolabe Risk & Health Instrument */}
          <div className="p-5 lg:p-6">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-hairline">
              <span className="font-mono-label text-muted">HEALTH INSTRUMENT</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
                Simulated NAV
              </span>
            </div>

            <AstrolabeDial
              ltvPercent={ltvNum}
              statusLabel={sealLabel}
              statusCode={sealCode}
              statusTone={sealTone}
              navText={navDisplay}
              liquidationNavText={liqNavDisplay}
              className="mt-4"
            />
          </div>

          {/* 2. Integrated Desk Execution Ticket (Repay | Borrow | Move Out) */}
          <div className="p-5 lg:p-6 space-y-5 bg-paper/55">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-label text-ink">DESK EXECUTION TICKET</span>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                LOAN #1
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Desk actions"
              className="grid grid-cols-3 border border-hairline bg-vellum p-0.5"
            >
              {(
                [
                  { id: "repay", label: "Repay" },
                  { id: "borrow", label: "Borrow" },
                  { id: "move-out", label: "Move out" },
                ] as const
              ).map((m) => {
                const active = ticketMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTicketMode(m.id)}
                    className={cn(
                      "min-h-9 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] transition-colors cursor-pointer",
                      active ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* Ticket Mode A: Repay Debt with live Before -> After LTV simulation */}
            {ticketMode === "repay" && (
              <div className="space-y-4">
                {hasOpenLoan ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="desk-repay-input"
                          className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted"
                        >
                          Repay amount (USDC)
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[
                            { label: "25%", val: "250625" },
                            { label: "50%", val: "501250" },
                            { label: "100%", val: "1002500" },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => setRepayAmount(p.val)}
                              className="border border-hairline bg-vellum px-2 py-0.5 font-mono text-[10px] text-ink hover:border-ink cursor-pointer"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 border-b-2 border-ink/30 focus-within:border-ink pb-1.5">
                        <input
                          id="desk-repay-input"
                          type="text"
                          inputMode="decimal"
                          value={repayAmount}
                          onChange={(e) => setRepayAmount(e.target.value)}
                          className="w-full min-w-0 bg-transparent font-display-num text-[34px] leading-none text-ink focus:outline-none"
                        />
                        <span className="font-mono text-[11px] uppercase text-muted">USDC</span>
                      </div>
                    </div>

                    <dl className="divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                      <div className="flex justify-between py-2">
                        <dt className="text-muted">Projected LTV</dt>
                        <dd className="text-ink font-medium">
                          {formatBps(ltvBps)} -&gt;{" "}
                          <span className="text-ok">{formatBps(projectedLtvBps)}</span>
                        </dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-muted">Remaining debt</dt>
                        <dd className="text-ink">{formatUsdc(projectedDebt, 2)}</dd>
                      </div>
                      <div className="flex justify-between py-2">
                        <dt className="text-muted">Lien effect</dt>
                        <dd className={releasesLien ? "text-ok font-medium" : "text-ink-2"}>
                          {releasesLien ? "Releases lien cleanly" : "Lien remains active"}
                        </dd>
                      </div>
                    </dl>

                    <Button
                      variant="primary"
                      size="md"
                      loading={actionBusy}
                      disabled={repayParsed <= 0n}
                      disabledReason="Enter an amount above 0."
                      onClick={runSimulatedRepay}
                      className="w-full"
                    >
                      Simulate Repay {formatUsdc(repayParsed, 0)}
                    </Button>
                  </>
                ) : (
                  <div className="border border-hairline bg-vellum p-4 space-y-3">
                    <p className="text-[13.5px] text-ink-2">
                      Loan #1 carries <strong>0.00 USDC</strong> debt. No repayment is required and
                      your Oriel account holds no active lien.
                    </p>
                    <Button variant="secondary" size="sm" href="/app/borrow" className="w-full">
                      Open a new credit line
                      <ArrowRightIcon size={12} />
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Ticket Mode B: Borrow Headroom quick launch */}
            {ticketMode === "borrow" && (
              <div className="space-y-4">
                <dl className="divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Available headroom (85%)</dt>
                    <dd className="text-ink font-medium">{formatUsdc(headroomUsd, 2)}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Variable Borrow APR</dt>
                    <dd className="text-ink">{borrowAprText}</dd>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <dt className="text-muted">Origination fee</dt>
                    <dd className="text-ink">0.25% (one signature)</dd>
                  </div>
                </dl>
                <Button variant="primary" size="md" href="/app/borrow" className="w-full">
                  Launch Borrow desk (CAP-71)
                  <ArrowRightIcon size={13} />
                </Button>
              </div>
            )}

            {/* Ticket Mode C: Move Out Shares (enforces LienActive #100 when open) */}
            {ticketMode === "move-out" && (
              <div className="space-y-4">
                {hasOpenLoan ? (
                  <div className="space-y-3.5">
                    <div className="border border-oxblood/35 bg-danger-fill/55 p-3.5 space-y-2">
                      <WaxSeal label="LienActive" code="#100" tone="oxblood" size="sm" />
                      <p className="text-[13px] leading-snug text-ink-2">
                        <strong>1,200,000 ORSH</strong> are locked inside{" "}
                        <span className="font-mono text-[11.5px] text-ink">
                          {shortenAddress(orielAddress, 6, 4)}
                        </span>{" "}
                        by <code className="font-mono text-[11.5px] text-ink">__check_auth</code>{" "}
                        until Loan #1 debt reaches 0.
                      </p>
                    </div>
                    <Button
                      variant="danger"
                      size="md"
                      onClick={triggerLienRefusal}
                      className="w-full"
                    >
                      Test LienActive (#100) refusal
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="border border-ok/35 bg-ok-fill/40 p-3.5 space-y-1.5">
                      <WaxSeal label="Lien cleared" tone="ok" size="sm" />
                      <p className="text-[13px] text-ink-2">
                        <strong>{pledgedDisplay} ORSH</strong> are unrestricted and ready to return
                        to your signer wallet.
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      size="md"
                      onClick={runSimulatedMoveOut}
                      className="w-full"
                    >
                      Simulate Move out ({pledgedDisplay} ORSH)
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Institutional Verification Checklist */}
          <div className="p-5 lg:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                ENFORCED PROTOCOL INVARIANTS
              </span>
              <Link
                href="/app/proof"
                className="font-mono text-[10px] uppercase tracking-[0.08em] text-gilt-600 hover:underline"
              >
                Audit trail -&gt;
              </Link>
            </div>
            <ul className="divide-y divide-hairline border-y border-hairline text-[12.5px]">
              {[
                { label: "Custody", val: "Own Oriel account (0 pooled)" },
                { label: "Transfer guard", val: "LienActive #100 verified" },
                { label: "Issuer pin", val: "UnknownIssuer #300 verified" },
                { label: "NAV step limit", val: "5.00% StepTooLarge #401" },
              ].map((row) => (
                <li key={row.label} className="flex items-center justify-between gap-2 py-2">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted">
                    {row.label}
                  </span>
                  <span className="font-mono text-[11px] text-ink">{row.val}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
