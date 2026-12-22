"use client";

import { OTHER_SAFEGUARD_PROOFS, TIER2_CAPTURED_DATE } from "../../../lib/data/safeguards/receipts";
import { RegistrationFrame } from "../../engraving";
import { ArrowUpRightIcon } from "../../ui/Icons";

const ZENEX_PROOFS = OTHER_SAFEGUARD_PROOFS.filter((row) => row.id === "zenex-strategy");

/**
 * Section 5: Zenex stays as one compact recorded hairline row below the interactive Route section.
 * Recorded Route proof links live inside RouteSection itself. No cards.
 */
export function OtherProofsList() {
  return (
    <section id="other-proofs" aria-labelledby="other-proofs-heading">
      <RegistrationFrame surface="vellum" tickTone="ink" padded={false} className="overflow-hidden">
        <div className="px-5 sm:px-7 py-4 border-b border-hairline flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-0.5">
            <span className="font-mono-label text-muted">05 . RECORDED STRATEGY PROOF</span>
            <h2
              id="other-proofs-heading"
              className="font-display text-[clamp(22px,2.2vw,28px)] leading-tight text-ink"
            >
              Zenex
            </h2>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums">
            Recorded {TIER2_CAPTURED_DATE} . Stellar testnet
          </span>
        </div>

        <ul className="divide-y divide-hairline">
          {ZENEX_PROOFS.map((row) => (
            <li
              key={row.id}
              className="px-5 sm:px-7 py-4 grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-6 items-start"
            >
              <div className="lg:col-span-3 space-y-1">
                <span className="block font-medium text-[14.5px] text-ink">{row.name}</span>
                <span className="block font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted tabular-nums">
                  {row.capturedDate}
                </span>
              </div>

              <div className="lg:col-span-4 text-[13.5px] leading-relaxed text-ink-2">
                <span className="lg:hidden block font-mono text-[10px] uppercase tracking-[0.08em] text-muted mb-0.5">
                  Rule
                </span>
                {row.rule}
              </div>

              <div className="lg:col-span-3 text-[13px] leading-relaxed text-ink">
                <span className="lg:hidden block font-mono text-[10px] uppercase tracking-[0.08em] text-muted mb-0.5">
                  Recorded result
                </span>
                <p>{row.recordedResult}</p>
                {row.note && (
                  <p className="mt-1 font-mono text-[10.5px] text-muted">{row.note}</p>
                )}
              </div>

              <div className="lg:col-span-2 flex flex-wrap lg:flex-col lg:items-end gap-x-4 gap-y-1.5 font-mono text-[11px] uppercase tracking-[0.07em]">
                {row.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-ink underline underline-offset-4 hover:text-gilt-600 whitespace-nowrap"
                  >
                    <span>{link.label}</span>
                    <ArrowUpRightIcon size={11} />
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </RegistrationFrame>
    </section>
  );
}
