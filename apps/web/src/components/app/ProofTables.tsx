"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { useOrielManifest, useOrielScenario } from "../../lib/data/hooks";
import {
  V03_FOUNDER,
  V03_LATEST_LEDGER,
  V03_LIEN_CAPTURE,
  V03_MANIFEST,
  V03_OPEN_LOANS,
  V03_RECEIPTS,
} from "../../lib/data/v03-proofs";
import { contractExplorerUrl, ledgerExplorerUrl, txExplorerUrl } from "../../lib/explorer";
import { shortenAddress } from "../../lib/format";
import { RegistrationFrame } from "../engraving";
import { BankDraftSlip, type BankDraftSlipData } from "../shared/BankDraftSlip";
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";
import { LifecycleRibbon } from "./LifecycleRibbon";

type ProofSection = "story" | "contracts" | "honesty";
type ProofDataset = "v03" | "g2";

const V03_BEAT_COPY: Record<
  FixtureBeatId,
  { title: string; explanation: string; highlight: string }
> = {
  B01: {
    title: "Pool funded",
    explanation: "LP supplied 2,000,000 simulated USDC to v0.3 market.",
    highlight: "2,000,000 USDC",
  },
  B02a: {
    title: "Account pre-authorized",
    explanation: "Issuer authorized predicted v0.3 Oriel address before deploy.",
    highlight: shortenAddress(V03_RECEIPTS.aliceOrielAccount, 6, 4),
  },
  B02b: {
    title: "Oriel account deployed",
    explanation: "v0.3 factory deployed matching address byte for byte.",
    highlight: "Exact match",
  },
  B02c: {
    title: "Shares deposited",
    explanation: "1,200,000 ORSH moved into Alice's v0.3 Oriel account.",
    highlight: "1,200,000 ORSH",
  },
  B03: {
    title: "Lookalike refused",
    explanation: "Unregistered ORSH issuer rejected before signing.",
    highlight: "UnknownIssuer #300",
  },
  B04: {
    title: "Loan #1 opened (owner_call)",
    explanation: "1,200,000 ORSH pledged in place; 1,000,000 USDC drawn via signTransaction.",
    highlight: "Debt 1,002,500 · 83.54%",
  },
  B05: {
    title: "Pledged move refused",
    explanation: `Read-only simulation at ledger ${V03_LIEN_CAPTURE.latestLedger}: owner_call TransferAsset blocked by active lien.`,
    highlight: "1,200,000 ORSH intact",
  },
  B06: {
    title: "NAV marked to $0.9550",
    explanation: "4.50% drop within step guard; loan entered warning zone.",
    highlight: "87.47% LTV",
  },
  B07: {
    title: "NAV jump refused",
    explanation: "5.76% mark without override blocked by 5% guard.",
    highlight: "StepTooLarge #401",
  },
  B08: {
    title: "Override NAV $0.9000",
    explanation: "Explicit override crossed 90% liquidation threshold.",
    highlight: "92.82% LTV",
  },
  B09: {
    title: "Atomic foreclosure",
    explanation: "Debt settled in one transaction with zero bad debt.",
    highlight: "40,177.48 ORSH kept · $0 bad debt",
  },
  B10: {
    title: "Residual withdrawn",
    explanation: "Lien cleared; Alice withdrew remaining 40,177.48 ORSH via owner_call.",
    highlight: "40,177.48 ORSH",
  },
};

const V03_RECEIPT_SLIPS: ReadonlyArray<BankDraftSlipData> = V03_RECEIPTS.beats.map((b) => {
  const id = b.beatId as FixtureBeatId;
  const copy = V03_BEAT_COPY[id];
  const isRefused = b.outcome === "REFUSED";
  const refusalCode =
    isRefused && b.refusalName
      ? `${b.refusalName} #${"refusalCode" in b.values ? b.values.refusalCode : ""}`
      : undefined;
  return {
    beatId: b.beatId,
    title: copy.title,
    explanation: copy.explanation,
    outcome: isRefused ? "refused" : "success",
    refusalCode,
    ledger: b.ledger,
    txHash: b.txHash,
    highlight: copy.highlight,
    simulated: b.simulatedInputs.length > 0,
  };
});

