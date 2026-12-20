"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { useOrielManifest, useOrielScenario } from "../../lib/data/hooks";
import { contractExplorerUrl, ledgerExplorerUrl } from "../../lib/explorer";
import { shortenAddress } from "../../lib/format";
import { RegistrationFrame, SerialStamp, WaxSeal } from "../engraving";
import { BankDraftSlip, type BankDraftSlipData } from "../shared/BankDraftSlip";
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";
import { LifecycleRibbon } from "./LifecycleRibbon";

type ProofSection = "story" | "contracts" | "honesty";

const ALL_RECEIPT_SLIPS: ReadonlyArray<BankDraftSlipData> = [
  {
    beatId: "B01",
    title: "LP seeds lending pool",
    explanation: "Liquidity provider deposited 2,000,000 simulated USDC into the variable-rate pool.",
    outcome: "success",
    ledger: 6316881,
    txHash: "4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db",
    highlight: "2,000,000 USDC . 2,000,000 LP SHARES",
    simulated: true,
  },
  {
    beatId: "B02a",
    title: "Pre-deploy issuer authorization",
    explanation: "Simulated issuer authorized Alice's deterministic Oriel address before the contract even deployed.",
    outcome: "success",
    ledger: 6316883,
    txHash: "246b2056aef92cf3016dd8397a2a0d5b014e0d3438db4a795156694e0b50a982",
    highlight: "PRE-DEPLOY AUTHORIZED . CDJBU...Z7REN",
    simulated: true,
  },
  {
    beatId: "B02b",
    title: "Deploy deterministic Oriel account",
    explanation: "Factory deployed Alice's smart account matching the client-derived address byte for byte.",
    outcome: "success",
    ledger: 6316885,
    txHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    highlight: "MATCHES PREDICTED ADDRESS",
  },
  {
    beatId: "B02c",
    title: "Move in 1,200,000 fund shares",
    explanation: "Alice transferred 1,200,000 ORSH from her wallet into her own Oriel account.",
    outcome: "success",
    ledger: 6316887,
    txHash: "2a4d590051ec193e2d754a65c7cfa6f5d93199088001296badcdc9c273ce026a",
    highlight: "BALANCE 1,200,000 ORSH",
    simulated: true,
  },
  {
    beatId: "B03",
    title: "Lookalike ORSH token refused",
    explanation: "Quoting a lookalike token with the same ORSH ticker from another issuer failed issuer pinning.",
    outcome: "refused",
    refusalCode: "UNKNOWNISSUER #300",
    ledger: null,
    txHash: "",
    highlight: "ISSUER GB6HRE...4EL3 REJECTED",
    simulated: true,
  },
  {
    beatId: "B04",
    title: "Open Loan #1 (1,000,000 USDC)",
    explanation: "Single CAP-71 signature pledged 1,200,000 ORSH in place and disbursed 1,000,000 USDC.",
    outcome: "success",
    ledger: 6316889,
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    highlight: "DEBT 1,002,500.00 USDC . LTV 83.54%",
    simulated: true,
  },
  {
    beatId: "B05",
    title: "Transfer of pledged shares refused",
    explanation: "Alice attempted to move 100,000 pledged ORSH out. Her account's __check_auth refused on-chain.",
    outcome: "refused",
    refusalCode: "LIENACTIVE #100",
    ledger: 6316891,
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    highlight: "1,200,000 ORSH UNCHANGED",
    simulated: true,
  },
  {
    beatId: "B06",
    title: "Issuer NAV marks down to $0.9550",
    explanation: "A 4.50% mark-down landed within the 5% guard, moving Loan #1 into At risk at 87.47% LTV.",
    outcome: "success",
    ledger: 6316893,
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    highlight: "NAV 0.9550 . LTV 87.47%",
    simulated: true,
  },
  {
    beatId: "B07",
    title: "Unflagged 5.76% NAV jump refused",
    explanation: "Moving NAV directly from $0.9550 to $0.9000 without an override flag breached the 5% ceiling.",
    outcome: "refused",
    refusalCode: "STEPTOOLARGE #401",
    ledger: null,
    txHash: "",
    highlight: "5.76% MOVE BLOCKED",
    simulated: true,
  },
  {
    beatId: "B08",
    title: "Explicit override marks NAV to $0.9000",
    explanation: "Publisher confirmed overrideStep = true. Loan #1 crossed 90% liquidation at 92.82% LTV.",
    outcome: "success",
    ledger: 6316895,
    txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
    highlight: "NAV 0.9000 . LTV 92.82% FORECLOSABLE",
    simulated: true,
  },
  {
    beatId: "B09",
    title: "Atomic keeper foreclosure",
    explanation: "Allowlisted liquidator settled debt + 1% fee in one tx, selling only the shares needed and returning surplus.",
    outcome: "success",
    ledger: 6316900,
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    highlight: "40,177.45 ORSH RETURNED . 0 BAD DEBT",
    simulated: true,
  },
  {
    beatId: "B10",
    title: "Move out residual shares",
    explanation: "With the lien cleared, Alice withdrew all 40,177.45 unsold ORSH back to her wallet.",
    outcome: "success",
    ledger: 6316902,
    txHash: "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
    highlight: "40,177.45 ORSH WITHDRAWN",
    simulated: true,
  },
];

