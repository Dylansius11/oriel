"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import {
  formatStroopsXlm,
  getPreparedStrategyWithdrawal,
  isRouteActionKind,
  isWalletActionKind,
  type OwnerCallState,
  type RouteActionKind,
} from "../../lib/data/owner-call-machine";
import { formatRouteUsdc } from "../../lib/data/route/logic";
import { V03_FOUNDER, V03_LIEN_CAPTURE, V03_RECEIPTS } from "../../lib/data/v03-proofs";
import { txExplorerUrl } from "../../lib/explorer";
import { formatUnits, shortenAddress, shortenHash } from "../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
  SerialStamp,
  WaxSeal,
} from "../engraving";
import { Button } from "../ui/Button";
import { ArrowUpRightIcon, CheckIcon, CloseIcon, CopyIcon } from "../ui/Icons";

export type OwnerCallPreviewMode =
  | "ready"
  | "refused"
  | "signing"
  | "submitting"
  | "landed"
  | "timeout";

/**
 * Builds deterministic read-only preview states for visual review (?sheet=...) using real v0.3
 * addresses and Bagas's recorded LienActive simulation capture. Never submits any transaction.
 */
export function buildPreviewOwnerCallState(kind: OwnerCallPreviewMode): OwnerCallState {
  const openLoanDesc = {
    kind: "open_loan" as const,
    title: "Open loan",
    summary: "Pledge 1,200,000 ORSH in your Oriel account and draw 1,000,000 USDC.",
    amounts: [
      { label: "Pledge collateral", value: "1,200,000 ORSH" },
      { label: "Draw stablecoin", value: "1,000,000 USDC" },
      { label: "Origination fee (0.25%)", value: "2,500 USDC" },
    ],
    owner: V03_FOUNDER.owner,
  };

  const prepared = {
    kind: "ready" as const,
    unsignedXdr: "PREVIEW_UNSIGNED_XDR",
    account: V03_FOUNDER.account,
    result: 4n,
    simulatedLedger: 6359909,
    estimate: {
      totalFee: 42_180n,
      minResourceFee: 42_080n,
      instructions: 2_845_120,
      diskReadBytes: 4_620,
      writeBytes: 1_240,
    },
  };

  if (kind === "ready") {
    return { phase: "review", outcome: "ready", descriptor: openLoanDesc, prepared };
  }
  if (kind === "refused") {
    return {
      phase: "review",
      outcome: "refused",
      descriptor: {
        kind: "transfer_asset",
        title: "Move shares out",
        summary: "Transfer 100,000 ORSH out of your Oriel account.",
        amounts: [
          { label: "Transfer", value: "100,000 ORSH" },
          { label: "Account", value: V03_LIEN_CAPTURE.accountId },
        ],
        owner: V03_LIEN_CAPTURE.to,
      },
      refusal: {
        kind: "known",
        code: 100,
        name: "LienActive",
        contract: "oriel-account",
        humanTitle: "These shares are pledged",
        humanHint: "Repay and close the loan before moving its collateral.",
      },
    };
  }
  if (kind === "signing") {
    return { phase: "signing", descriptor: openLoanDesc, prepared };
  }
  if (kind === "submitting") {
    return { phase: "submitting", descriptor: openLoanDesc, prepared };
  }
  if (kind === "timeout") {
    return {
      phase: "failed",
      descriptor: openLoanDesc,
      prepared,
      stage: "submit",
      reason: "timeout",
      message: "Confirmation timed out. Check this hash before retrying.",
      hash: V03_RECEIPTS.openLoans.loan2Alice.txHash,
      uncertain: true,
    };
  }
  return {
    phase: "landed",
    descriptor: openLoanDesc,
    prepared,
    hash: V03_RECEIPTS.openLoans.loan2Alice.txHash,
    ledger: V03_RECEIPTS.openLoans.loan2Alice.ledger,
    events: [],
    ownerAction: "open_loan",
  };
}

/** 0.01 test USDC in 7-decimal units. */
const ONE_CENT = 100_000n;

