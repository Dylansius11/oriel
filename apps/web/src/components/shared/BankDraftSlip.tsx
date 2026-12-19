import { cn } from "../../lib/cn";
import { txExplorerUrl } from "../../lib/explorer";
import { shortenHash } from "../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
  SerialStamp,
  WaxSeal,
} from "../engraving";
import { ArrowUpRightIcon } from "../ui/Icons";

export interface BankDraftSlipData {
  beatId: string;
  title: string;
  explanation: string;
  outcome: "success" | "refused";
  refusalCode?: string;
  ledger: number | null;
  txHash: string;
  highlight: string;
  simulated?: boolean;
}

export interface BankDraftSlipProps {
  slip: BankDraftSlipData;
  className?: string;
}

/**
 * Bank-draft receipt slip shared between Landing S8 (Proof) and App /app/proof.
 * Features registration ticks, micro-text engraving band, guilloche rosette,
 * note serial and pressed wax seal.
 */
export function BankDraftSlip({ slip, className }: BankDraftSlipProps) {
  const explorerHref = slip.txHash ? txExplorerUrl(slip.txHash) : null;
  const isRefused = slip.outcome === "refused";

  return (
    <RegistrationFrame
      surface="vellum"
      padded={false}
      className={cn(
        "flex flex-col justify-between overflow-hidden shadow-[var(--shadow-layer)]",
        className,
      )}
    >
      {/* Subtle banknote rosette watermark behind lower-right corner */}
      <GuillocheRosette
        size={220}
        tone="ink"
        className="absolute -right-12 -bottom-12 opacity-[0.065]"
      />

      {/* Micro-text engraving top border */}
      <MicroTextBorder
        text={`ORIEL RECEIPT ${slip.beatId} . ${slip.ledger ? `LEDGER ${slip.ledger}` : "PREFLIGHT SIMULATION"} . ${slip.refusalCode ?? "SETTLED ON STELLAR TESTNET"} . `}
        className="border-t-0"
      />

      <div className="relative z-10 flex flex-1 flex-col justify-between p-5 sm:p-6">
        <div>
          {/* Serial + pressed seal row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-hairline">
            <SerialStamp
              serial={`No. ${slip.beatId}`}
              ledger={slip.ledger ?? "SIMULATION"}
              href={explorerHref}
            />
            <WaxSeal
              label={isRefused ? "Refused" : "Settled"}
              code={slip.refusalCode}
              tone={isRefused ? "oxblood" : "ok"}
              size="sm"
            />
          </div>

          {/* Beat heading + plain-English explanation */}
          <h3 className="mt-4 font-serif text-[24px] font-normal leading-[1.12] tracking-[-0.02em] text-ink">
            {slip.title}
          </h3>
          <p className="mt-2.5 text-[15px] leading-[1.52] text-ink-2">
            {slip.explanation}
          </p>
        </div>

        {/* Bottom figure band + explorer verification */}
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-hairline py-2.5">
            <span className="font-mono text-[12px] font-medium text-ink tabular-nums">
              {slip.highlight}
            </span>
            {slip.simulated && (
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-sim">
                Simulated inputs
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 text-[12px]">
            {explorerHref ? (
              <>
                <span className="font-mono text-muted tabular-nums">
                  {shortenHash(slip.txHash, 8, 6)}
                </span>
                <a
                  href={explorerHref}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink underline-offset-4 hover:text-gilt-600 hover:underline"
                >
                  <span>Verify on explorer</span>
                  <ArrowUpRightIcon size={13} />
                </a>
              </>
            ) : (
              <span className="font-mono text-[11px] text-muted">
                Refused in simulation (no on-chain hash, by design)
              </span>
            )}
          </div>
        </div>
      </div>
    </RegistrationFrame>
  );
}
