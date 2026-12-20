"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { useOrielManifest, useOrielScenario } from "../../lib/data/hooks";
import { contractExplorerUrl, ledgerExplorerUrl } from "../../lib/explorer";
import { shortenAddress } from "../../lib/format";
import { BankDraftSlip, type BankDraftSlipData } from "../shared/BankDraftSlip";
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";
import { LifecycleRibbon } from "./LifecycleRibbon";

type ProofSection = "story" | "contracts" | "honesty";

const ALL_RECEIPT_SLIPS: ReadonlyArray<BankDraftSlipData> = [
  {
    beatId: "B01",
    title: "Pool funded with $2,000,000 USDC",
    explanation: "Liquidity provider deposited 2,000,000 simulated USDC into the lending pool.",
    outcome: "success",
    ledger: 6316881,
    txHash: "4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db",
    highlight: "$2,000,000 USDC supplied",
    simulated: true,
  },
  {
    beatId: "B02a",
    title: "Vault address approved before launch",
    explanation: "Issuer authorized Alice's deterministic Oriel vault address before the contract even deployed.",
    outcome: "success",
    ledger: 6316883,
    txHash: "246b2056aef92cf3016dd8397a2a0d5b014e0d3438db4a795156694e0b50a982",
    highlight: "Pre-approved vault CDJBU...Z7REN",
    simulated: true,
  },
  {
    beatId: "B02b",
    title: "Personal smart vault created",
    explanation: "Factory deployed Alice's smart vault matching the pre-approved address byte for byte.",
    outcome: "success",
    ledger: 6316885,
    txHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    highlight: "Address verified exact match",
  },
  {
    beatId: "B02c",
    title: "1,200,000 fund shares moved into vault",
    explanation: "Alice moved 1,200,000 ORSH from her regular wallet into her own smart vault.",
    outcome: "success",
    ledger: 6316887,
    txHash: "2a4d590051ec193e2d754a65c7cfa6f5d93199088001296badcdc9c273ce026a",
    highlight: "Vault holds 1,200,000 ORSH",
    simulated: true,
  },
  {
    beatId: "B03",
    title: "Fake lookalike fund token blocked",
    explanation: "Trying to borrow with a fake ORSH token from another issuer was blocked before signing.",
    outcome: "refused",
    refusalCode: "UnknownIssuer #300",
    ledger: null,
    txHash: "",
    highlight: "Fake issuer GB6HRE...4EL3 rejected",
    simulated: true,
  },
  {
    beatId: "B04",
    title: "Borrowed $1,000,000 USDC in 1 signature",
    explanation: "One wallet signature locked 1,200,000 ORSH in place and sent $1,000,000 USDC to Alice.",
    outcome: "success",
    ledger: 6316889,
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    highlight: "Owed $1,002,500 . 83.5% used",
    simulated: true,
  },
  {
    beatId: "B05",
    title: "Moving locked shares out blocked",
    explanation: "Alice tried moving 100,000 locked ORSH out while the loan was open. Smart lock #100 stopped it on-chain.",
    outcome: "refused",
    refusalCode: "LienActive #100",
    ledger: 6316891,
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    highlight: "All 1,200,000 ORSH stayed locked",
    simulated: true,
  },
  {
    beatId: "B06",
    title: "Share price dipped to $0.9550",
    explanation: "A 4.5% price drop passed the 5% guard safely, moving the loan into the 87.5% warning zone.",
    outcome: "success",
    ledger: 6316893,
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    highlight: "Price $0.9550 . 87.5% warning",
    simulated: true,
  },
  {
    beatId: "B07",
    title: "Sudden 5.76% price jump blocked",
    explanation: "Dropping price from $0.9550 to $0.9000 without explicit approval was blocked by the 5% step limit.",
    outcome: "refused",
    refusalCode: "StepTooLarge #401",
    ledger: null,
    txHash: "",
    highlight: "5.76% jump rejected by guard",
    simulated: true,
  },
  {
    beatId: "B08",
    title: "Approved price drop to $0.9000",
    explanation: "Issuer confirmed the emergency price update. Loan usage reached 92.8%, unlocking automatic payoff.",
    outcome: "success",
    ledger: 6316895,
    txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
    highlight: "Price $0.9000 . Ready for payoff",
    simulated: true,
  },
  {
    beatId: "B09",
    title: "Automatic payoff settled with $0 bad debt",
    explanation: "Approved liquidator repaid the entire pool debt in one transaction, selling only the shares needed.",
    outcome: "success",
    ledger: 6316900,
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    highlight: "40,177.45 ORSH kept . $0 bad debt",
    simulated: true,
  },
  {
    beatId: "B10",
    title: "Leftover shares returned to wallet",
    explanation: "With the lock removed, Alice withdrew all 40,177.45 remaining ORSH back to her wallet.",
    outcome: "success",
    ledger: 6316902,
    txHash: "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
    highlight: "40,177.45 ORSH withdrawn cleanly",
    simulated: true,
  },
];