const HISTORICAL_G2_SLIPS: ReadonlyArray<BankDraftSlipData> = [
  {
    beatId: "B01",
    title: "Pool funded (G2)",
    explanation: "Historical G2 LP deposit of 2,000,000 simulated USDC.",
    outcome: "success",
    ledger: 6316881,
    txHash: "4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db",
    highlight: "2,000,000 USDC",
    simulated: true,
  },
  {
    beatId: "B02a",
    title: "Account pre-authorized (G2)",
    explanation: "Issuer authorized predicted G2 Oriel address before deploy.",
    outcome: "success",
    ledger: 6316883,
    txHash: "246b2056aef92cf3016dd8397a2a0d5b014e0d3438db4a795156694e0b50a982",
    highlight: "CDJBU...Z7REN",
    simulated: true,
  },
  {
    beatId: "B02b",
    title: "Oriel account deployed (G2)",
    explanation: "Historical G2 factory deployed matching address.",
    outcome: "success",
    ledger: 6316885,
    txHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    highlight: "Exact match",
  },
  {
    beatId: "B02c",
    title: "Shares deposited (G2)",
    explanation: "1,200,000 ORSH moved into Alice's G2 account.",
    outcome: "success",
    ledger: 6316887,
    txHash: "2a4d590051ec193e2d754a65c7cfa6f5d93199088001296badcdc9c273ce026a",
    highlight: "1,200,000 ORSH",
    simulated: true,
  },
  {
    beatId: "B03",
    title: "Lookalike refused (G2)",
    explanation: "Unregistered ORSH issuer rejected before signing.",
    outcome: "refused",
    refusalCode: "UnknownIssuer #300",
    ledger: null,
    txHash: "",
    highlight: "GB6HRE...4EL3 blocked",
    simulated: true,
  },
  {
    beatId: "B04",
    title: "Loan #1 opened (G2)",
    explanation: "Historical G2 borrow: 1,200,000 ORSH pledged, 1,000,000 USDC drawn.",
    outcome: "success",
    ledger: 6316889,
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    highlight: "Debt 1,002,500 · 83.54%",
    simulated: true,
  },
  {
    beatId: "B05",
    title: "Pledged move refused (G2)",
    explanation: "100,000 ORSH outbound transfer blocked by active lien.",
    outcome: "refused",
    refusalCode: "LienActive #100",
    ledger: 6316891,
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    highlight: "1,200,000 ORSH intact",
    simulated: true,
  },
  {
    beatId: "B06",
    title: "NAV marked to $0.9550 (G2)",
    explanation: "4.50% drop within step guard; loan entered warning zone.",
    outcome: "success",
    ledger: 6316893,
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    highlight: "87.47% LTV",
    simulated: true,
  },
  {
    beatId: "B07",
    title: "NAV jump refused (G2)",
    explanation: "5.76% mark without override blocked by 5% guard.",
    outcome: "refused",
    refusalCode: "StepTooLarge #401",
    ledger: null,
    txHash: "",
    highlight: "5.00% step cap",
    simulated: true,
  },
  {
    beatId: "B08",
    title: "Override NAV $0.9000 (G2)",
    explanation: "Explicit override crossed 90% liquidation threshold.",
    outcome: "success",
    ledger: 6316895,
    txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
    highlight: "92.82% LTV",
    simulated: true,
  },
  {
    beatId: "B09",
    title: "Atomic foreclosure (G2)",
    explanation: "Historical G2 debt settled in one transaction with zero bad debt.",
    outcome: "success",
    ledger: 6316900,
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    highlight: "40,177.45 ORSH kept · $0 bad debt",
    simulated: true,
  },
  {
    beatId: "B10",
    title: "Residual withdrawn (G2)",
    explanation: "Lien cleared; Alice withdrew remaining 40,177.45 ORSH.",
    outcome: "success",
    ledger: 6316902,
    txHash: "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
    highlight: "40,177.45 ORSH",
    simulated: true,
  },
];

const REAL_VS_SIMULATED = [
  {
    item: "Oriel account owner_call & lien refusals (#100, #101, #102)",
    status: "Real contract",
    real: true,
    note: "Enforced on-chain in v0.3 deployment on Stellar protocol 30.",
  },
  {
    item: "Factory, issuer pinning, 5% NAV step guard",
    status: "Real contract",
    real: true,
    note: "Deterministic address, #401 step cap, 72h freshness.",
  },
  {
    item: "Lending pool, kink rate & atomic foreclosure",
    status: "Real contract",
    real: true,
    note: "$0.00 bad debt verified on testnet (B09).",
  },
  {
    item: "Browser wallet signing (standard signTransaction)",
    status: "Real wallet",
    real: true,
    note: "Every Stellar wallet signs ordinary owner_call transactions.",
  },
  {
    item: "Fund share (ORSH) & lookalike token",
    status: "Simulated asset",
    real: false,
    note: "Regulated-flag classic asset wrapped as SAC.",
  },
  {
    item: "Issuer NAV publisher & liquidator",
    status: "Simulated actor",
    real: false,
    note: "Server-operated demo roles on testnet.",
  },
  {
    item: "Pool USDC liquidity",
    status: "Simulated asset",
    real: false,
    note: "Custom testnet SAC for institutional sizes.",
  },
  {
    item: "Security audit & mainnet",
    status: "Not audited",
    real: false,
    note: "Testnet prototype only; not an offer of credit.",
  },
];