const REAL_VS_SIMULATED = [
  {
    item: "Oriel account, lien policy & refusals (#100, #101, #102)",
    status: "Real testnet contract",
    real: true,
    note: "Enforced inside __check_auth on Stellar protocol 30.",
  },
  {
    item: "Account factory, issuer-pinned registry, NAV feed rules",
    status: "Real testnet contract",
    real: true,
    note: "Deterministic deployment, 5% step limit (#401), 72h staleness pause.",
  },
  {
    item: "Lending pool, interest index, loans & atomic foreclosure",
    status: "Real testnet contract",
    real: true,
    note: "Variable kinked rate model (80% kink), zero bad debt verified on B09.",
  },
  {
    item: "Wallet signing (Freighter CAP-71 delegated auth)",
    status: "Real wallet flow",
    real: true,
    note: "Owner keys sign in browser; private keys never leave the wallet.",
  },
  {
    item: "Fund share token (ORSH) & lookalike test token",
    status: "Simulated asset",
    real: false,
    note: "Classic Stellar asset with auth_required, revocable & clawback flags wrapped by SAC.",
  },
  {
    item: "Issuer, NAV updates & allowlisted demo liquidator",
    status: "Simulated actors",
    real: false,
    note: "Operated via server-side testnet demo routes; real issuer onboarding is pilot step one.",
  },
  {
    item: "Testnet USDC lending liquidity",
    status: "Simulated asset",
    real: false,
    note: "Custom testnet SAC because Circle faucet caps releases at 20 USDC per 2 hours.",
  },
  {
    item: "Security audits & mainnet deployment",
    status: "None (testnet only)",
    real: false,
    note: "Unaudited hackathon build on Stellar Testnet. Not an offer of credit.",
  },
];

export interface ProofTablesProps {
  manifest: ArtManifest;
}

