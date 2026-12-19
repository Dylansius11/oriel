"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import {
  useClientQueryParam,
  useOrielAccount,
  useOrielManifest,
  useOrielNav,
  useOrielPosition,
  useOrielScenario,
} from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { contractExplorerUrl, txExplorerUrl } from "../../lib/explorer";
import {
  formatBps,
  formatNav,
  formatShares,
  formatUsdc,
  shortenAddress,
  shortenHash,
} from "../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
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

type VaultTab = "ledger" | "autopilot" | "refusals";

const RECEIPT_TIMELINE: ReadonlyArray<{
  beatId: FixtureBeatId;
  title: string;
  detail: string;
  ledger: number | null;
  txHash: string;
  outcome: "success" | "refused";
  code?: string;
}> = [
  {
    beatId: "B01",
    title: "Lending pool seeded",
    detail: "2,000,000 USDC deposited into the variable-rate pool.",
    ledger: 6316881,
    txHash: "4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db",
    outcome: "success",
  },
  {
    beatId: "B02b",
    title: "Oriel account deployed",
    detail: "Deterministic smart account deployed at pre-authorized address CDJBU...Z7REN.",
    ledger: 6316885,
    txHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    outcome: "success",
  },
  {
    beatId: "B02c",
    title: "1,200,000 ORSH moved in",
    detail: "Simulated fund shares transferred from owner wallet into Oriel account.",
    ledger: 6316887,
    txHash: "2a4d590051ec193e2d754a65c7cfa6f5d93199088001296badcdc9c273ce026a",
    outcome: "success",
  },
  {
    beatId: "B04",
    title: "Loan #1 opened (1,000,000 USDC)",
    detail: "Single CAP-71 signature pledged 1,200,000 ORSH; debt 1,002,500.00 USDC at 83.54% LTV.",
    ledger: 6316889,
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    outcome: "success",
  },
  {
    beatId: "B05",
    title: "Transfer of pledged shares refused",
    detail: "Attempt to withdraw 100,000 ORSH rejected inside __check_auth.",
    ledger: 6316891,
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    outcome: "refused",
    code: "LIENACTIVE #100",
  },
  {
    beatId: "B06",
    title: "Issuer NAV marked to $0.9550",
    detail: "Simulated issuer lowered NAV by 4.50%; LTV moved to 87.47% (At risk).",
    ledger: 6316893,
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    outcome: "success",
  },
  {
    beatId: "B08",
    title: "Issuer override marked NAV to $0.9000",
    detail: "After #401 StepTooLarge refused unflagged jump, override moved LTV to 92.82%.",
    ledger: 6316895,
    txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
    outcome: "success",
  },
  {
    beatId: "B09",
    title: "Atomic keeper foreclosure",
    detail: "1,159,822.55 ORSH sold, 1,012,525.09 USDC repaid, 0 bad debt, 40,177.45 ORSH returned.",
    ledger: 6316900,
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    outcome: "success",
  },
  {
    beatId: "B10",
    title: "Residual shares moved out",
    detail: "Lien cleared; Alice withdrew her remaining 40,177.45 ORSH back to her wallet.",
    ledger: 6316902,
    txHash: "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
    outcome: "success",
  },
];