function formatSimulationResult(
  state: Extract<OwnerCallState, { phase: "review"; outcome: "ready" }>,
): string | null {
  const withdrawal = getPreparedStrategyWithdrawal(state.prepared);
  if (withdrawal) {
    // A full exit below one cent must not read as 0.00.
    const dust = withdrawal.requested < ONE_CENT;
    const amount = formatUnits(withdrawal.requested, {
      maxFractionDigits: dust ? 7 : 2,
      trimTrailingZeros: dust,
    });
    return `${withdrawal.fullExit ? "Quoted full exit" : "Withdraws"} ${amount} test USDC (ledger ${withdrawal.quoteLedger})`;
  }
  const { kind } = state.descriptor;
  const { result } = state.prepared;
  if (isRouteActionKind(kind)) {
    switch (kind) {
      case "create_route":
        return "Creates your Route";
      case "set_auto_repay":
        return "Saves the loan share";
      case "set_payee":
        return "Saves the payee limit";
      case "remove_payee":
        return "Removes the payee";
      case "send_to_route":
        return "Adds the USDC to your Route";
      case "route_pay":
        return typeof result === "bigint" ? `Pays ${formatRouteUsdc(result)}` : null;
      case "route_sweep":
        return typeof result === "bigint" ? `Pays ${formatRouteUsdc(result)} to your loan` : null;
    }
  }
  if (result === null) {
    if (kind === "add_test_assets") {
      return "2 classic trustlines (test ORSH + test USDC)";
    }
    return null;
  }
  if (typeof result === "bigint") {
    if (kind === "open_loan") return `Opens Loan #${result.toString()}`;
    if (kind === "pool_deposit") {
      return `Mints ${formatUnits(result, { maxFractionDigits: 2 })} oLP shares`;
    }
    if (kind === "pool_withdraw") {
      return `Receives ${formatUnits(result, { maxFractionDigits: 2 })} test USDC`;
    }
    if (kind === "strategy_deposit") {
      return `Allocates ${formatUnits(result, { maxFractionDigits: 2 })} test USDC`;
    }
    if (kind === "strategy_withdraw") {
      return `Returns ${formatUnits(result, { maxFractionDigits: 2 })} test USDC`;
    }
    return `${formatUnits(result, { maxFractionDigits: 2 })} units`;
  }
  return `Paid ${formatUnits(result.paid, { maxFractionDigits: 2 })} test USDC · Remaining ${formatUnits(result.debt_remaining, { maxFractionDigits: 2 })} test USDC${result.closed ? " · Lien cleared" : ""}`;
}

/** Receipt line for a landed Route action. */
const ROUTE_LANDED_RESULT: Record<RouteActionKind, string> = {
  create_route: "Your Route is ready",
  set_auto_repay: "Loan share saved",
  set_payee: "Payee limit saved",
  remove_payee: "Payee removed",
  send_to_route: "The USDC is in your Route",
  route_pay: "Payee paid",
  route_sweep: "Loan payment made",
};

export interface OwnerCallSheetProps {
  state: OwnerCallState;
  onApprove: () => void;
  onCancel: () => void;
  /** Optional proof link shown on recorded refusal captures (e.g. demo replay). */
  proofHref?: string | null;
  proofLabel?: string;
}

/**
 * Shared Engraved Review Sheet, Refusal Proof Moment, and Receipt (LD-15):
 * - Matches Part 1 shell system (hairlines, 6px registration ticks, burnished gilt accent,
 *   Gambetta + Geist + Geist Mono, 2px radii).
 * - Focus trapped, Escape cancels before submit, aria-live announces state transitions,
 *   reduced motion respected.
 * - Refusal state ("Your shares cannot leave while the loan is open") is rendered as a calm,
 *   first-class security certificate rather than an error toast.
 */
