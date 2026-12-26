"use client";

import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../../lib/cn";
import {
  canRemoveGuardianRule,
  canUnlockGuardianStep2,
  classifyGuardianPayment,
  computeChainCountdown,
  deriveQueuedPaymentStatus,
  formatDelayDuration,
  formatFingerprintShort,
  formatUtcTimestamp,
  guardianFileSlug,
  resolveQueueDisplayState,
  wipeGuardianKey,
} from "../../../lib/data/safeguards/logic";
import type {
  Guardian,
  GuardianKey,
  GuardianKeyImportFailure,
  QueuedPayment,
  TimedStatus,
} from "../../../lib/data/safeguards/types";
import { accountExplorerUrl, contractExplorerUrl } from "../../../lib/explorer";
import { formatUsdc, parseUnits, shortenAddress } from "../../../lib/format";
import { RegistrationFrame, WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";

const THRESHOLD_PRESETS = ["1000", "5000", "25000"] as const;
const DELAY_OPTIONS: ReadonlyArray<{ label: string; seconds: number }> = [
  { label: "15 minutes", seconds: 900 },
  { label: "1 hour", seconds: 3_600 },
  { label: "6 hours", seconds: 21_600 },
  { label: "24 hours", seconds: 86_400 },
];

export interface GuardianSectionProps {
  walletConnected: boolean;
  canExecuteLive: boolean;
  accountAddress: string | null;
  hasOpenLoan: boolean;
  activeLoanLoading?: boolean;
  activeLoanError?: string | null;
  guardian: Guardian | null;
  guardianLoading?: boolean;
  guardianError?: string | null;
  queue: ReadonlyArray<QueuedPayment>;
  queueLoading?: boolean;
  queueError?: string | null;
  onRetryReads?: () => void;
  onConnectWallet: () => void;
  onCreateKey: () => Promise<GuardianKey>;
  onExportKey: (key: GuardianKey) => Promise<string>;
  onImportKey: (text: string) => Promise<GuardianKey | GuardianKeyImportFailure>;
  onSetGuardian: (input: {
    publicKey: Uint8Array;
    threshold: string;
    delaySeconds: number;
    fingerprint: string;
  }) => Promise<void>;
  onClearGuardian: () => Promise<void>;
  onQueuePayment: (input: {
    to: string;
    amount: string;
    waitsInQueue: boolean;
    delaySeconds: number;
  }) => Promise<void>;
  onCancelPayment: (input: {
    id: string;
    amountDisplay: string;
    guardianKey: GuardianKey;
  }) => Promise<void>;
  onExecutePayment: (input: {
    id: string;
    amountDisplay: string;
    recipient: string;
  }) => Promise<void>;
  /** Optional initial step state for visual inspection harnesses. */
  initialStepState?: {
    generatedFingerprint?: string;
    downloaded?: boolean;
  };
  /** Optional deterministic unix timestamp in seconds for countdown rendering. */
  nowUnixOverride?: number;
}

function recipientExplorerUrl(address: string): string {
  return address.startsWith("C") ? contractExplorerUrl(address) : accountExplorerUrl(address);
}

function queueStatusBadge(status: TimedStatus): {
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

/**
 * Section 3: Guardian (real Oriel account feature).
 * Three guided steps for a non-technical user, with explicit limits placed right beside the
 * feature. Secret guardian keys are created in-browser, never logged or stored in web storage,
 * and wiped from memory immediately after use.
 */
export function GuardianSection({
  walletConnected,
  canExecuteLive,
  accountAddress,
  hasOpenLoan,
  activeLoanLoading = false,
  activeLoanError = null,
  guardian,
  guardianLoading = false,
  guardianError = null,
  queue,
  queueLoading = false,
  queueError = null,
  onRetryReads,
  onConnectWallet,
  onCreateKey,
  onExportKey,
  onImportKey,
  onSetGuardian,
  onClearGuardian,
  onQueuePayment,
  onCancelPayment,
  onExecutePayment,
  initialStepState,
  nowUnixOverride,
}: GuardianSectionProps) {
  const [nowUnix, setNowUnix] = useState<number>(
    () => nowUnixOverride ?? Math.floor(Date.now() / 1000),
  );

  // Step 1 in-memory key reference (never stored in localStorage/sessionStorage or logged)
  const keyMaterialRef = useRef<GuardianKey | null>(null);
  const [generatedFingerprint, setGeneratedFingerprint] = useState<string | null>(
    initialStepState?.generatedFingerprint ?? null,
  );
  const [hasDownloadedKey, setHasDownloadedKey] = useState<boolean>(
    initialStepState?.downloaded ?? false,
  );
  const [downloadedFileName, setDownloadedFileName] = useState<string | null>(
    initialStepState?.downloaded && initialStepState.generatedFingerprint
      ? `oriel-guardian-${guardianFileSlug(initialStepState.generatedFingerprint)}.json`
      : null,
  );
  const [creatingKey, setCreatingKey] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Step 2 threshold + delay
  const [thresholdInput, setThresholdInput] = useState("5000");
  const [delaySeconds, setDelaySeconds] = useState<number>(3_600);

  // Step 3 send USDC + cancel file input
  const [recipientInput, setRecipientInput] = useState("");
  const [sendAmountInput, setSendAmountInput] = useState("10000");
  const [cancelTarget, setCancelTarget] = useState<{ id: string; amountDisplay: string } | null>(
    null,
  );
  const [cancelError, setCancelError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Wipe in-memory secret key on unmount
  useEffect(() => {
    return () => {
      wipeGuardianKey(keyMaterialRef.current);
      keyMaterialRef.current = null;
    };
  }, []);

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

  const readsUncertain = Boolean(
    guardianLoading ||
      guardianError ||
      queueLoading ||
      queueError ||
      activeLoanLoading ||
      activeLoanError,
  );

  const queueDisplayState = resolveQueueDisplayState({
    loading: queueLoading,
    error: queueError,
    count: queue.length,
  });

  const hasPendingQueue = useMemo(
    () =>
      queue.some((item) => {
        const eff = deriveQueuedPaymentStatus(item, nowUnix);
        return eff === "waiting" || eff === "ready";
      }),
    [queue, nowUnix],
  );

  const step2Gate = useMemo(
    () =>
      canUnlockGuardianStep2({
        hasGeneratedKey: Boolean(generatedFingerprint),
        hasDownloadedKey,
        hasOpenLoan,
        hasPendingQueue,
        readsUncertain,
      }),
    [generatedFingerprint, hasDownloadedKey, hasOpenLoan, hasPendingQueue, readsUncertain],
  );

  const parsedThreshold = useMemo(() => parseUnits(thresholdInput, 7), [thresholdInput]);
  const thresholdValid = parsedThreshold !== null && parsedThreshold > 0n;

  const parsedSendAmount = useMemo(() => parseUnits(sendAmountInput, 7), [sendAmountInput]);
  const sendAmountValid = parsedSendAmount !== null && parsedSendAmount > 0n;
  const recipientTrimmed = recipientInput.trim();
  const recipientValid =
    recipientTrimmed.length === 56 &&
    (recipientTrimmed.startsWith("G") || recipientTrimmed.startsWith("C"));

  const guardianActive = Boolean(guardian?.enabled);
  const activeThreshold = guardian?.enabled ? guardian.threshold : 0n;
  const activeDelay = guardian?.enabled ? guardian.delaySeconds : 3_600;

  const paymentClassification = useMemo(() => {
    if (!guardianActive || parsedSendAmount === null) return null;
    return classifyGuardianPayment(parsedSendAmount, activeThreshold);
  }, [guardianActive, parsedSendAmount, activeThreshold]);

  const handleCreateKey = async () => {
    setStep1Error(null);
    setCreatingKey(true);
    try {
      // Wipe any prior key before replacing
      wipeGuardianKey(keyMaterialRef.current);
      keyMaterialRef.current = null;

      const created = await onCreateKey();
      keyMaterialRef.current = created;
      setGeneratedFingerprint(created.fingerprint);
      setHasDownloadedKey(false);
      setDownloadedFileName(null);
    } catch {
      setStep1Error("Could not generate a guardian key in this browser.");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleDownloadKey = async () => {
    const material = keyMaterialRef.current;
    if (!material) return;
    setStep1Error(null);

    try {
      const jsonText = await onExportKey(material);
      const blob = new Blob([jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const fileName = `oriel-guardian-${guardianFileSlug(material.fingerprint)}.json`;
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      setHasDownloadedKey(true);
      setDownloadedFileName(fileName);
    } catch {
      setStep1Error("Download failed. Allow file downloads in your browser and try again.");
    }
  };

  const handleDiscardKey = () => {
    wipeGuardianKey(keyMaterialRef.current);
    keyMaterialRef.current = null;
    setGeneratedFingerprint(null);
    setHasDownloadedKey(false);
    setDownloadedFileName(null);
    setStep1Error(null);
  };

  const handleSubmitSetGuardian = async () => {
    const material = keyMaterialRef.current;
    if (!step2Gate.unlocked || !thresholdValid || !material) return;

    // Copy public key only, then immediately wipe the secret key bytes from memory.
    const publicKeyCopy = new Uint8Array(material.publicKey);
    const fingerprint = material.fingerprint;
    wipeGuardianKey(material);
    keyMaterialRef.current = null;

    await onSetGuardian({
      publicKey: publicKeyCopy,
      threshold: thresholdInput.replaceAll(",", "").trim(),
      delaySeconds,
      fingerprint,
    });
  };

  const handleSubmitQueuePayment = async () => {
    if (!guardianActive || !sendAmountValid || !recipientValid || !paymentClassification) return;
    await onQueuePayment({
      to: recipientTrimmed,
      amount: sendAmountInput.replaceAll(",", "").trim(),
      waitsInQueue: paymentClassification.waitsInQueue,
      delaySeconds: activeDelay,
    });
  };

  const handleTriggerCancelFile = (item: QueuedPayment) => {
    setCancelError(null);
    setCancelTarget({ id: item.id, amountDisplay: formatUsdc(item.amount, 2) });
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleCancelFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset file input immediately so the browser drops the file handle
    event.target.value = "";
    if (!file || !cancelTarget) return;

    setCancelError(null);
    try {
      const text = await file.text();
      const imported = await onImportKey(text);
      if ("kind" in imported) {
        setCancelError(imported.message);
        return;
      }

      if (
        guardian?.enabled &&
        guardian.keyFingerprint &&
        imported.fingerprint !== guardian.keyFingerprint
      ) {
        wipeGuardianKey(imported);
        setCancelError(
          `Key file fingerprint (${formatFingerprintShort(imported.fingerprint)}) does not match the active Guardian (${formatFingerprintShort(guardian.keyFingerprint)}).`,
        );
        return;
      }

      try {
        await onCancelPayment({
          id: cancelTarget.id,
          amountDisplay: cancelTarget.amountDisplay,
          guardianKey: imported,
        });
      } finally {
        wipeGuardianKey(imported);
      }
    } catch {
      setCancelError("Could not read the selected guardian key file.");
    } finally {
      setCancelTarget(null);
    }
  };

  const removeGate = canRemoveGuardianRule({
    guardianActive,
    hasOpenLoan,
    hasPendingQueue,
    canExecuteLive,
    readsUncertain,
  });

  return (
    <section id="guardian" aria-labelledby="guardian-heading">
      <RegistrationFrame surface="vellum" tickTone="ink" padded={false} className="overflow-hidden">
        {/* Header Band */}
        <div className="p-5 sm:p-7 border-b border-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[66ch]">
            <span className="font-mono-label text-muted">Guardian: large payments wait first</span>
            <h2
              id="guardian-heading"
              className="font-display text-[clamp(26px,2.8vw,34px)] leading-[1.06] text-ink"
            >
              Hold large USDC transfers before they leave your account.
            </h2>
            <p className="text-[14px] leading-relaxed text-ink-2">
              A separate post-quantum guardian key can cancel any large outgoing USDC transfer
              before its waiting period ends.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {guardianLoading ? (
              <ValueSkeleton className="h-7 w-28" />
            ) : guardian?.enabled ? (
              <WaxSeal
                label="Guardian active"
                code={formatFingerprintShort(guardian.keyFingerprint)}
                tone="ok"
                size="sm"
              />
            ) : (
              <WaxSeal label="Not configured" tone="sim" size="sm" />
            )}
          </div>
        </div>

        {/* Main 2-column architectural split: 3 steps left, plain-word Limits right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
          {/* LEFT: 3-STEP FEATURE FLOW */}
          <div className="lg:col-span-8 divide-y divide-hairline">
            {(guardianError || activeLoanError) && (
              <div className="p-5 sm:p-6 space-y-3">
                {guardianError && (
                  <ReadErrorStrip message={guardianError} onRetry={() => onRetryReads?.()} />
                )}
                {activeLoanError && (
                  <ReadErrorStrip message={activeLoanError} onRetry={() => onRetryReads?.()} />
                )}
              </div>
            )}

            {/* Active loan explanation (no dead button!) */}
            {hasOpenLoan && (
              <div className="p-5 sm:p-6 bg-paper flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <WaxSeal
                    label="Loan open"
                    code="AccountLocked #101"
                    tone="ochre"
                    size="sm"
                  />
                  <p className="text-[14px] leading-relaxed text-ink">
                    The Guardian must be set or removed before borrowing. Repay and close your open
                    loan first to change this rule.
                  </p>
                </div>
                <Button variant="secondary" size="sm" href="/app" className="shrink-0">
                  Go to Vault
                  <ArrowRightIcon size={12} />
                </Button>
              </div>
            )}

            {/* Disconnected wallet prompt (no dead button!) */}
            {!walletConnected && !hasOpenLoan && (
              <div className="p-5 sm:p-6 bg-paper flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="font-mono-label text-muted">Wallet needed to save on-chain</span>
                  <p className="text-[13.5px] leading-relaxed text-ink-2">
                    You can create and download your guardian key file right now. Connect a Stellar
                    wallet on testnet to save Step 2 and queue payments in Step 3.
                  </p>
                </div>
                <Button variant="primary" size="sm" onClick={onConnectWallet} className="shrink-0">
                  Connect wallet
                </Button>
              </div>
            )}

            {/* Active Guardian summary bar when enabled */}
            {guardian?.enabled && (
              <div className="p-5 sm:p-6 bg-paper space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono-label text-ok">Active Guardian rule</span>
                  {removeGate.allowed ? (
                    <Button variant="secondary" size="sm" onClick={() => void onClearGuardian()}>
                      Remove Guardian
                    </Button>
                  ) : (
                    <span className="font-mono text-[11px] text-muted">{removeGate.reason}</span>
                  )}
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-hairline font-mono text-[12px] tabular-nums">
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.08em] text-muted">
                      Waiting threshold
                    </dt>
                    <dd className="mt-0.5 text-ink font-medium">
                      {formatUsdc(guardian.threshold, 2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.08em] text-muted">
                      Waiting period
                    </dt>
                    <dd className="mt-0.5 text-ink font-medium">
                      {formatDelayDuration(guardian.delaySeconds)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.08em] text-muted">
                      Key fingerprint
                    </dt>
                    <dd className="mt-0.5 text-ink font-medium" title={guardian.keyFingerprint}>
                      {formatFingerprintShort(guardian.keyFingerprint)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* STEP 1: CREATE GUARDIAN KEY */}
            <div className="p-5 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-label text-muted">Step 1 of 3</span>
                {hasDownloadedKey && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-ok">
                    <CheckIcon size={12} />
                    <span>Key downloaded</span>
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <h3 className="font-display text-[23px] leading-snug text-ink">
                  Create a guardian key
                </h3>
                <p className="text-[14px] leading-relaxed text-ink-2">
                  Give this file to someone you trust, or keep it on another device.
                </p>
              </div>

              {hasOpenLoan && !guardianActive ? (
                <p className="font-mono text-[11.5px] text-muted">
                  Key setup opens once your active loan is closed.
                </p>
              ) : (
                <div className="space-y-3">
                  {!generatedFingerprint ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        variant="primary"
                        size="md"
                        loading={creatingKey}
                        onClick={() => void handleCreateKey()}
                      >
                        Create guardian key
                      </Button>
                      <span className="font-mono text-[11px] text-muted">
                        Made in this browser. Never sent to a server.
                      </span>
                    </div>
                  ) : (
                    <div className="border border-hairline bg-paper p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px]">
                        <span className="text-muted uppercase tracking-[0.07em]">
                          Key fingerprint
                        </span>
                        <span className="font-medium text-ink tabular-nums" title={generatedFingerprint}>
                          {formatFingerprintShort(generatedFingerprint)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <Button
                          variant={hasDownloadedKey ? "secondary" : "primary"}
                          size="md"
                          onClick={() => void handleDownloadKey()}
                        >
                          {hasDownloadedKey ? "Download copy again" : "Download key file"}
                        </Button>
                        <Button variant="quiet" size="sm" onClick={handleDiscardKey}>
                          Start over
                        </Button>
                      </div>

                      {hasDownloadedKey ? (
                        <p className="font-mono text-[11px] text-ok">
                          Saved {downloadedFileName ?? "key file"}. Step 2 is now open.
                        </p>
                      ) : (
                        <p className="font-mono text-[11px] text-ochre-text">
                          Download the key file to unlock Step 2. Secret bytes are never shown or
                          stored in this browser.
                        </p>
                      )}
                    </div>
                  )}

                  {step1Error && (
                    <p role="alert" className="font-mono text-[11.5px] text-oxblood">
                      {step1Error}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* STEP 2: THRESHOLD + DELAY (STRICTLY CLOSED UNTIL DOWNLOADED) */}
            <div className="p-5 sm:p-7 space-y-4" data-testid="guardian-step-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-label text-muted">Step 2 of 3</span>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted">
                  {step2Gate.unlocked ? "Open . 1 wallet signature" : "Closed until Step 1 download"}
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="font-display text-[23px] leading-snug text-ink">
                  Choose the limit and waiting period
                </h3>
                <p className="text-[14px] leading-relaxed text-ink-2">
                  Pick the USDC amount from which payments must wait, and for how long. One
                  signature saves the rule.
                </p>
              </div>

              {!step2Gate.unlocked ? (
                <div className="border border-hairline bg-paper px-4 py-3.5 font-mono text-[11.5px] text-muted">
                  {step2Gate.reason}
                </div>
              ) : (
                <div className="space-y-5 pt-1">
                  {/* Threshold input */}
                  <div className="space-y-2">
                    <label
                      htmlFor="guardian-threshold-input"
                      className="block font-mono-label text-muted"
                    >
                      Waiting threshold (test USDC)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="guardian-threshold-input"
                        type="text"
                        inputMode="decimal"
                        value={thresholdInput}
                        onChange={(e) => setThresholdInput(e.target.value)}
                        className="h-11 w-full sm:w-52 border border-hairline bg-paper px-3.5 font-mono text-[15px] text-ink tabular-nums focus:border-ink"
                        placeholder="5000"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {THRESHOLD_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setThresholdInput(preset)}
                            className={cn(
                              "min-h-11 rounded-full border px-3 font-mono text-[11px] uppercase tracking-[0.06em] tabular-nums transition-colors cursor-pointer",
                              thresholdInput.replaceAll(",", "").trim() === preset
                                ? "border-ink bg-ink text-bone"
                                : "border-hairline bg-vellum text-ink-2 hover:border-ink hover:text-ink",
                            )}
                          >
                            ${Number(preset).toLocaleString("en-US")}
                          </button>
                        ))}
                      </div>
                    </div>
                    {!thresholdValid && (
                      <p className="font-mono text-[11px] text-oxblood">
                        Enter a positive USDC threshold.
                      </p>
                    )}
                  </div>

                  {/* Delay choice */}
                  <div className="space-y-2">
                    <span className="block font-mono-label text-muted">Waiting period</span>
                    <fieldset className="m-0 p-0 border-0 min-w-0">
                      <legend className="sr-only">Guardian waiting period</legend>
                      <div className="grid grid-cols-2 sm:grid-cols-4 overflow-hidden border border-hairline divide-y sm:divide-y-0 sm:divide-x divide-hairline bg-paper [&>button]:-outline-offset-4">
                        {DELAY_OPTIONS.map((opt) => {
                          const selected = delaySeconds === opt.seconds;
                          return (
                            <button
                              key={opt.seconds}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setDelaySeconds(opt.seconds)}
                              className={cn(
                                "min-h-11 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors cursor-pointer",
                                selected
                                  ? "bg-ink text-bone"
                                  : "bg-vellum text-ink-2 hover:bg-paper-2/70 hover:text-ink",
                              )}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  </div>

                  {/* Confirm row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
                    <p className="text-[13px] text-ink-2">
                      Payments of{" "}
                      <span className="font-mono font-medium text-ink tabular-nums">
                        {thresholdValid ? `${thresholdInput} USDC` : "..."}
                      </span>{" "}
                      or more wait{" "}
                      <span className="font-mono font-medium text-ink">
                        {formatDelayDuration(delaySeconds)}
                      </span>
                      .
                    </p>

                    {canExecuteLive ? (
                      <Button
                        variant="primary"
                        size="md"
                        disabled={!thresholdValid || (!keyMaterialRef.current && !initialStepState?.downloaded)}
                        onClick={() => void handleSubmitSetGuardian()}
                      >
                        Set Guardian
                      </Button>
                    ) : (
                      <Button variant="primary" size="md" onClick={onConnectWallet}>
                        Connect wallet to save
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* STEP 3: SEND USDC & QUEUED PAYMENTS */}
            <div className="p-5 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-label text-muted">Step 3 of 3</span>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted tabular-nums">
                  {queueDisplayState === "loading"
                    ? "Checking queue..."
                    : queueDisplayState === "error"
                      ? "Queue status unavailable"
                      : `${queue.length} ${queue.length === 1 ? "queued item" : "queued items"}`}
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="font-display text-[23px] leading-snug text-ink">
                  Send USDC and cancel with guardian key
                </h3>
                <p className="text-[14px] leading-relaxed text-ink-2">
                  While the Guardian is active, outgoing USDC moves through the queue. Load your
                  guardian key file to cancel any waiting payment before its countdown finishes.
                </p>
              </div>

              {/* Hidden local file input for guardian cancellation */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label="Load guardian key file to cancel payment"
                onChange={(e) => void handleCancelFileSelected(e)}
              />

              {/* Send USDC form when Guardian is active */}
              {guardianActive ? (
                <div className="border border-hairline bg-paper p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-7 space-y-1.5">
                      <label
                        htmlFor="guardian-recipient-input"
                        className="block font-mono-label text-muted"
                      >
                        Recipient address
                      </label>
                      <input
                        id="guardian-recipient-input"
                        type="text"
                        value={recipientInput}
                        onChange={(e) => setRecipientInput(e.target.value)}
                        placeholder="G... or C... Stellar address"
                        className="h-11 w-full border border-hairline bg-vellum px-3 font-mono text-[12.5px] text-ink focus:border-ink"
                      />
                    </div>
                    <div className="sm:col-span-5 space-y-1.5">
                      <label
                        htmlFor="guardian-amount-input"
                        className="block font-mono-label text-muted"
                      >
                        Amount (test USDC)
                      </label>
                      <input
                        id="guardian-amount-input"
                        type="text"
                        inputMode="decimal"
                        value={sendAmountInput}
                        onChange={(e) => setSendAmountInput(e.target.value)}
                        placeholder="10000"
                        className="h-11 w-full border border-hairline bg-vellum px-3 font-mono text-[14px] text-ink tabular-nums focus:border-ink"
                      />
                    </div>
                  </div>

                  {paymentClassification && (
                    <p
                      className={cn(
                        "font-mono text-[11.5px]",
                        paymentClassification.waitsInQueue ? "text-ochre-text" : "text-muted",
                      )}
                    >
                      {paymentClassification.explanation}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
                    <span className="font-mono text-[11px] text-muted">
                      {!recipientValid
                        ? "Enter a 56-character G... or C... Stellar recipient address."
                        : accountAddress
                          ? `From Oriel account ${shortenAddress(accountAddress, 6, 4)}`
                          : "Ready to queue from your Oriel account"}
                    </span>
                    {canExecuteLive ? (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!recipientValid || !sendAmountValid}
                        onClick={() => void handleSubmitQueuePayment()}
                      >
                        {paymentClassification?.waitsInQueue
                          ? "Queue USDC payment"
                          : "Create immediate payment"}
                      </Button>
                    ) : (
                      <Button variant="primary" size="sm" onClick={onConnectWallet}>
                        Connect wallet
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="border border-hairline bg-paper px-4 py-3.5 font-mono text-[11.5px] text-muted">
                  Complete Steps 1 and 2 to activate the Guardian before queuing outgoing USDC.
                </div>
              )}

              {cancelError && (
                <div role="alert" className="border border-oxblood/40 bg-paper px-4 py-3 font-mono text-[11.5px] text-oxblood">
                  {cancelError}
                </div>
              )}

              {/* Queued Payments Ledger */}
              <div className="space-y-2.5">
                <span className="block font-mono-label text-muted">Payment queue</span>

                {queueDisplayState === "loading" ? (
                  <ValueSkeleton className="h-12 w-full" />
                ) : queueDisplayState === "error" && queueError ? (
                  <ReadErrorStrip message={queueError} onRetry={() => onRetryReads?.()} />
                ) : queueDisplayState === "empty" ? (
                  <p className="border border-hairline bg-paper px-4 py-3.5 text-[13.5px] text-muted">
                    No USDC payments in the queue.
                  </p>
                ) : (
                  <div className="divide-y divide-hairline border-y border-hairline">
                    {queue.map((item) => {
                      const status = deriveQueuedPaymentStatus(item, nowUnix);
                      const badge = queueStatusBadge(status);
                      const countdown = computeChainCountdown(item.executeAfter, nowUnix);
                      const amountDisplay = formatUsdc(item.amount, 2);

                      return (
                        <div
                          key={item.id}
                          data-testid={`guardian-queue-item-${item.id}`}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted tabular-nums">
                                PAYMENT #{item.id}
                              </span>
                              <WaxSeal label={badge.label} tone={badge.tone} size="sm" />
                            </div>
                            <p className="font-display-num text-[24px] leading-tight text-ink">
                              {amountDisplay}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted tabular-nums">
                              <a
                                href={recipientExplorerUrl(item.recipient)}
                                target="_blank"
                                rel="noreferrer noopener"
                                className="inline-flex items-center gap-1 text-ink-2 underline underline-offset-4 hover:text-ink"
                              >
                                <span>To {shortenAddress(item.recipient, 6, 4)}</span>
                                <ArrowUpRightIcon size={11} />
                              </a>
                              <span>Unlocks {formatUtcTimestamp(item.executeAfter)}</span>
                            </div>
                          </div>

                          <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                            {status === "waiting" && (
                              <>
                                <span
                                  data-testid={`guardian-countdown-${item.id}`}
                                  className="font-mono text-[18px] font-medium text-ink tabular-nums"
                                >
                                  {countdown.formatted}
                                </span>
                                {canExecuteLive ? (
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    onClick={() => handleTriggerCancelFile(item)}
                                  >
                                    Cancel with guardian key
                                  </Button>
                                ) : (
                                  <Button variant="secondary" size="sm" onClick={onConnectWallet}>
                                    Connect wallet to cancel
                                  </Button>
                                )}
                              </>
                            )}

                            {status === "ready" && (
                              <>
                                <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-ok">
                                  Delay ended
                                </span>
                                {canExecuteLive ? (
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={() =>
                                      void onExecutePayment({
                                        id: item.id,
                                        amountDisplay,
                                        recipient: item.recipient,
                                      })
                                    }
                                  >
                                    Execute payment
                                  </Button>
                                ) : (
                                  <Button variant="secondary" size="sm" onClick={onConnectWallet}>
                                    Connect wallet to execute
                                  </Button>
                                )}
                              </>
                            )}

                            {status === "executed" && (
                              <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-ink-2">
                                Released to recipient
                              </span>
                            )}

                            {status === "cancelled" && (
                              <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-sim">
                                Stopped by guardian key
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: EXPLICIT LIMITS IN PLAIN WORDS (ALWAYS VISIBLE BESIDE THE FEATURE) */}
          <aside
            aria-label="Guardian limits"
            className="lg:col-span-4 bg-paper p-5 sm:p-7 space-y-5"
          >
            <div className="space-y-1">
              <span className="font-mono-label text-muted">What this does not cover</span>
              <h3 className="font-display text-[24px] leading-snug text-ink">
                Limits in plain words
              </h3>
            </div>

            <ul className="divide-y divide-hairline border-y border-hairline text-[13.5px] leading-relaxed text-ink-2">
              <li className="py-3.5 space-y-1">
                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ink">
                  Small payments do not wait
                </span>
                <p>
                  Only an amount at or above your threshold waits. Splitting a transfer into smaller
                  payments below the limit avoids the wait.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ink">
                  USDC only, not fund shares
                </span>
                <p>
                  The Guardian governs outgoing USDC transfers. It does not lock or delay unpledged
                  fund shares.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ink">
                  Owner can remove it when idle
                </span>
                <p>
                  When no loan is open and no payment is queued, your owner wallet can remove the
                  Guardian right away without the guardian key.
                </p>
              </li>
              <li className="py-3.5 space-y-1">
                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ink">
                  Browser-only key handling
                </span>
                <p>
                  Your guardian key file is generated locally, never saved to browser storage, never
                  sent to any server, and wiped from memory after signing a cancellation.
                </p>
              </li>
            </ul>
          </aside>
        </div>
      </RegistrationFrame>
    </section>
  );
}