export interface VaultScreenProps {
  manifest: ArtManifest;
}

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

  const [tab, setTab] = useState<VaultTab>("ledger");
  const [inlineAction, setInlineAction] = useState<"repay" | "move-out" | null>(null);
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
    if (actionParam === "repay") setInlineAction("repay");
  }, [actionParam]);

  // Disconnected state: painted vignette, one sentence, Connect (also reachable via ?state=disconnected)
  const isDisconnected = devState === "disconnected";
  const showConnectedDemo = !isDisconnected && (Boolean(session) || devState !== null || true);

  if (isDisconnected || !showConnectedDemo) {
    return (
      <section className="mx-auto max-w-[1160px] py-8 sm:py-12">
        <RegistrationFrame
          surface="vellum"
          padded={false}
          className="grid grid-cols-1 lg:grid-cols-12 overflow-hidden shadow-[var(--shadow-layer)]"
        >
          <div className="lg:col-span-6 relative min-h-[280px] sm:min-h-[380px] overflow-hidden bg-paper-2 border-b lg:border-b-0 lg:border-r border-hairline">
            <Art
              id="A17"
              manifest={manifest}
              fill
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-basalt/60 via-basalt/15 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-bone">
              <SerialStamp serial="ORIEL VAULT" ledger={6316900} tone="bone" />
              <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-bone/80">
                SELF-CUSTODY
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 relative flex flex-col justify-between p-7 sm:p-10">
            <GuillocheRosette
              size={300}
              tone="ink"
              className="absolute -right-12 -bottom-12 opacity-[0.06]"
            />
            <div className="relative z-10 space-y-4">
              <span className="font-mono-label text-muted">VAULT ACCESS</span>
              <h1 className="font-display text-[clamp(36px,4vw,58px)] leading-[1.02] text-ink">
                Your shares stay in your own account.
              </h1>
              <p className="max-w-[44ch] text-[16px] leading-[1.56] text-ink-2">
                Connect Freighter to inspect your deterministic Oriel smart account, pledge
                fund shares in place, and borrow USDC without transferring custody.
              </p>
            </div>

            <div className="relative z-10 mt-8 flex flex-wrap items-center gap-3 pt-6 border-t border-hairline">
              <Button variant="primary" size="lg" onClick={openModal}>
                Connect wallet
                <ArrowRightIcon size={14} />
              </Button>
              <Button variant="secondary" size="lg" onClick={connectFixtureDemo}>
                Preview demo account
              </Button>
            </div>
          </div>
        </RegistrationFrame>
      </section>
    );
  }

  // Derive live display state from SDK queries
  const isForeclosed = effectiveBeat === "B09" || effectiveBeat === "B10" || position?.closeReason === "Foreclosed";
  const isEmpty = effectiveBeat === "B01" || effectiveBeat === "B02a" || effectiveBeat === "B02b";
  const hasOpenLoan = Boolean(position && position.closeReason === null && position.debt > 0n);

  const pledgedDisplay = isEmpty
    ? "0"
    : isForeclosed
      ? "40,177.45"
      : formatShares(position?.pledgedShares ?? 12_000_000_000_000n, 0);

  const debtDisplay = hasOpenLoan
    ? formatUsdc(position?.debt ?? 10_025_000_000_000n, 2)
    : "0.00 USDC";

  const borrowedDisplay = hasOpenLoan ? "1,000,000 USDC" : "0 USDC";
  const ltvNum = hasOpenLoan ? (position?.ltvBps ?? 8354) / 100 : 0;
  const navDisplay = `$${formatNav(nav?.price ?? 10_000_000n)}`;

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
  const currentLedger = position?.asOfLedger ?? 6316889;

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
      setInlineAction(null);
      push({
        title: `Fixture repayment simulated (${repayAmount} USDC)`,
        description:
          "Demo data mode does not submit transactions. Connect Freighter in testnet mode to sign.",
        serial: `LOAN #1 . ${effectiveBeat}`,
        tone: "ok",
      });
    }, 650);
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

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-8">
      {/* Subtle risk-ramp banner when viewing AtRisk (ochre) or Foreclosable (oxblood) beats */}
      {hasOpenLoan && ltvNum >= 87 && (
        <div
          className={cn(
            "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border px-5 py-3.5",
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
            <p className="text-[14px]">
              {ltvNum >= 90
                ? `NAV ${navDisplay} pushed LTV to ${formatBps(position?.ltvBps ?? 9282)}. Any allowlisted keeper can settle Loan #1 atomically.`
                : `NAV ${navDisplay} crossed the 87% warning threshold (LTV ${formatBps(position?.ltvBps ?? 8747)}). Repay or add collateral before 90%.`}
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

      {/* Top row: Dominant Position Panel (8 cols) + Astrolabe Health Instrument (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Dominant Position Panel */}
        <RegistrationFrame
          surface="vellum"
          padded={false}
          className="lg:col-span-8 relative flex flex-col justify-between overflow-hidden shadow-[var(--shadow-layer)]"
        >
          {/* Dimmed plate-vault painting inlaid along the right half on desktop */}
          <div
            aria-hidden="true"
            className="pointer-events-none hidden lg:block absolute inset-y-0 right-0 w-[44%] opacity-[0.17]"
            style={{
              maskImage: "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.85) 55%, rgba(0,0,0,1) 100%)",
              WebkitMaskImage:
                "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.85) 55%, rgba(0,0,0,1) 100%)",
            }}
          >
            <Art id="A17" manifest={manifest} fill sizes="40vw" />
          </div>

          {/* Guilloche rosette watermark behind the dominant shares figure */}
          <GuillocheRosette
            size={360}
            tone="ink"
            className="absolute -left-16 -bottom-16 opacity-[0.06]"
          />

          <MicroTextBorder className="border-t-0" />

          <div className="relative z-10 flex flex-1 flex-col justify-between p-6 sm:p-8">
            {/* Serial & asset pinning header */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-hairline">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono-label text-ink">
                    {isForeclosed ? "RESIDUAL . ORSH" : "PLEDGED . ORSH"}
                  </span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    ISSUER {fundIssuerShort}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
                    Simulated fund share
                  </span>
                </div>
                <SerialStamp
                  serial={isEmpty ? "ACCOUNT READY" : "No. 0001"}
                  ledger={currentLedger}
                />
              </div>

              {/* Dominant numeral (strictly 1 H1 per page) */}
              <div className="mt-6">
                <h1 className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Odometer
                    value={pledgedDisplay}
                    triggerOnView={false}
                    className="font-display-num text-[clamp(48px,6.2vw,84px)] text-ink"
                  />
                  <span className="font-mono text-[12px] uppercase tracking-[0.09em] text-muted">
                    {isForeclosed
                      ? "ORSH returned to holder"
                      : "ORSH locked in your Oriel account"}
                  </span>
                </h1>

                {isForeclosed && (
                  <p className="mt-3 max-w-[54ch] text-[14px] text-ok">
                    Foreclosure settled in one atomic transaction at ledger 6316900 with 0 bad debt.
                    Lien released; residual shares are free to move out.
                  </p>
                )}
              </div>

              {/* 3-column engraved credit & account strip */}
              <div className="mt-7 grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-hairline pt-5">
                <div>
                  <span className="block font-mono-label text-muted">Borrowed</span>
                  <span className="mt-1.5 block font-mono text-[20px] font-medium text-ink tabular-nums">
                    {borrowedDisplay}
                  </span>
                </div>
                <div>
                  <span className="block font-mono-label text-muted">Current debt</span>
                  <span className="mt-1.5 block font-mono text-[20px] font-medium text-ink tabular-nums">
                    {debtDisplay}
                  </span>
                </div>
                <div>
                  <span className="block font-mono-label text-muted">Oriel account</span>
                  <div className="mt-1.5 flex items-center gap-2">
                    <a
                      href={contractExplorerUrl(orielAddress)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="font-mono text-[14px] font-medium text-ink underline-offset-4 hover:text-gilt-600 hover:underline tabular-nums"
                    >
                      {shortenAddress(orielAddress, 6, 4)}
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyOriel()}
                      aria-label="Copy Oriel account address"
                      className="inline-flex size-7 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
                    >
                      {copiedAddr ? <CheckIcon size={13} className="text-ok" /> : <CopyIcon size={13} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Compact action row with inline disabled-state explanation */}
            <div className="mt-7 border-t border-hairline pt-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="primary"
                  size="md"
                  disabled={!hasOpenLoan}
                  disabledReason="No active debt to repay."
                  onClick={() => setInlineAction((a) => (a === "repay" ? null : "repay"))}
                >
                  Repay debt
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  disabled={hasOpenLoan}
                  disabledReason="Pledged shares cannot move while Loan #1 is open (LienActive #100)."
                  onClick={() => setInlineAction((a) => (a === "move-out" ? null : "move-out"))}
                >
                  Move out shares
                </Button>
                <Button variant="secondary" size="md" href="/app/borrow">
                  {hasOpenLoan ? "Borrow more" : "Open loan"}
                  <ArrowRightIcon size={13} />
                </Button>
              </div>

              {hasOpenLoan && (
                <p className="font-mono text-[11px] text-muted">
                  Move out is disabled while Loan #1 holds a lien (
                  <button
                    type="button"
                    onClick={() => setTab("refusals")}
                    className="text-ink underline underline-offset-4 hover:text-gilt-600 cursor-pointer"
                  >
                    test LienActive #100
                  </button>
                  ).
                </p>
              )}

              {/* Inline Repay or Move-out panel */}
              {inlineAction === "repay" && hasOpenLoan && (
                <div className="mt-3 border border-hairline bg-paper p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-label text-ink">REPAY LOAN #1 (USDC)</span>
                    <button
                      type="button"
                      onClick={() => setRepayAmount("1002500.00")}
                      className="font-mono text-[11px] uppercase tracking-[0.08em] text-gilt-600 hover:underline cursor-pointer"
                    >
                      Max 1,002,500.00
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={repayAmount}
                      onChange={(e) => setRepayAmount(e.target.value)}
                      aria-label="Repayment amount in USDC"
                      className="flex-1 border border-hairline bg-vellum px-3.5 py-2 font-mono text-[16px] text-ink tabular-nums focus:border-ink focus:outline-none"
                    />
                    <Button variant="primary" size="md" loading={actionBusy} onClick={runSimulatedRepay}>
                      Confirm repay
                    </Button>
                  </div>
                </div>
              )}

              {inlineAction === "move-out" && !hasOpenLoan && (
                <div className="mt-3 border border-hairline bg-paper p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-[14px] text-ink-2">
                    Withdraw <strong>{pledgedDisplay} ORSH</strong> back to your connected wallet.
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setActiveBeat("B10");
                      setInlineAction(null);
                      push({
                        title: "Residual shares returned to wallet",
                        description: "40,177.45 ORSH moved out at ledger 6316902.",
                        serial: "NO. B10 . LEDGER 6316902",
                        href: txExplorerUrl(
                          "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
                        ),
                        tone: "ok",
                      });
                    }}
                  >
                    Simulate Move out
                  </Button>
                </div>
              )}
            </div>
          </div>
        </RegistrationFrame>

        {/* Astrolabe Health Instrument */}
        <RegistrationFrame
          surface="vellum"
          className="lg:col-span-4 flex flex-col justify-between shadow-[var(--shadow-layer)]"
        >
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
            liquidationNavText={hasOpenLoan ? "$0.9282" : "None"}
            className="mt-4"
          />
        </RegistrationFrame>
      </div>

      {/* Engraved Tabs: Ledger, Autopilot, Refusals */}
      <section aria-label="Vault detail tabs" className="space-y-5">
        <div
          role="tablist"
          aria-label="Vault views"
          className="flex items-center gap-6 border-b border-hairline overflow-x-auto oriel-scroll"
        >
          {(
            [
              { id: "ledger", label: "Ledger", meta: "9 events" },
              { id: "refusals", label: "Refusals", meta: "#100 . #300" },
              { id: "autopilot", label: "Autopilot", meta: "Tier 1" },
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
                  "relative inline-flex min-h-11 items-center gap-2 pb-3 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] whitespace-nowrap transition-colors cursor-pointer",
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

        {/* Tab 1: Ledger vertical timeline */}
        {tab === "ledger" && (
          <RegistrationFrame surface="vellum" padded={false} className="overflow-hidden">
            <ol className="divide-y divide-hairline">
              {RECEIPT_TIMELINE.map((evt) => {
                const isCurrent = evt.beatId === effectiveBeat;
                return (
                  <li
                    key={evt.beatId}
                    className={cn(
                      "flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 sm:px-7 py-4 transition-colors",
                      isCurrent && "bg-paper-2/75",
                    )}
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <span
                        className={cn(
                          "mt-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] w-11 shrink-0 tabular-nums",
                          isCurrent ? "text-gilt-600" : "text-muted",
                        )}
                      >
                        {evt.beatId}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-serif text-[20px] leading-snug text-ink">
                            {evt.title}
                          </span>
                          {evt.outcome === "refused" && (
                            <WaxSeal label="Refused" code={evt.code} tone="oxblood" size="sm" />
                          )}
                          {isCurrent && (
                            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-gilt-600">
                              Active beat
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[14px] text-ink-2">{evt.detail}</p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pl-15 sm:pl-0">
                      <SerialStamp
                        serial={evt.ledger ? `LEDGER ${evt.ledger}` : "SIMULATION"}
                        href={evt.txHash ? txExplorerUrl(evt.txHash) : null}
                      />
                      {evt.txHash && (
                        <a
                          href={txExplorerUrl(evt.txHash)}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-ink underline-offset-4 hover:text-gilt-600 hover:underline tabular-nums"
                        >
                          <span>{shortenHash(evt.txHash, 6, 4)}</span>
                          <ArrowUpRightIcon size={12} />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </RegistrationFrame>
        )}

        {/* Tab 2: Refusals cryptographic proof seal cards */}
        {tab === "refusals" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <RegistrationFrame surface="vellum" className="flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <SerialStamp serial="NO. B05" ledger={6316891} />
                  <WaxSeal label="LienActive" code="#100" tone="oxblood" size="sm" />
                </div>
                <h2 className="font-display text-[28px] leading-tight text-ink">
                  Pledged shares cannot move.
                </h2>
                <p className="text-[15px] leading-relaxed text-ink-2">
                  Every authorization request to your Oriel smart account runs through{" "}
                  <code className="font-mono text-[13px] text-ink">__check_auth</code>. Any transfer
                  or allowance call touching a pledged asset is rejected on-chain while a lien exists.
                </p>

                {refusalProven.lien && (
                  <div className="border border-oxblood/35 bg-danger-fill/55 p-4 space-y-2">
                    <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood">
                      REFUSED ON-CHAIN . ERROR #100
                    </p>
                    <p className="text-[13px] text-ink-2">
                      100,000 ORSH transfer rejected. Balance stayed exactly 1,200,000 ORSH.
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

              <div className="pt-2 border-t border-hairline">
                <Button variant="danger" size="md" onClick={triggerLienRefusal}>
                  Try to move pledged shares
                </Button>
              </div>
            </RegistrationFrame>

            <RegistrationFrame surface="vellum" className="flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <SerialStamp serial="NO. B03" ledger="SIMULATION" />
                  <WaxSeal label="UnknownIssuer" code="#300" tone="oxblood" size="sm" />
                </div>
                <h2 className="font-display text-[28px] leading-tight text-ink">
                  Lookalike tokens fail before signing.
                </h2>
                <p className="text-[15px] leading-relaxed text-ink-2">
                  Collateral is pinned to the canonical SAC address and issuer ({fundIssuerShort}). A
                  lookalike ORSH minted by another issuer is refused in simulation before a wallet
                  prompt ever appears.
                </p>

                {refusalProven.issuer && (
                  <div className="border border-oxblood/35 bg-danger-fill/55 p-4 space-y-1.5">
                    <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-oxblood">
                      REFUSED IN SIMULATION . ERROR #300
                    </p>
                    <p className="text-[13px] text-ink-2">
                      Issuer GB6HRE...4EL3 does not match registered collateral. No on-chain hash is
                      claimed by design.
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-hairline">
                <Button variant="secondary" size="md" onClick={triggerIssuerRefusal}>
                  Try a lookalike ORSH token
                </Button>
              </div>
            </RegistrationFrame>
          </div>
        )}

        {/* Tab 3: Autopilot Tier 1 preview frame */}
        {tab === "autopilot" && (
          <RegistrationFrame
            surface="vellum"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
          >
            <div className="lg:col-span-8 space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono-label text-muted">AUTOPILOT PROTECT . TIER 1 FRAME</span>
                <WaxSeal label="Preview" tone="sim" size="sm" />
              </div>
              <h2 className="font-display text-[clamp(30px,3.2vw,46px)] leading-[1.04] text-ink">
                Rescue armed at 87% LTV.
              </h2>
              <p className="max-w-[56ch] text-[15px] leading-[1.58] text-ink-2">
                Before opening a loan, the owner can register a scoped helper key with a dedicated
                USDC rescue buffer inside their Oriel account. The helper may only call{" "}
                <code className="font-mono text-[13px] text-ink">repay</code> or{" "}
                <code className="font-mono text-[13px] text-ink">add_collateral</code> when LTV hits
                87% and NAV is fresh. Any other action fails with{" "}
                <code className="font-mono text-[13px] text-ink">HelperScopeViolation</code>.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-hairline pt-5">
                <div>
                  <span className="block font-mono-label text-muted">Trigger</span>
                  <span className="mt-1 block font-mono text-[18px] font-medium text-ink">
                    87.00% LTV
                  </span>
                </div>
                <div>
                  <span className="block font-mono-label text-muted">Rescue buffer</span>
                  <span className="mt-1 block font-mono text-[18px] font-medium text-ink">
                    20,000 USDC
                  </span>
                </div>
                <div>
                  <span className="block font-mono-label text-muted">Policy lock</span>
                  <span className="mt-1 block font-mono text-[15px] text-ink-2">
                    AccountLocked #101
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 flex justify-center">
              <div className="w-full max-w-[220px]">
                <Art id="A18" manifest={manifest} sizes="220px" />
              </div>
            </div>
          </RegistrationFrame>
        )}
      </section>
    </div>
  );
}
