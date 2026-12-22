"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "../../../lib/cn";
import { formatStroopsXlm } from "../../../lib/data/owner-call-machine";
import type { SafeguardCallState } from "../../../lib/data/safeguards/types";
import { txExplorerUrl } from "../../../lib/explorer";
import { shortenAddress, shortenHash } from "../../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
  SerialStamp,
  WaxSeal,
} from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowUpRightIcon, CheckIcon, CloseIcon, CopyIcon } from "../../ui/Icons";

export interface SafeguardsActionSheetProps {
  state: SafeguardCallState;
  onApprove: () => void;
  onCancel: () => void;
}

/**
 * Engraved review, refusal, and receipt modal for Guardian wallet actions.
 * Follows the exact visual language and accessibility contract of OwnerCallSheet.tsx
 * without modifying any shared files.
 */
export function SafeguardsActionSheet({
  state,
  onApprove,
  onCancel,
}: SafeguardsActionSheetProps) {
  const open = state.phase !== "idle";
  const canDismiss = state.phase !== "submitting";
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  useEffect(() => {
    if (!open) {
      if (prevFocusRef.current) {
        prevFocusRef.current.focus();
        prevFocusRef.current = null;
      }
      return;
    }

    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    window.requestAnimationFrame(() => {
      const first = dialogRef.current?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex="0"]',
      );
      first?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (canDismiss) {
          e.preventDefault();
          onCancel();
        }
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]',
          ),
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, canDismiss, onCancel]);

  if (!open) return null;

  const copyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const isRefusalMoment =
    (state.phase === "review" && state.outcome === "refused") ||
    (state.phase === "failed" && Boolean(state.refusal));

  const activeRefusal =
    state.phase === "review" && state.outcome === "refused"
      ? state.refusal
      : state.phase === "failed"
        ? (state.refusal ?? null)
        : null;

  const liveStatusText = (() => {
    switch (state.phase) {
      case "building":
        return `Simulating ${state.descriptor.title}.`;
      case "review":
        if (state.outcome === "ready") return `${state.descriptor.title} ready to sign in wallet.`;
        if (state.outcome === "refused") {
          return `${state.refusal.humanTitle}. ${state.refusal.name} ${state.refusal.code}.`;
        }
        return `Simulation stopped: ${state.message}`;
      case "signing":
        return "Waiting for wallet signature.";
      case "submitting":
        return "Submitting transaction to Stellar testnet.";
      case "landed":
        return `${state.descriptor.title} confirmed at ledger ${state.ledger}.`;
      case "failed":
        return state.message;
    }
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="safeguards-sheet-title"
      className="fixed inset-0 z-[62] flex items-end sm:items-center justify-center sm:p-5"
    >
      <div
        aria-hidden="true"
        onClick={canDismiss ? onCancel : undefined}
        className="fixed inset-0 bg-basalt/60"
      />

      <div
        ref={dialogRef}
        className="relative z-10 w-full sm:max-w-[560px] max-h-[92dvh] overflow-y-auto oriel-scroll animate-receipt-print"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div aria-live="polite" className="sr-only">
          {liveStatusText}
        </div>

        {isRefusalMoment && activeRefusal ? (
          <RegistrationFrame
            surface="vellum"
            tickTone="ink"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            <MicroTextBorder
              text={`ORIEL GUARDIAN RULE . ${activeRefusal.name.toUpperCase()} #${activeRefusal.code} . ENFORCED BY CONTRACT . `}
              className="border-t-0"
            />
            <div className="relative overflow-hidden px-6 sm:px-8 pt-7 pb-6">
              <GuillocheRosette
                size={260}
                tone="ink"
                className="pointer-events-none absolute -right-14 -top-10 opacity-[0.06]"
              />
              <div className="relative z-10 flex items-start justify-between gap-4">
                <WaxSeal
                  label="Refused by contract"
                  code={`${activeRefusal.name} #${activeRefusal.code}`}
                  tone="oxblood"
                  size="md"
                />
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Close refusal notice"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--r-xs)] border border-hairline bg-vellum text-ink hover:border-ink cursor-pointer"
                >
                  <CloseIcon size={14} />
                </button>
              </div>

              <div className="relative z-10 mt-5 space-y-2">
                <h2
                  id="safeguards-sheet-title"
                  className="font-display text-[clamp(26px,3.2vw,34px)] leading-[1.08] text-ink"
                >
                  {activeRefusal.humanTitle}
                </h2>
                <p className="text-[14px] leading-relaxed text-ink-2">{activeRefusal.humanHint}</p>
              </div>

              <dl className="relative z-10 mt-5 divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="uppercase tracking-[0.08em] text-muted">Enforced rule</dt>
                  <dd className="text-oxblood font-medium">
                    {activeRefusal.name} (#{activeRefusal.code})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="uppercase tracking-[0.08em] text-muted">Contract</dt>
                  <dd className="text-ink">{activeRefusal.contract ?? "oriel-account"}</dd>
                </div>
              </dl>

              <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3">
                <Button variant="primary" size="md" onClick={onCancel}>
                  Close
                </Button>
                {state.phase === "failed" && state.hash && (
                  <a
                    href={txExplorerUrl(state.hash)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-gilt-600"
                  >
                    <span>Verify on Stellar Expert</span>
                    <ArrowUpRightIcon size={12} />
                  </a>
                )}
              </div>
            </div>
          </RegistrationFrame>
        ) : state.phase === "landed" ? (
          <RegistrationFrame
            surface="vellum"
            tickTone="gilt"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            <MicroTextBorder
              text={`ORIEL RECEIPT . LEDGER ${state.ledger} . ${state.descriptor.kind.toUpperCase()} . CONFIRMED . `}
              className="border-t-0"
            />
            <div className="relative p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-hairline">
                <WaxSeal label="Confirmed" tone="ok" size="sm" />
                <SerialStamp
                  serial={state.descriptor.kind.replaceAll("_", " ").toUpperCase()}
                  ledger={state.ledger}
                  href={txExplorerUrl(state.hash)}
                />
              </div>

              <div className="space-y-1.5">
                <h2 id="safeguards-sheet-title" className="font-display text-[28px] leading-tight text-ink">
                  {state.descriptor.title} confirmed
                </h2>
                <p className="text-[14px] text-ink-2">{state.descriptor.summary}</p>
              </div>

              <dl className="divide-y divide-hairline border-y border-hairline text-[12.5px]">
                {state.descriptor.amounts.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-muted">{row.label}</dt>
                    <dd className="font-mono font-medium text-ink tabular-nums">{row.value}</dd>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted">Transaction hash</dt>
                  <dd className="inline-flex items-center gap-2 font-mono text-ink tabular-nums">
                    <span>{shortenHash(state.hash, 8, 6)}</span>
                    <button
                      type="button"
                      onClick={() => void copyHash(state.hash)}
                      aria-label="Copy transaction hash"
                      className="inline-flex size-6 items-center justify-center rounded-[var(--r-xs)] hover:bg-paper text-muted hover:text-ink cursor-pointer"
                    >
                      {copiedHash ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
                    </button>
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="primary" size="md" onClick={onCancel}>
                  Done
                </Button>
                <Button variant="secondary" size="md" href={txExplorerUrl(state.hash)} external>
                  Stellar Expert
                  <ArrowUpRightIcon size={13} />
                </Button>
              </div>
            </div>
          </RegistrationFrame>
        ) : (
          <RegistrationFrame
            surface="vellum"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            <div className="flex items-start justify-between gap-4 border-b border-hairline bg-paper px-6 py-4">
              <div>
                <span className="font-mono-label text-muted">
                  {state.phase === "building"
                    ? "SIMULATING GUARDIAN ACTION"
                    : state.phase === "signing"
                      ? "WALLET SIGNATURE"
                      : state.phase === "submitting"
                        ? "CONFIRMING ON-CHAIN"
                        : state.phase === "failed" && state.uncertain
                          ? "CONFIRMATION PENDING"
                          : state.phase === "failed"
                            ? "TRANSACTION STOPPED"
                            : "REVIEW TRANSACTION"}
                </span>
                <h2 id="safeguards-sheet-title" className="mt-1 font-display text-[26px] leading-tight text-ink">
                  {state.descriptor.title}
                </h2>
              </div>

              {canDismiss && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Close review sheet"
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--r-xs)] border border-hairline bg-vellum text-ink hover:border-ink cursor-pointer"
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>

            <div className="p-6 space-y-5">
              {(state.phase === "building" ||
                state.phase === "signing" ||
                state.phase === "submitting") && (
                <div className="grid grid-cols-3 border border-hairline divide-x divide-hairline bg-paper font-mono text-[10.5px] uppercase tracking-[0.06em]">
                  <div
                    className={cn(
                      "px-3 py-2",
                      state.phase === "building" ? "bg-ink text-bone" : "text-ok",
                    )}
                  >
                    1. Simulate
                  </div>
                  <div
                    className={cn(
                      "px-3 py-2",
                      state.phase === "signing"
                        ? "bg-ink text-bone"
                        : state.phase === "submitting"
                          ? "text-ok"
                          : "text-muted",
                    )}
                  >
                    2. Wallet
                  </div>
                  <div
                    className={cn(
                      "px-3 py-2",
                      state.phase === "submitting" ? "bg-ink text-bone" : "text-muted",
                    )}
                  >
                    3. Confirm
                  </div>
                </div>
              )}

              {state.phase === "building" && (
                <div className="space-y-4">
                  <p className="text-[14px] text-ink-2">{state.descriptor.summary}</p>
                  <div className="border border-hairline bg-paper px-4 py-3 font-mono text-[11.5px] text-muted">
                    Running read-only simulation on Stellar testnet...
                  </div>
                  <div className="flex justify-end">
                    <Button variant="secondary" size="sm" onClick={onCancel}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {state.phase === "review" && state.outcome === "ready" && (
                <div className="space-y-5">
                  <p className="text-[14px] leading-relaxed text-ink-2">{state.descriptor.summary}</p>
                  <dl className="divide-y divide-hairline border border-hairline bg-paper px-4 text-[12.5px]">
                    {state.descriptor.amounts.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-muted">{row.label}</dt>
                        <dd className="font-mono font-medium text-ink tabular-nums">{row.value}</dd>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-muted">Estimated network fee</dt>
                      <dd className="font-mono text-ink tabular-nums">
                        {formatStroopsXlm(state.prepared.estimate.totalFee)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-muted">Oriel account</dt>
                      <dd className="font-mono text-ink tabular-nums">
                        {shortenAddress(state.prepared.account, 7, 5)}
                      </dd>
                    </div>
                  </dl>

                  {state.descriptor.note && (
                    <p className="text-[12.5px] leading-relaxed text-muted">
                      {state.descriptor.note}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button variant="primary" size="lg" onClick={onApprove} className="flex-1">
                      Approve in wallet
                    </Button>
                    <Button variant="secondary" size="lg" onClick={onCancel}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {state.phase === "review" && state.outcome === "failed" && (
                <div className="space-y-4">
                  <div className="border border-ochre-text/40 bg-warn-fill/55 p-4 space-y-2">
                    <WaxSeal label={state.reason} tone="ochre" size="sm" />
                    <p className="text-[13.5px] leading-relaxed text-ink">{state.message}</p>
                  </div>
                  <div className="flex justify-end">
                    <Button variant="primary" size="sm" onClick={onCancel}>
                      Close
                    </Button>
                  </div>
                </div>
              )}

              {state.phase === "signing" && (
                <div className="space-y-4">
                  <p className="text-[14px] text-ink-2">
                    Approve this transaction in your Stellar wallet.
                  </p>
                  <div className="flex items-center justify-between border border-hairline bg-paper px-4 py-3 font-mono text-[11.5px] tabular-nums">
                    <span className="text-muted">Fee estimate</span>
                    <span className="text-ink">
                      {formatStroopsXlm(state.prepared.estimate.totalFee)}
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <Button variant="secondary" size="sm" onClick={onCancel}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {state.phase === "submitting" && (
                <div className="space-y-4">
                  <p className="text-[14px] text-ink-2">
                    Signed transaction broadcast. Waiting for ledger confirmation.
                  </p>
                  <div className="border border-hairline bg-paper px-4 py-3 font-mono text-[11.5px] text-muted">
                    Polling Stellar testnet; do not resubmit while pending.
                  </div>
                </div>
              )}

              {state.phase === "failed" && (
                <div className="space-y-4">
                  <div className="border border-ochre-text/45 bg-warn-fill/55 p-4 space-y-2">
                    <WaxSeal
                      label={state.uncertain ? "Check hash" : state.reason}
                      tone="ochre"
                      size="sm"
                    />
                    <p className="text-[13.5px] leading-relaxed text-ink">{state.message}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button variant="primary" size="md" onClick={onCancel}>
                      Close
                    </Button>
                    {state.hash && (
                      <Button variant="secondary" size="md" href={txExplorerUrl(state.hash)} external>
                        Check on Stellar Expert
                        <ArrowUpRightIcon size={13} />
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </RegistrationFrame>
        )}
      </div>
    </div>
  );
}
