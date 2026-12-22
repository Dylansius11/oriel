"use client";

import { useEffect, useState } from "react";
import { cn } from "../../../lib/cn";
import {
  computeChainCountdown,
  decodeClawbackRefusal,
  deriveClawbackStatus,
  formatDelayDuration,
  formatUtcTimestamp,
} from "../../../lib/data/safeguards/logic";
import { CLAWBACK_RECORDED } from "../../../lib/data/safeguards/receipts";
import type {
  ClawbackClock,
  ClawbackSimulateResult,
  ClockAction,
  TimedStatus,
} from "../../../lib/data/safeguards/types";
import {
  accountExplorerUrl,
  contractExplorerUrl,
  ledgerExplorerUrl,
} from "../../../lib/explorer";
import { formatUnits, shortenAddress } from "../../../lib/format";
import { RegistrationFrame, SerialStamp, WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowUpRightIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";

export interface ClawbackClockSectionProps {
  data: ClawbackClock | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSimulateExecute: (actionId: string) => Promise<ClawbackSimulateResult>;
  /** Optional initial simulation outputs keyed by actionId (used in tests / visual review). */
  initialSimulations?: Record<string, ClawbackSimulateResult>;
  /** Optional deterministic unix timestamp in seconds (defaults to live wall clock). */
  nowUnixOverride?: number;
}

function targetExplorerUrl(address: string): string {
  return address.startsWith("C") ? contractExplorerUrl(address) : accountExplorerUrl(address);
}

function statusMeta(status: TimedStatus): {
  label: string;
  tone: "ochre" | "ok" | "ink" | "sim";
} {
  switch (status) {
    case "waiting":
      return { label: "Waiting", tone: "ochre" };
    case "ready":
      return { label: "Ready", tone: "ok" };
    case "executed":
      return { label: "Executed", tone: "ink" };
    case "cancelled":
      return { label: "Cancelled", tone: "sim" };
  }
}

function formatActionSummary(action: ClockAction): string {
  if (action.kind === "Clawback") {
    return `Clawback ${formatUnits(action.amount, { decimals: 7, maxFractionDigits: 2 })} demo tokens`;
  }
  return action.kind;
}

/**
 * Section 2: Clawback Clock (issuer-gate).
 * Displays announced issuer actions with real countdowns computed strictly from executeAfter,
 * and allows read-only simulation of early execution to see the live #701 refusal.
 */
export function ClawbackClockSection({
  data,
  loading = false,
  error = null,
  onRetry,
  onSimulateExecute,
  initialSimulations,
  nowUnixOverride,
}: ClawbackClockSectionProps) {
  const [nowUnix, setNowUnix] = useState<number>(
    () => nowUnixOverride ?? Math.floor(Date.now() / 1000),
  );
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [simulations, setSimulations] = useState<Record<string, ClawbackSimulateResult>>(
    () => initialSimulations ?? {},
  );

  useEffect(() => {
    if (nowUnixOverride !== undefined) {
      setNowUnix(nowUnixOverride);
      return;
    }
    const tick = window.setInterval(() => {
      setNowUnix(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(tick);
  }, [nowUnixOverride]);

  const handleTryExecuteNow = async (actionId: string) => {
    if (simulatingId) return;
    setSimulatingId(actionId);
    try {
      const result = await onSimulateExecute(actionId);
      setSimulations((prev) => ({ ...prev, [actionId]: result }));
    } finally {
      setSimulatingId(null);
    }
  };

  const delaySeconds = data?.delaySeconds ?? CLAWBACK_RECORDED.delaySecs;
  const tokenAddress = data?.tokenAddress ?? CLAWBACK_RECORDED.demoTokenSac;
  const actions = data?.actions ?? [];
  const hasWaitingAction = actions.some((a) => deriveClawbackStatus(a, nowUnix) === "waiting");

  return (
    <section id="clawback-clock" aria-labelledby="clawback-heading">
      <RegistrationFrame surface="vellum" tickTone="ink" padded={false} className="overflow-hidden">
        {/* Header band */}
        <div className="p-5 sm:p-7 border-b border-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[66ch]">
            <span className="font-mono-label text-muted">02 . CLAWBACK CLOCK (ISSUER-GATE)</span>
            <h2
              id="clawback-heading"
              className="font-display text-[clamp(26px,2.8vw,34px)] leading-[1.06] text-ink"
            >
              Announced issuer actions must wait {formatDelayDuration(delaySeconds)}.
            </h2>
            <p className="text-[14px] leading-relaxed text-ink-2">
              Every freeze, unfreeze, or clawback is posted on-chain with a reason first. Running it
              early is refused with <code className="font-mono text-[12.5px] text-ink">DelayNotElapsed #701</code>.
              Emergency bypass requires 2 of 3 committee signers plus a post-quantum ML-DSA-44 signature.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
            <a
              href={CLAWBACK_RECORDED.contractUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 border border-hairline bg-paper px-2.5 py-1.5 uppercase tracking-[0.07em] text-ink-2 hover:border-ink hover:text-ink transition-colors"
            >
              <span>Gate {shortenAddress(CLAWBACK_RECORDED.contractId, 5, 4)}</span>
              <ArrowUpRightIcon size={11} />
            </a>
            <a
              href={contractExplorerUrl(tokenAddress)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 border border-hairline bg-paper px-2.5 py-1.5 uppercase tracking-[0.07em] text-ink-2 hover:border-ink hover:text-ink transition-colors"
            >
              <span>Demo token {shortenAddress(tokenAddress, 5, 4)}</span>
              <ArrowUpRightIcon size={11} />
            </a>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-7 space-y-5">
          {loading ? (
            <div role="status" className="space-y-3" aria-label="Loading announced issuer actions">
              <ValueSkeleton className="h-12 w-full" />
              <ValueSkeleton className="h-12 w-full" />
            </div>
          ) : error ? (
            <ReadErrorStrip
              message={error}
              onRetry={() => onRetry?.()}
            />
          ) : actions.length === 0 ? (
            <div className="border border-hairline bg-paper p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="font-mono-label text-ok">CLEAR QUEUE</span>
                <p className="font-display text-[22px] leading-snug text-ink">
                  No issuer actions are announced right now.
                </p>
                <p className="text-[13.5px] text-ink-2">
                  Any new freeze, unfreeze, or clawback on the demo token will appear here with a
                  live {formatDelayDuration(delaySeconds)} countdown from the ledger timestamp.
                </p>
              </div>
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums shrink-0">
                Delay floor: {formatDelayDuration(delaySeconds)}
              </span>
            </div>
          ) : (
            <div className="divide-y divide-hairline border-y border-hairline">
              {actions.map((action) => {
                const status = deriveClawbackStatus(action, nowUnix);
                const meta = statusMeta(status);
                const countdown = computeChainCountdown(action.executeAfter, nowUnix);
                const sim = simulations[action.id];
                const decoded =
                  sim?.outcome === "refused" && sim.code !== undefined
                    ? decodeClawbackRefusal(sim.code, sim.name)
                    : null;

                return (
                  <article key={action.id} className="py-5 space-y-4">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Action & Target */}
                      <div className="lg:col-span-5 space-y-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted tabular-nums">
                            ACTION #{action.id}
                          </span>
                          <WaxSeal label={meta.label} tone={meta.tone} size="sm" />
                        </div>
                        <h3 className="font-display text-[22px] leading-snug text-ink">
                          {formatActionSummary(action)}
                        </h3>
                        <p className="text-[13.5px] leading-relaxed text-ink-2">
                          <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted mr-2">
                            Reason
                          </span>
                          {action.reason}
                        </p>
                      </div>

                      {/* Target & Timestamps */}
                      <dl className="lg:col-span-4 space-y-1.5 font-mono text-[11.5px] tabular-nums">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="uppercase tracking-[0.07em] text-muted">On account</dt>
                          <dd>
                            <a
                              href={targetExplorerUrl(action.target)}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="inline-flex items-center gap-1 text-ink underline underline-offset-4 hover:text-gilt-600"
                            >
                              <span>{shortenAddress(action.target, 6, 4)}</span>
                              <ArrowUpRightIcon size={11} />
                            </a>
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="uppercase tracking-[0.07em] text-muted">Announced</dt>
                          <dd className="text-ink-2">{formatUtcTimestamp(action.proposedAt)}</dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="uppercase tracking-[0.07em] text-muted">Earliest run</dt>
                          <dd className="text-ink-2">{formatUtcTimestamp(action.executeAfter)}</dd>
                        </div>
                      </dl>

                      {/* Countdown & Action Control */}
                      <div className="lg:col-span-3 flex flex-col items-start lg:items-end justify-between gap-3">
                        {status === "waiting" ? (
                          <>
                            <div className="lg:text-right">
                              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                                Time remaining
                              </span>
                              <span
                                data-testid={`clawback-countdown-${action.id}`}
                                className="mt-0.5 block font-mono text-[22px] font-medium text-ink tabular-nums"
                              >
                                {countdown.formatted}
                              </span>
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={simulatingId === action.id}
                              disabled={simulatingId !== null && simulatingId !== action.id}
                              onClick={() => void handleTryExecuteNow(action.id)}
                            >
                              Try to execute now
                            </Button>
                          </>
                        ) : status === "ready" ? (
                          <div className="lg:text-right space-y-1">
                            <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-ok">
                              Delay elapsed
                            </span>
                            <span className="block font-mono text-[18px] font-medium text-ink tabular-nums">
                              00:00:00
                            </span>
                            <p className="text-[12px] text-muted">Anyone can execute on-chain.</p>
                          </div>
                        ) : status === "executed" ? (
                          <div className="lg:text-right space-y-1">
                            <span className="block font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink">
                              Completed on-chain
                            </span>
                            <p className="text-[12px] text-muted">
                              Action ran after the waiting window.
                            </p>
                          </div>
                        ) : (
                          <div className="lg:text-right space-y-1">
                            <span className="block font-mono text-[10.5px] uppercase tracking-[0.08em] text-sim">
                              Cancelled by issuer
                            </span>
                            <p className="text-[12px] text-muted">
                              Withdrawn before execution.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Simulation answer panel (calm refusal proof, not a red alarm) */}
                    {sim && (
                      <div
                        aria-live="polite"
                        className={cn(
                          "border p-4 space-y-2",
                          sim.outcome === "refused"
                            ? "border-oxblood/35 bg-paper"
                            : sim.outcome === "ready"
                              ? "border-ok/35 bg-ok-fill/45"
                              : "border-ochre-text/40 bg-warn-fill/55",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {sim.outcome === "refused" && decoded ? (
                            <WaxSeal
                              label="Refused by contract"
                              code={`${decoded.name} #${decoded.code}`}
                              tone="oxblood"
                              size="sm"
                            />
                          ) : sim.outcome === "ready" ? (
                            <WaxSeal label="Simulation passed" tone="ok" size="sm" />
                          ) : (
                            <WaxSeal label="Simulation unavailable" tone="ochre" size="sm" />
                          )}

                          {sim.ledger !== undefined && (
                            <SerialStamp
                              serial="ISSUER-GATE"
                              ledger={sim.ledger}
                              href={ledgerExplorerUrl(sim.ledger)}
                            />
                          )}
                        </div>

                        <p className="text-[13.5px] leading-relaxed text-ink-2">
                          {decoded ? decoded.plainRule : sim.message}
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Recorded #701 refusal proof whenever no waiting action is currently active on-chain */}
          {!loading && !error && !hasWaitingAction && (
            <div className="border border-hairline bg-paper p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <WaxSeal
                    label="Recorded refusal"
                    code="DelayNotElapsed #701"
                    tone="oxblood"
                    size="sm"
                  />
                  <span className="font-mono text-[10.5px] text-muted tabular-nums">
                    Captured {CLAWBACK_RECORDED.capturedDate}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-ink-2">
                  No action is currently waiting on testnet. Earlier execution before the 24-hour
                  clock ended was refused with #701; the emergency bypass ran with{" "}
                  {CLAWBACK_RECORDED.committeeSignersCount} of 3 committee signers and a{" "}
                  {CLAWBACK_RECORDED.mlDsa44SignatureBytes}-byte ML-DSA-44 signature.
                </p>
              </div>
              <a
                href={CLAWBACK_RECORDED.emergencyExecuteUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-ink underline underline-offset-4 hover:text-gilt-600 shrink-0"
              >
                <span>Emergency tx</span>
                <ArrowUpRightIcon size={12} />
              </a>
            </div>
          )}

          {/* Required honesty line */}
          <p className="text-[12.5px] leading-relaxed text-muted border-t border-hairline pt-3.5">
            This is our demo issuer and a separate demo token, not the ORSH in your vault.
          </p>
        </div>
      </RegistrationFrame>
    </section>
  );
}