const REAL_VS_SIMULATED = [
  {
    item: "Personal smart vault, lock rules & blocks (#100, #101, #102)",
    status: "Real smart contract",
    real: true,
    note: "Enforced on-chain inside __check_auth on Stellar protocol 30.",
  },
  {
    item: "Vault factory, official issuer pinning, 5% price guard",
    status: "Real smart contract",
    real: true,
    note: "Deterministic vault address, 5% step cap (#401), 72h freshness check.",
  },
  {
    item: "Lending pool, variable interest rates & 1-tx payoff",
    status: "Real smart contract",
    real: true,
    note: "Verified $0.00 bad debt on testnet during automatic settlement (B09).",
  },
  {
    item: "Browser wallet signing (Freighter)",
    status: "Real wallet flow",
    real: true,
    note: "You always sign in your browser; keys never touch any server.",
  },
  {
    item: "Fund share token (ORSH) & fake lookalike token",
    status: "Simulated asset",
    real: false,
    note: "Classic Stellar test asset with real regulated flags wrapped for Soroban.",
  },
  {
    item: "Issuer price updates & liquidator bot",
    status: "Simulated actors",
    real: false,
    note: "Run via demo server endpoints on testnet; real issuers onboard in pilot phase.",
  },
  {
    item: "Testnet USDC pool liquidity",
    status: "Simulated asset",
    real: false,
    note: "Custom testnet USDC token because Circle's faucet limits drops to 20 USDC.",
  },
  {
    item: "External audit & mainnet launch",
    status: "Testnet build only",
    real: false,
    note: "Hackathon prototype on Stellar Testnet. Not an offer of credit.",
  },
];

export interface ProofTablesProps {
  manifest: ArtManifest;
}

/**
 * High-Clarity Proof & Receipts Screen (/app/proof):
 * - Top Dark Basalt Audit Summary Banner with 4 clear trust numbers.
 * - Clean rounded tabs switching between Story Timeline, Deployed Contracts, and Real vs. Simulated.
 */