export interface ProofTablesProps {
  manifest: ArtManifest;
}

/**
 * Engraved Proof & Receipts Screen (/app/proof):
 * Defaults to live v0.3 owner_call deployment & receipts; retains G2 receipts strictly as a
 * labelled historical replay.
 */
export function ProofTables({ manifest }: ProofTablesProps) {
  const historicalManifest = useOrielManifest();
  const historicalScenario = useOrielScenario();
  const { activeBeat } = useAppSession();
  const { push } = useToast();

  const [dataset, setDataset] = useState<ProofDataset>("v03");
  const [section, setSection] = useState<ProofSection>("story");
  const [selectedBeat, setSelectedBeat] = useState<FixtureBeatId>(activeBeat);
  const [filter, setFilter] = useState<"all" | "success" | "refused">("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncHash = () => {
      const h = window.location.hash;
      if (h === "#contracts") setSection("contracts");
      else if (h === "#honesty") setSection("honesty");
      else if (h === "#receipts") setSection("story");
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  const isHistorical = dataset === "g2";
  const activeSlips = isHistorical ? HISTORICAL_G2_SLIPS : V03_RECEIPT_SLIPS;

  const contracts = isHistorical
    ? [
        {
          name: "Oriel Market (G2 historical)",
          id: historicalManifest.contracts["oriel-market"].contractId,
          kind: "Historical",
        },
        {
          name: "Oriel Factory (G2 historical)",
          id: historicalManifest.contracts["oriel-factory"].contractId,
          kind: "Historical",
        },
        {
          name: "NAV Feed (G2 historical)",
          id: historicalManifest.contracts["nav-feed"].contractId,
          kind: "Historical",
        },
        {
          name: "Alice Account (G2 historical)",
          id: historicalScenario.account,
          kind: "Historical",
        },
      ]
    : [
        {
          name: "Oriel Market (v0.3)",
          id: V03_MANIFEST.contracts["oriel-market"].contractId,
          kind: "Real",
        },
        {
          name: "Oriel Factory (v0.3)",
          id: V03_MANIFEST.contracts["oriel-factory"].contractId,
          kind: "Real",
        },
        {
          name: "NAV Feed (v0.3)",
          id: V03_MANIFEST.contracts["nav-feed"].contractId,
          kind: "Real",
        },
        {
          name: "Safe Strategy (v0.3)",
          id: V03_MANIFEST.contracts["safe-strategy"].contractId,
          kind: "Real",
        },
        {
          name: "Founder Oriel Account (1.5M ORSH)",
          id: V03_FOUNDER.account,
          kind: "Real",
        },
        {
          name: "Alice Account (Loan #2 · 1.2M / 1.0M)",
          id: V03_OPEN_LOANS.alice.account,
          kind: "Real",
        },
        {
          name: "Bob Account (Loan #3 · 600k / 450k)",
          id: V03_OPEN_LOANS.bob.account,
          kind: "Real",
        },
        {
          name: `Fund Share (${V03_MANIFEST.assets.fundShare.code})`,
          id: V03_MANIFEST.assets.fundShare.contractId,
          kind: "Simulated",
        },
        {
          name: `Pool Stablecoin (${V03_MANIFEST.assets.usdc.code})`,
          id: V03_MANIFEST.assets.usdc.contractId,
          kind: "Simulated",
        },
        {
          name: `Lookalike (${V03_MANIFEST.assets.lookalike.code})`,
          id: V03_MANIFEST.assets.lookalike.contractId,
          kind: "Simulated",
        },
      ];

  const filteredSlips = activeSlips.filter((s) =>
    filter === "all" ? true : s.outcome === filter,
  );

  const copyContract = async (id: string, name: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      push({ title: `${name} copied`, description: shortenAddress(id, 8, 6), tone: "info" });
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-5">
      {/* Basalt Audit Summary Plate */}
      <RegistrationFrame
        surface="basalt"
        tickTone="gilt"
        data-surface="basalt"
        className="bg-basalt"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5">
            <a
              href={ledgerExplorerUrl(isHistorical ? 6316902 : V03_LATEST_LEDGER)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 font-mono-label text-gilt-200 hover:underline underline-offset-4"
            >
              <span>
                {isHistorical
                  ? "HISTORICAL G2 REPLAY · LEDGER 6316902"
                  : `V0.3 OWNER CALL · LEDGER ${V03_LATEST_LEDGER}`}
              </span>
              <ArrowUpRightIcon size={12} />
            </a>
            <h1 className="font-display text-[clamp(30px,3.2vw,44px)] leading-tight text-bone">
              Every claim, with its receipt.
            </h1>
            <p className="text-[13.5px] text-bone-muted">
              On-chain transactions, refusals, and deployed contract boundaries.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 border-t lg:border-t-0 lg:border-l border-bone/12 pt-4 lg:pt-0 lg:pl-7 shrink-0">
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Steps
              </span>
              <span className="mt-1 block font-mono text-[20px] font-medium text-bone tabular-nums">
                12
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Settled
              </span>
              <span className="mt-1 block font-mono text-[20px] font-medium text-bone tabular-nums">
                9
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Refusals
              </span>
              <span className="mt-1 block font-mono text-[20px] font-medium text-danger-dark tabular-nums">
                3
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Bad debt
              </span>
              <span className="mt-1 block font-mono text-[20px] font-medium text-ok-dark tabular-nums">
                $0.00
              </span>
            </div>
          </div>
        </div>
      </RegistrationFrame>

      {/* Section Tabs + Dataset Switcher (v0.3 Live vs Historical G2 Replay) */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline">
        <div role="tablist" aria-label="Proof sections" className="flex items-center gap-6">
          {(
            [
              { id: "story", label: "Receipts (12)" },
              { id: "contracts", label: `Contracts (${contracts.length})` },
              { id: "honesty", label: "Boundaries" },
            ] as const
          ).map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(tab.id)}
                className={cn(
                  "pb-3 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors duration-[var(--d-press)] whitespace-nowrap cursor-pointer",
                  active
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex border border-b-0 border-hairline bg-vellum divide-x divide-hairline">
          <button
            type="button"
            onClick={() => setDataset("v03")}
            className={cn(
              "px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.07em] transition-colors cursor-pointer",
              dataset === "v03" ? "bg-ink text-bone" : "text-muted hover:text-ink",
            )}
          >
            v0.3 Live
          </button>
          <button
            type="button"
            onClick={() => setDataset("g2")}
            className={cn(
              "px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.07em] transition-colors cursor-pointer",
              dataset === "g2" ? "bg-ink text-bone" : "text-muted hover:text-ink",
            )}
          >
            G2 Historical
          </button>
        </div>
      </div>

      {/* TAB 1: RECEIPTS */}
      {section === "story" && (
        <section id="receipts" aria-label="Demo receipts" className="space-y-5">
          {/* Open v0.3 live loans & founder account strip */}
          {!isHistorical && (
            <RegistrationFrame
              surface="vellum"
              padded={false}
              className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-hairline"
            >
              <div className="p-4 space-y-1 font-mono text-[11.5px] tabular-nums">
                <span className="text-[10px] uppercase tracking-[0.08em] text-muted">
                  Loan #3 · Bob (Foreclosure target)
                </span>
                <p className="font-medium text-ink">600,000 ORSH / 450,000 USDC</p>
                <a
                  href={txExplorerUrl(V03_OPEN_LOANS.bob.txHash)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 text-[10.5px] text-muted hover:text-ink"
                >
                  <span>Ledger {V03_OPEN_LOANS.bob.ledger}</span>
                  <ArrowUpRightIcon size={11} />
                </a>
              </div>

              <div className="p-4 space-y-1 font-mono text-[11.5px] tabular-nums">
                <span className="text-[10px] uppercase tracking-[0.08em] text-muted">
                  Loan #2 · Alice (LienActive proof)
                </span>
                <p className="font-medium text-ink">1,200,000 ORSH / 1,000,000 USDC</p>
                <a
                  href={txExplorerUrl(V03_OPEN_LOANS.alice.txHash)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 text-[10.5px] text-muted hover:text-ink"
                >
                  <span>Ledger {V03_OPEN_LOANS.alice.ledger}</span>
                  <ArrowUpRightIcon size={11} />
                </a>
              </div>

              <div className="p-4 space-y-1 font-mono text-[11.5px] tabular-nums">
                <span className="text-[10px] uppercase tracking-[0.08em] text-muted">
                  Founder account · Ready
                </span>
                <p className="font-medium text-ink">1,500,000 ORSH · No open loan</p>
                <a
                  href={contractExplorerUrl(V03_FOUNDER.account)}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 text-[10.5px] text-muted hover:text-ink"
                >
                  <span>{shortenAddress(V03_FOUNDER.account, 6, 4)}</span>
                  <ArrowUpRightIcon size={11} />
                </a>
              </div>
            </RegistrationFrame>
          )}

          <LifecycleRibbon
            manifest={manifest}
            slips={activeSlips}
            selectedBeat={selectedBeat}
            onSelectBeat={setSelectedBeat}
            historical={isHistorical}
          />

          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-[22px] text-ink">
                {isHistorical ? "Historical G2 archive" : "v0.3 receipt archive"}
              </h2>
              <div className="inline-flex border border-hairline bg-vellum divide-x divide-hairline" role="tablist">
                {(
                  [
                    { id: "all", label: "All 12" },
                    { id: "success", label: "Settled 9" },
                    { id: "refused", label: "Refused 3" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === opt.id}
                    onClick={() => setFilter(opt.id)}
                    className={cn(
                      "px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors cursor-pointer",
                      filter === opt.id ? "bg-ink text-bone" : "text-ink-2 hover:bg-paper",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredSlips.map((slip) => {
                const isSelected = slip.beatId === selectedBeat;
                return (
                  <div
                    key={slip.beatId}
                    className={cn(
                      "flex flex-col transition-colors duration-[var(--d-fast)]",
                      isSelected && "ring-1 ring-gilt-600 ring-offset-2 ring-offset-paper",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBeat(slip.beatId as FixtureBeatId)}
                      className={cn(
                        "flex w-full items-center justify-between border border-b-0 border-hairline px-4 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.07em] transition-colors cursor-pointer",
                        isSelected
                          ? "bg-ink text-bone border-ink"
                          : "bg-paper-2 text-muted hover:text-ink",
                      )}
                    >
                      <span>{isSelected ? `Selected ${slip.beatId}` : `Inspect ${slip.beatId}`}</span>
                      <span aria-hidden="true">↑</span>
                    </button>
                    <BankDraftSlip slip={slip} className="h-full" />
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: SMART CONTRACTS */}
      {section === "contracts" && (
        <RegistrationFrame
          id="contracts"
          aria-label="Deployed contracts"
          surface="vellum"
          padded={false}
          className="overflow-hidden"
        >
          <div className="overflow-x-auto oriel-scroll">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline bg-paper font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  <th className="px-5 py-3.5">Contract</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Address</th>
                  <th className="px-5 py-3.5 text-right">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13.5px]">
                {contracts.map((c) => (
                  <tr key={`${c.name}-${c.id}`} className="hover:bg-paper/60 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-ink">{c.name}</td>
                    <td className="px-4 py-3.5 font-mono text-[11px] uppercase tracking-[0.06em]">
                      <span className={c.kind === "Real" ? "text-ok" : "text-sim"}>
                        {c.kind}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="inline-flex items-center gap-2 font-mono text-[12px] text-ink-2 tabular-nums">
                        <span>{shortenAddress(c.id, 10, 8)}</span>
                        <button
                          type="button"
                          onClick={() => void copyContract(c.id, c.name)}
                          aria-label={`Copy ${c.name} ID`}
                          className="inline-flex size-6 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper hover:text-ink cursor-pointer"
                        >
                          {copiedId === c.id ? (
                            <CheckIcon size={12} className="text-ok" />
                          ) : (
                            <CopyIcon size={12} />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <a
                        href={contractExplorerUrl(c.id)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.07em] text-ink hover:text-gilt-600"
                      >
                        <span>Verify</span>
                        <ArrowUpRightIcon size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </RegistrationFrame>
      )}

      {/* TAB 3: BOUNDARIES */}
      {section === "honesty" && (
        <RegistrationFrame
          id="honesty"
          aria-label="Real versus simulated boundaries"
          surface="vellum"
          padded={false}
          className="overflow-hidden"
        >
          <div className="overflow-x-auto oriel-scroll">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline bg-paper font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  <th className="px-5 py-3.5">Component</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Boundary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[13.5px]">
                {REAL_VS_SIMULATED.map((row) => (
                  <tr key={row.item} className="hover:bg-paper/50">
                    <td className="px-5 py-3.5 font-medium text-ink">{row.item}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.06em]">
                      <span className={row.real ? "text-ok" : "text-sim"}>
                        {row.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-ink-2">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </RegistrationFrame>
      )}
    </div>
  );
}