/**
 * Proof & Audit Desk (/app/proof):
 * Segmented verification workspace featuring our bespoke 12-beat LifecycleRibbon
 * with Wax Scroll (A12) Split Receipt Dossier, Deployed Testnet Contracts registry,
 * and canonical PRD Real vs. Simulated honesty matrix.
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

  // Sync deep-link hashes (#contracts, #honesty) gracefully to active tab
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
      name: "Oriel Account Factory",
      id: protocolManifest.contracts["oriel-factory"].contractId,
      kind: "Real",
    },
    {
      name: "NAV Feed Oracle",
      id: protocolManifest.contracts["nav-feed"].contractId,
      kind: "Real",
    },
    {
      name: "Alice's Oriel Smart Account",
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
      name: `Lookalike Test Token (${protocolManifest.assets.lookalike.code})`,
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
    <div className="w-full">
      {/* Full-bleed Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 py-4">
        <div>
          <span className="font-mono-label text-muted">ON-CHAIN AUDIT &amp; VERIFICATION DESK</span>
          <h1 className="mt-1 font-display text-[clamp(30px,3vw,44px)] leading-[1.03] text-ink">
            Every claim, with its receipt.
          </h1>
        </div>
        <SerialStamp
          serial={`COMMIT ${protocolManifest.gitCommit.slice(0, 7).toUpperCase()}`}
          ledger={6316902}
          href={ledgerExplorerUrl(6316902)}
        />
      </div>

      {/* Full-bleed 4-Column Audit Telemetry Strip */}
      <section
        aria-label="Verification summary"
        className="grid grid-cols-2 lg:grid-cols-4 border-b border-hairline bg-vellum divide-y lg:divide-y-0 sm:divide-x divide-hairline"
      >
        <div className="px-4 sm:px-5 lg:px-6 py-3.5 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Verified demo beats
          </span>
          <span className="mt-1 block font-mono text-[17px] sm:text-[21px] font-medium text-ink tabular-nums">
            12 Beats
          </span>
          <span className="mt-0.5 block font-mono text-[10px] text-muted">
            Run {scenario.runId}
          </span>
        </div>
        <div className="px-4 sm:px-5 lg:px-6 py-3.5">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Landed on Stellar testnet
          </span>
          <span className="mt-1 block font-mono text-[17px] sm:text-[21px] font-medium text-ink tabular-nums">
            9 Transactions
          </span>
          <span className="mt-0.5 block font-mono text-[10px] text-muted">
            Ledgers 6316881 to 6316902
          </span>
        </div>
        <div className="px-4 sm:px-5 lg:px-6 py-3.5 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Enforced refusal guards
          </span>
          <span className="mt-1 block font-mono text-[17px] sm:text-[21px] font-medium text-oxblood tabular-nums">
            3 Refusals
          </span>
          <span className="mt-0.5 block font-mono text-[10px] text-muted">
            #100 . #300 . #401 verified
          </span>
        </div>
        <div className="px-4 sm:px-5 lg:px-6 py-3.5">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Atomic settlement bad debt
          </span>
          <span className="mt-1 block font-mono text-[17px] sm:text-[21px] font-medium text-ok tabular-nums">
            0.00 USDC
          </span>
          <span className="mt-0.5 block font-mono text-[10px] text-muted">
            40,177.45 ORSH returned to Alice
          </span>
        </div>
      </section>

      {/* Clean Segmented Proof Section Bar (eliminates endless wall-of-tables scrolling) */}
      <div
        role="tablist"
        aria-label="Proof sections"
        className="flex items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 overflow-x-auto oriel-scroll"
      >
        <div className="flex items-center gap-6">
          {(
            [
              { id: "story", label: "Story Timeline & Receipts", meta: "12 beats" },
              { id: "contracts", label: "Deployed Contracts", meta: "7 IDs" },
              { id: "honesty", label: "Real vs. Simulated", meta: "PRD 13.1" },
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
                  "relative inline-flex min-h-12 items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] whitespace-nowrap transition-colors cursor-pointer",
                  active ? "text-ink" : "text-muted hover:text-ink",
                )}
              >
                <span>{tab.label}</span>
                <span className="text-[10px] opacity-65">{tab.meta}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-gilt-600"
                  />
                )}
              </button>
            );
          })}
        </div>
        <span className="hidden lg:inline font-mono text-[10px] uppercase tracking-[0.08em] text-muted whitespace-nowrap">
          STELLAR PROTOCOL 30 . SCHEMA 1.0.0
        </span>
      </div>

      {/* SECTION 1: INTERACTIVE LIFECYCLE RIBBON + SPLIT DOSSIER + BANK DRAFT SLIPS */}
      {section === "story" && (
        <section
          id="receipts"
          aria-label="Testnet demo receipts"
          className="px-5 lg:px-7 py-6 space-y-7"
        >
          {/* INSTRUMENT #5: 12-Beat Interactive Architectural Timeline + Split Dossier */}
          <LifecycleRibbon
            manifest={manifest}
            slips={ALL_RECEIPT_SLIPS}
            selectedBeat={selectedBeat}
            onSelectBeat={setSelectedBeat}
          />

          {/* Compact Bank Draft Archive Grid */}
          <div className="space-y-4 pt-2 border-t border-hairline">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted">
                COMPLETE BANK-DRAFT RECEIPT ARCHIVE (CLICK SLIP TO INSPECT ABOVE)
              </span>
              <div className="inline-flex border border-hairline bg-vellum p-0.5" role="tablist">
                {(
                  [
                    { id: "all", label: "All 12" },
                    { id: "success", label: "Settled (9)" },
                    { id: "refused", label: "Refused (3)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === opt.id}
                    onClick={() => setFilter(opt.id)}
                    className={cn(
                      "min-h-8 px-3 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] transition-colors cursor-pointer",
                      filter === opt.id ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
              {filteredSlips.map((slip) => {
                const isSelected = slip.beatId === selectedBeat;
                return (
                  <div
                    key={slip.beatId}
                    className={cn(
                      "flex flex-col transition-shadow duration-150",
                      isSelected && "ring-2 ring-gilt-600 ring-offset-2 ring-offset-paper",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedBeat(slip.beatId as FixtureBeatId)}
                      className={cn(
                        "flex w-full items-center justify-between border-x border-t border-hairline px-3.5 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] transition-colors cursor-pointer",
                        isSelected
                          ? "bg-ink text-bone"
                          : "bg-paper text-muted hover:bg-paper-2 hover:text-ink",
                      )}
                    >
                      <span>{isSelected ? "Inspecting above" : `Inspect ${slip.beatId} above`}</span>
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

      {/* SECTION 2: DEPLOYED TESTNET CONTRACTS */}
      {section === "contracts" && (
        <section
          id="contracts"
          aria-label="Deployed contracts"
          className="px-5 lg:px-7 py-6 space-y-4"
        >
          <RegistrationFrame surface="vellum" padded={false} className="overflow-hidden">
            <div className="overflow-x-auto oriel-scroll">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline bg-paper/80 font-mono text-[10.5px] uppercase tracking-[0.09em] text-muted">
                    <th className="px-5 py-3.5 font-medium">Contract</th>
                    <th className="px-5 py-3.5 font-medium">Kind</th>
                    <th className="px-5 py-3.5 font-medium">Contract ID</th>
                    <th className="px-5 py-3.5 font-medium text-right">Explorer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-[14px]">
                  {contracts.map((c) => (
                    <tr key={c.id} className="hover:bg-paper/50 transition-colors">
                      <td className="px-5 py-4 font-medium text-ink">{c.name}</td>
                      <td className="px-5 py-4">
                        <WaxSeal
                          label={c.kind}
                          tone={c.kind === "Real" ? "ok" : "sim"}
                          size="sm"
                        />
                      </td>
                      <td className="px-5 py-4">
                        <div className="inline-flex items-center gap-2 font-mono text-[12px] text-ink-2 tabular-nums">
                          <span>{shortenAddress(c.id, 10, 8)}</span>
                          <button
                            type="button"
                            onClick={() => void copyContract(c.id, c.name)}
                            aria-label={`Copy ${c.name} ID`}
                            className="inline-flex size-7 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
                          >
                            {copiedId === c.id ? (
                              <CheckIcon size={13} className="text-ok" />
                            ) : (
                              <CopyIcon size={13} />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <a
                          href={contractExplorerUrl(c.id)}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink underline-offset-4 hover:text-gilt-600 hover:underline"
                        >
                          <span>Stellar Expert</span>
                          <ArrowUpRightIcon size={12} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </RegistrationFrame>
        </section>
      )}

      {/* SECTION 3: CANONICAL REAL VS SIMULATED HONESTY MATRIX */}
      {section === "honesty" && (
        <section
          id="honesty"
          aria-label="Real versus simulated boundaries"
          className="px-5 lg:px-7 py-6 space-y-4"
        >
          <RegistrationFrame surface="vellum" padded={false} className="overflow-hidden">
            <div className="overflow-x-auto oriel-scroll">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline bg-paper/80 font-mono text-[10.5px] uppercase tracking-[0.09em] text-muted">
                    <th className="px-5 py-3.5 font-medium">Component</th>
                    <th className="px-5 py-3.5 font-medium">Status</th>
                    <th className="px-5 py-3.5 font-medium">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline text-[14px]">
                  {REAL_VS_SIMULATED.map((row) => (
                    <tr key={row.item} className="hover:bg-paper/45">
                      <td className="px-5 py-4 font-medium text-ink">{row.item}</td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <WaxSeal
                          label={row.status}
                          tone={row.real ? "ok" : "sim"}
                          size="sm"
                        />
                      </td>
                      <td className="px-5 py-4 text-ink-2">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </RegistrationFrame>
        </section>
      )}
    </div>
  );
}