export function ProofTables({ manifest }: ProofTablesProps) {
  const protocolManifest = useOrielManifest();
  const scenario = useOrielScenario();
  const { activeBeat } = useAppSession();
  const { push } = useToast();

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

  const contracts = [
    {
      name: "Oriel Market (Pool & Loans)",
      id: protocolManifest.contracts["oriel-market"].contractId,
      kind: "Real",
    },
    {
      name: "Oriel Vault Factory",
      id: protocolManifest.contracts["oriel-factory"].contractId,
      kind: "Real",
    },
    {
      name: "NAV Price Oracle",
      id: protocolManifest.contracts["nav-feed"].contractId,
      kind: "Real",
    },
    {
      name: "Alice's Smart Vault",
      id: scenario.account,
      kind: "Real",
    },
    {
      name: `Simulated Fund Share (${protocolManifest.assets.fundShare.code})`,
      id: protocolManifest.assets.fundShare.contractId,
      kind: "Simulated",
    },
    {
      name: `Simulated USDC (${protocolManifest.assets.usdc.code})`,
      id: protocolManifest.assets.usdc.contractId,
      kind: "Simulated",
    },
    {
      name: `Fake Lookalike Test Token (${protocolManifest.assets.lookalike.code})`,
      id: protocolManifest.assets.lookalike.contractId,
      kind: "Simulated",
    },
  ];

  const filteredSlips = ALL_RECEIPT_SLIPS.filter((s) =>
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
    <div className="space-y-6">
      {/* DARK BASALT AUDIT HERO BANNER */}
      <section
        data-surface="basalt"
        className="rounded-[20px] bg-basalt text-bone p-6 sm:p-8 shadow-[var(--shadow-basalt)]"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2">
            <a
              href={ledgerExplorerUrl(6316902)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 rounded-full bg-bone/10 px-3 py-1 text-[12px] font-medium text-gilt-200 hover:bg-bone/18 transition-colors"
            >
              <span>Stellar Explorer . Ledger 6316902</span>
              <ArrowUpRightIcon size={12} />
            </a>
            <h1 className="font-display text-[clamp(32px,3.6vw,48px)] leading-tight text-bone">
              Every claim, with its receipt.
            </h1>
            <p className="text-[14.5px] text-bone/70 max-w-[58ch]">
              Verify every loan, blocked transfer, and automatic settlement directly on Stellar
              Expert. Nothing is hidden or faked.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 border-t lg:border-t-0 lg:border-l border-bone/12 pt-4 lg:pt-0 lg:pl-7 shrink-0">
            <div>
              <span className="block text-[12px] text-bone/65">Verified steps</span>
              <span className="mt-1 block text-[22px] font-semibold text-bone tabular-nums">12</span>
            </div>
            <div>
              <span className="block text-[12px] text-bone/65">On-chain txs</span>
              <span className="mt-1 block text-[22px] font-semibold text-bone tabular-nums">9</span>
            </div>
            <div>
              <span className="block text-[12px] text-bone/65">Blocked attacks</span>
              <span className="mt-1 block text-[22px] font-semibold text-[#fca5a5] tabular-nums">3</span>
            </div>
            <div>
              <span className="block text-[12px] text-bone/65">Bad debt</span>
              <span className="mt-1 block text-[22px] font-semibold text-[#86efac] tabular-nums">$0.00</span>
            </div>
          </div>
        </div>
      </section>

      {/* CLEAN ROUNDED SECTION SWITCHER */}
      <div className="flex items-center overflow-x-auto oriel-scroll pb-1">
        <div
          role="tablist"
          aria-label="Proof sections"
          className="inline-flex flex-nowrap rounded-full border border-hairline bg-vellum p-1 gap-1 shrink-0"
        >
          {(
            [
              { id: "story", label: "Story & Receipts (12)" },
              { id: "contracts", label: "Smart Contracts (7)" },
              { id: "honesty", label: "Real vs. Simulated" },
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
                  "rounded-full px-4 py-2 text-[13px] sm:text-[13.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer",
                  active ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: STORY TIMELINE + ARCHIVE SLIPS */}
      {section === "story" && (
        <section id="receipts" aria-label="Demo receipts" className="space-y-6">
          <LifecycleRibbon
            manifest={manifest}
            slips={ALL_RECEIPT_SLIPS}
            selectedBeat={selectedBeat}
            onSelectBeat={setSelectedBeat}
          />

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-[24px] text-ink">All receipt slips</h2>
              <div className="inline-flex rounded-full border border-hairline bg-vellum p-1" role="tablist">
                {(
                  [
                    { id: "all", label: "All 12" },
                    { id: "success", label: "Confirmed (9)" },
                    { id: "refused", label: "Blocked (3)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === opt.id}
                    onClick={() => setFilter(opt.id)}
                    className={cn(
                      "rounded-full px-3.5 py-1 text-[12.5px] font-semibold transition-colors cursor-pointer",
                      filter === opt.id ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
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
                      "flex flex-col rounded-[14px] overflow-hidden transition-shadow duration-150",
                      isSelected && "ring-2 ring-gilt-600 ring-offset-2 ring-offset-paper",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBeat(slip.beatId as FixtureBeatId)}
                      className={cn(
                        "flex w-full items-center justify-between px-4 py-2 text-[12px] font-semibold transition-colors cursor-pointer",
                        isSelected
                          ? "bg-ink text-bone"
                          : "bg-paper-2 text-ink-2 hover:bg-hairline/70 hover:text-ink",
                      )}
                    >
                      <span>{isSelected ? `Viewing ${slip.beatId} above` : `Inspect ${slip.beatId} above`}</span>
                      <span aria-hidden="true">^</span>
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
        <section
          id="contracts"
          aria-label="Deployed contracts"
          className="rounded-[18px] border border-hairline bg-vellum overflow-hidden"
        >
          <div className="overflow-x-auto oriel-scroll">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline bg-paper text-[13px] font-semibold text-ink-2">
                  <th className="px-6 py-4">Contract name</th>
                  <th className="px-5 py-4">Type</th>
                  <th className="px-5 py-4">Contract ID</th>
                  <th className="px-6 py-4 text-right">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[14.5px]">
                {contracts.map((c) => (
                  <tr key={c.id} className="hover:bg-paper/55 transition-colors">
                    <td className="px-6 py-4 font-semibold text-ink">{c.name}</td>
                    <td className="px-5 py-4">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-3 py-0.5 text-[12px] font-semibold",
                          c.kind === "Real" ? "bg-ok-fill text-ok" : "bg-sim-fill text-sim",
                        )}
                      >
                        {c.kind}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="inline-flex items-center gap-2 font-mono text-[13px] text-ink-2 tabular-nums">
                        <span>{shortenAddress(c.id, 10, 8)}</span>
                        <button
                          type="button"
                          onClick={() => void copyContract(c.id, c.name)}
                          aria-label={`Copy ${c.name} ID`}
                          className="inline-flex size-7 items-center justify-center rounded-full text-muted hover:bg-paper hover:text-ink cursor-pointer"
                        >
                          {copiedId === c.id ? (
                            <CheckIcon size={13} className="text-ok" />
                          ) : (
                            <CopyIcon size={13} />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <a
                        href={contractExplorerUrl(c.id)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-[13.5px] font-semibold text-ink hover:text-gilt-600"
                      >
                        <span>Stellar Expert</span>
                        <ArrowUpRightIcon size={13} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: REAL VS SIMULATED HONESTY MATRIX */}
      {section === "honesty" && (
        <section
          id="honesty"
          aria-label="Real versus simulated boundaries"
          className="rounded-[18px] border border-hairline bg-vellum overflow-hidden"
        >
          <div className="overflow-x-auto oriel-scroll">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-hairline bg-paper text-[13px] font-semibold text-ink-2">
                  <th className="px-6 py-4">Feature</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-6 py-4">What it means</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[14.5px]">
                {REAL_VS_SIMULATED.map((row) => (
                  <tr key={row.item} className="hover:bg-paper/45">
                    <td className="px-6 py-4 font-semibold text-ink">{row.item}</td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-3 py-0.5 text-[12px] font-semibold",
                          row.real ? "bg-ok-fill text-ok" : "bg-sim-fill text-sim",
                        )}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-ink-2">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