export function OwnerCallSheet({
  state,
  onApprove,
  onCancel,
  proofHref,
  proofLabel,
}: OwnerCallSheetProps) {
  const open = state.phase !== "idle";
  const canDismiss = state.phase !== "submitting";
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  // Focus trap, Escape handler, scroll lock, and trigger restoration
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

  const liveStatusText = (() => {
    switch (state.phase) {
      case "building":
        return `Simulating ${state.descriptor.title}.`;
      case "review":
        if (state.outcome === "ready") return `${state.descriptor.title} simulated. Ready to approve in wallet.`;
        if (state.outcome === "refused") {
          return state.refusal.code === 100
            ? "Your shares cannot leave while the loan is open. LienActive 100."
            : `${state.refusal.humanTitle}. ${state.refusal.humanHint}`;
        }
        return `Simulation stopped: ${state.message}`;
      case "signing":
        return "Waiting for signature in your wallet.";
      case "submitting":
        return "Submitting signed transaction to network.";
      case "landed":
        return `${state.descriptor.title} confirmed at ledger ${state.ledger}.`;
      case "failed":
        return state.uncertain
          ? `Confirmation pending. Check transaction hash ${state.hash ?? ""} before retrying.`
          : state.message;
    }
  })();

  const isRefusalMoment =
    (state.phase === "review" && state.outcome === "refused") ||
    (state.phase === "failed" && Boolean(state.refusal));

  const activeRefusal =
    state.phase === "review" && state.outcome === "refused"
      ? state.refusal
      : state.phase === "failed"
        ? state.refusal ?? null
        : null;

  const isWalletAction = isWalletActionKind(state.descriptor.kind);
  const isRouteAction = isRouteActionKind(state.descriptor.kind);
  const accountLabel = isRouteAction ? "Route" : "Oriel account";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-call-sheet-title"
      className="fixed inset-0 z-[62] flex items-end sm:items-center justify-center sm:p-5"
    >
      {/* Dimming scrim */}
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

        {/* ============================================================
            1. THE REFUSAL PROOF MOMENT (Most considered screen in app)
           ============================================================ */}
        {isRefusalMoment && activeRefusal ? (
          <RegistrationFrame
            surface="vellum"
            tickTone="ink"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            <MicroTextBorder
              text={`${isRouteAction ? "ORIEL ROUTE GUARD" : "ORIEL SELF-CUSTODY GUARD"} . ${activeRefusal.name.toUpperCase()} #${activeRefusal.code} . ENFORCED BY ${isRouteAction ? "CONTRACT" : "ACCOUNT CONTRACT"} . `}
              className="border-t-0"
            />

            <div className="relative overflow-hidden px-6 sm:px-8 pt-7 pb-6">
              <GuillocheRosette
                size={300}
                tone="ink"
                className="pointer-events-none absolute -right-14 -top-10 opacity-[0.06]"
              />

              <div className="relative z-10 flex items-start justify-between gap-4">
                <WaxSeal
                  label={isRouteAction ? "Refused by contract" : "Refused by account"}
                  code={`${activeRefusal.name} #${activeRefusal.code}`}
                  tone="oxblood"
                  size="md"
                />
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Close refusal certificate"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--r-xs)] border border-hairline bg-vellum text-ink hover:border-ink cursor-pointer"
                >
                  <CloseIcon size={14} />
                </button>
              </div>

              <div className="relative z-10 mt-6 space-y-2.5">
                <h2
                  id="owner-call-sheet-title"
                  className="font-display text-[clamp(28px,3.6vw,36px)] leading-[1.06] tracking-[-0.025em] text-ink"
                >
                  {activeRefusal.code === 100
                    ? "Your shares cannot leave while the loan is open."
                    : activeRefusal.humanTitle}
                </h2>
                <p className="text-[14.5px] leading-relaxed text-ink-2 max-w-[46ch]">
                  {activeRefusal.code === 100
                    ? `${activeRefusal.humanTitle}. ${activeRefusal.humanHint}`
                    : activeRefusal.humanHint}
                </p>
              </div>

              {/* Architectural proof ledger */}
              <dl className="relative z-10 mt-6 divide-y divide-hairline border-y border-hairline font-mono text-[11.5px] tabular-nums">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="uppercase tracking-[0.08em] text-muted">Enforced rule</dt>
                  <dd className="text-oxblood font-medium">
                    {activeRefusal.name} (#{activeRefusal.code})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="uppercase tracking-[0.08em] text-muted">Contract boundary</dt>
                  <dd className="text-ink">{activeRefusal.contract ?? "oriel-account"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="uppercase tracking-[0.08em] text-muted">Outcome</dt>
                  <dd className="text-ink">
                    {state.phase === "failed" && state.hash
                      ? "Refused on-chain"
                      : "Blocked in simulation · 0 XLM spent"}
                  </dd>
                </div>
                {activeRefusal.code === 100 && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="uppercase tracking-[0.08em] text-muted">Collateral state</dt>
                    <dd className="text-ok font-medium">Intact in your account</dd>
                  </div>
                )}
              </dl>

              <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3">
                <Button variant="primary" size="md" onClick={onCancel}>
                  Close
                </Button>

                {(proofHref || (state.phase === "failed" && state.hash)) && (
                  <a
                    href={
                      state.phase === "failed" && state.hash
                        ? txExplorerUrl(state.hash)
                        : proofHref ?? "#"
                    }
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-gilt-600"
                  >
                    <span>{proofLabel ?? "Verify on Stellar Expert"}</span>
                    <ArrowUpRightIcon size={12} />
                  </a>
                )}
              </div>
            </div>
          </RegistrationFrame>
        ) : state.phase === "landed" ? (
          /* ============================================================
             2. LANDED RECEIPT (Bank-draft confirmation slip)
             ============================================================ */
          <RegistrationFrame
            surface="vellum"
            tickTone="gilt"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            <MicroTextBorder
              text={`ORIEL RECEIPT . LEDGER ${state.ledger} . ${(state.ownerAction ?? state.descriptor.kind).toUpperCase()} . CONFIRMED . `}
              className="border-t-0"
            />
            <div className="relative p-6 sm:p-7 space-y-5">
              <GuillocheRosette
                size={240}
                tone="ink"
                className="pointer-events-none absolute -right-12 -bottom-10 opacity-[0.06]"
              />

              <div className="relative z-10 flex items-center justify-between gap-3 pb-4 border-b border-hairline">
                <WaxSeal label="Confirmed" tone="ok" size="sm" />
                <SerialStamp
                  serial={(state.ownerAction ?? state.descriptor.kind).replaceAll("_", " ").toUpperCase()}
                  ledger={state.ledger}
                  href={txExplorerUrl(state.hash)}
                />
              </div>

              <div className="relative z-10 space-y-1.5">
                <h2
                  id="owner-call-sheet-title"
                  className="font-display text-[28px] leading-tight text-ink"
                >
                  {state.descriptor.title} confirmed
                </h2>
                <p className="text-[14px] text-ink-2">{state.descriptor.summary}</p>
              </div>

              <dl className="relative z-10 divide-y divide-hairline border-y border-hairline text-[12.5px]">
                {state.descriptor.amounts.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-muted">{row.label}</dt>
                    <dd className="font-mono font-medium text-ink tabular-nums">{row.value}</dd>
                  </div>
                ))}
                {isRouteActionKind(state.descriptor.kind) && (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-muted">Result</dt>
                    <dd className="font-mono font-medium text-ok">
                      {ROUTE_LANDED_RESULT[state.descriptor.kind]}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted">{accountLabel}</dt>
                  <dd className="font-mono text-ink tabular-nums">
                    {shortenAddress(state.prepared.account, 7, 5)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-muted">Transaction hash</dt>
                  <dd className="inline-flex items-center gap-2 font-mono text-ink tabular-nums">
                    <span>{shortenHash(state.hash, 8, 6)}</span>
                    <button
                      type="button"
                      onClick={() => void copyHash(state.hash)}
                      aria-label="Copy transaction hash"
                      className="-my-2 inline-flex size-11 items-center justify-center rounded-[var(--r-xs)] hover:bg-paper text-muted hover:text-ink cursor-pointer"
                    >
                      {copiedHash ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
                    </button>
                  </dd>
                </div>
              </dl>

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button variant="primary" size="md" onClick={onCancel}>
                  Done
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  href={txExplorerUrl(state.hash)}
                  external
                >
                  Stellar Expert
                  <ArrowUpRightIcon size={13} />
                </Button>
              </div>
            </div>
          </RegistrationFrame>
        ) : (
          /* ============================================================
             3. BUILDING / REVIEW READY / SIGNING / SUBMITTING / FAILED
             ============================================================ */
          <RegistrationFrame
            surface="vellum"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-hairline bg-paper px-6 py-4">
              <div>
                <span className="font-mono-label text-muted">
                  {state.phase === "building"
                    ? isWalletAction
                      ? "PREPARING WALLET TRANSACTION"
                      : isRouteAction
                        ? "SIMULATING ON TESTNET"
                        : "SIMULATING OWNER CALL"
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
                <h2
                  id="owner-call-sheet-title"
                  className="mt-1 font-display text-[26px] leading-tight text-ink"
                >
                  {state.phase === "failed" && state.uncertain
                    ? "Transaction may still land"
                    : state.descriptor.title}
                </h2>
              </div>

              {canDismiss && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Close review sheet"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--r-xs)] border border-hairline bg-vellum text-ink hover:border-ink cursor-pointer"
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>

            <div className="p-6 space-y-5">
              {/* Stepper for building / signing / submitting */}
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

              {/* Building body */}
              {state.phase === "building" && (
                <div className="space-y-4">
                  <p className="text-[14px] text-ink-2">{state.descriptor.summary}</p>
                  <div className="border border-hairline bg-paper px-4 py-3 font-mono text-[11.5px] text-muted">
                    {isWalletAction
                      ? "Preparing and simulating wallet transaction on Stellar Testnet..."
                      : isRouteAction
                        ? "Running a read-only simulation on Stellar Testnet..."
                        : "Running read-only simulation on your Oriel account..."}
                  </div>
                  <div className="flex justify-end">
                    <Button variant="secondary" size="sm" onClick={onCancel}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {/* Ready Review body */}
              {state.phase === "review" && state.outcome === "ready" && (
                <div className="space-y-5">
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    {state.descriptor.summary}
                  </p>
                  {state.descriptor.note && (
                    <p className="border border-gilt-600/45 bg-warn-fill/40 px-3.5 py-2.5 text-[13px] leading-relaxed text-ink">
                      {state.descriptor.note}
                    </p>
                  )}

                  <dl className="divide-y divide-hairline border border-hairline bg-paper px-4 text-[12.5px]">
                    {state.descriptor.amounts.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-muted">{row.label}</dt>
                        <dd className="font-mono font-medium text-ink tabular-nums">{row.value}</dd>
                      </div>
                    ))}
                    {formatSimulationResult(state) && (
                      <div className="flex items-center justify-between gap-3 py-2.5">
                        <dt className="text-muted">Simulated result</dt>
                        <dd className="font-mono font-medium text-ok tabular-nums">
                          {formatSimulationResult(state)}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-muted">Estimated network fee</dt>
                      <dd className="font-mono text-ink tabular-nums">
                        {formatStroopsXlm(state.prepared.estimate.totalFee)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-muted">{accountLabel}</dt>
                      <dd className="font-mono text-ink tabular-nums" title={state.prepared.account}>
                        {shortenAddress(state.prepared.account, 7, 5)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-muted">Owner signer</dt>
                      <dd className="font-mono text-ink tabular-nums" title={state.descriptor.owner}>
                        {shortenAddress(state.descriptor.owner, 7, 5)}
                      </dd>
                    </div>
                  </dl>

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

              {/* Simulation Failed body */}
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

              {/* Signing body */}
              {state.phase === "signing" && (
                <div className="space-y-4">
                  <p className="text-[14px] text-ink-2">
                    {isWalletAction || isRouteAction ? (
                      "Approve this transaction in your Stellar wallet."
                    ) : (
                      <>
                        Approve the <code className="font-mono text-[12.5px] text-ink">owner_call</code>{" "}
                        transaction in your Stellar wallet.
                      </>
                    )}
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

              {/* Submitting body */}
              {state.phase === "submitting" && (
                <div className="space-y-4">
                  <p className="text-[14px] text-ink-2">
                    Signed envelope broadcast. Waiting for ledger confirmation.
                  </p>
                  <div className="border border-hairline bg-paper px-4 py-3 font-mono text-[11.5px] text-muted">
                    Polling transaction status; do not resubmit while pending.
                  </div>
                </div>
              )}

              {/* Terminal Failed OR Uncertain (Timeout / Submission-Unknown) */}
              {state.phase === "failed" && (
                <div className="space-y-4">
                  <div className="border border-ochre-text/45 bg-warn-fill/55 p-4 space-y-2.5">
                    <WaxSeal
                      label={state.uncertain ? "Check hash" : state.stage === "sign" ? "Not signed" : state.reason}
                      tone="ochre"
                      size="sm"
                    />
                    <p className="text-[13.5px] leading-relaxed text-ink">
                      {state.uncertain
                        ? "Confirmation timed out or could not be verified. The transaction may still land on-chain. Check this hash before retrying."
                        : state.message}
                    </p>
                  </div>

                  {state.hash && (() => {
                    const hashValue = state.hash;
                    return (
                      <div className="flex items-center justify-between gap-3 border border-hairline bg-paper px-4 py-3 font-mono text-[12px] tabular-nums">
                        <span className="text-ink">{shortenHash(hashValue, 10, 8)}</span>
                        <button
                          type="button"
                          onClick={() => void copyHash(hashValue)}
                          aria-label="Copy transaction hash"
                          className="-my-3 inline-flex min-h-11 min-w-11 items-center justify-end gap-1.5 text-[11px] uppercase tracking-[0.07em] text-muted hover:text-ink cursor-pointer"
                        >
                          {copiedHash ? <CheckIcon size={12} className="text-ok" /> : <CopyIcon size={12} />}
                          <span>{copiedHash ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button variant="primary" size="md" onClick={onCancel}>
                      Close
                    </Button>
                    {state.hash && (
                      <Button
                        variant="secondary"
                        size="md"
                        href={txExplorerUrl(state.hash)}
                        external
                      >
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
