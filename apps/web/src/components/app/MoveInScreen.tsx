"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "../../lib/cn";
import {
  formatAmount7Plain,
  formatGrantAmount,
  formatWaitSeconds,
  labelForOnboardStep,
  type MoveInDisplayPhase,
  type OnboardGrant,
  type OnboardStep,
} from "../../lib/data/wave1-logic";
import { accountExplorerUrl, contractExplorerUrl, txExplorerUrl } from "../../lib/explorer";
import { formatShares, formatUsdc, parseUnits, shortenAddress, shortenHash } from "../../lib/format";
import { MicroTextBorder, RegistrationFrame, SerialStamp, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CopyIcon } from "../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../ui/LiveDataPrimitives";
import { useToast } from "../ui/Toast";

export type MoveInPreviewMode =
  | "checking"
  | "fund"
  | "funding"
  | "sign-trustlines"
  | "move-in"
  | "landed"
  | "rejected"
  | "rate-limited"
  | "disabled"
  | "wrong-network"
  | "resumed";

export interface MoveInLandedReceipt {
  amountDisplay: string;
  hash: string;
  ledger: number;
}

export interface MoveInScreenProps {
  phase: MoveInDisplayPhase;
  ownerAddress: string;
  orielAddress: string | null;
  accountDeployed: boolean;
  walletShares: bigint | null;
  walletUsdc: bigint | null;
  accountShares: bigint | null;
  accountUsdc: bigint | null;
  balancesLoading: boolean;
  balancesError: boolean;
  grant?: OnboardGrant;
  resumed: boolean;
  skippedFundingBecauseWalletFunded: boolean;
  serverSteps: ReadonlyArray<OnboardStep>;
  fundingStageHint?: string | null;
  serverDisabledReason?: string | null;
  rateLimitSeconds: number;
  walletRejectedNotice?: string | null;
  onboardError?: string | null;
  landedReceipt: MoveInLandedReceipt | null;
  addingMoreMode: boolean;
  onGetTestFunds: () => void;
  onSignTrustlines: () => void;
  onMoveSharesIn: (amount: string) => void;
  onRecheckNetwork: () => void;
  onRetryReads: () => void;
  onContinueToVault: () => void;
  onBackToVault?: () => void;
}

const FUNDING_STEP_IDS: ReadonlyArray<string> = [
  "fund-wallet",
  "deploy-account",
  "authorize-account",
  "grant-account-usdc",
  "grant-wallet-assets",
];

function stepIndexForPhase(phase: MoveInDisplayPhase): 0 | 1 | 2 | 3 {
  if (phase === "fund" || phase === "funding" || phase === "rate-limited") return 0;
  if (phase === "sign-trustlines") return 1;
  if (phase === "move-in") return 2;
  if (phase === "landed" || phase === "done") return 3;
  return 0;
}

/**
 * Part B: Move in
 * One screen, one path driven by `next` from /api/onboard and live wallet/Oriel balances.
 * Makes the self-custody boundary visible: shares travel from "Your wallet" to "Your Oriel
 * account", both inside the same owner perimeter, with a single <600ms transit after landing.
 */
export function MoveInScreen({
  phase,
  ownerAddress,
  orielAddress,
  accountDeployed,
  walletShares,
  walletUsdc,
  accountShares,
  accountUsdc,
  balancesLoading,
  balancesError,
  grant,
  resumed,
  skippedFundingBecauseWalletFunded,
  serverSteps,
  fundingStageHint,
  serverDisabledReason,
  rateLimitSeconds,
  walletRejectedNotice,
  onboardError,
  landedReceipt,
  addingMoreMode,
  onGetTestFunds,
  onSignTrustlines,
  onMoveSharesIn,
  onRecheckNetwork,
  onRetryReads,
  onContinueToVault,
  onBackToVault,
}: MoveInScreenProps) {
  const { push } = useToast();
  const [amountInput, setAmountInput] = useState("");
  const [userEditedAmount, setUserEditedAmount] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState<"wallet" | "oriel" | "tx" | null>(null);

  const safeWalletShares = walletShares ?? 0n;
  const safeAccountShares = accountShares ?? 0n;

  // Prefill Move in amount with the full wallet test ORSH balance whenever wallet balance updates
  useEffect(() => {
    if (userEditedAmount) return;
    if (safeWalletShares > 0n) {
      setAmountInput(formatAmount7Plain(safeWalletShares));
    } else {
      setAmountInput("");
    }
  }, [safeWalletShares, userEditedAmount]);

  const parsedMoveAmount = useMemo(() => parseUnits(amountInput, 7), [amountInput]);
  const moveInvalidFormat = parsedMoveAmount === null;
  const moveAmountRaw = parsedMoveAmount ?? 0n;
  const exceedsWalletShares = moveAmountRaw > safeWalletShares;
  const canSubmitMoveIn =
    !moveInvalidFormat &&
    moveAmountRaw > 0n &&
    !exceedsWalletShares &&
    !balancesLoading;

  const activeStepIdx = stepIndexForPhase(phase);

  const copyValue = async (value: string, target: "wallet" | "oriel" | "tx") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      push({
        title:
          target === "wallet"
            ? "Wallet address copied"
            : target === "oriel"
              ? "Oriel address copied"
              : "Transaction hash copied",
        description:
          target === "tx" ? shortenHash(value, 8, 6) : shortenAddress(value, 8, 6),
        tone: "info",
      });
      window.setTimeout(() => setCopiedTarget(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const headline = (() => {
    switch (phase) {
      case "checking":
        return "Checking your self-custody setup";
      case "wrong-network":
        return "Switch your wallet to Stellar Testnet";
      case "server-disabled":
        return "Test fund setup is currently paused";
      case "rate-limited":
        return "Wait a moment before requesting test funds";
      case "funding":
        return "Preparing your Oriel account and test funds";
      case "fund":
        return "Get test funds";
      case "sign-trustlines":
        return "Allow the test tokens in your wallet";
      case "move-in":
        return addingMoreMode
          ? "Move more shares into your Oriel account"
          : "Move shares into your Oriel account";
      case "landed":
        return "Your shares are in your Oriel account";
      case "done":
        return "Ready to borrow";
    }
  })();

  const subline = (() => {
    switch (phase) {
      case "checking":
        return "Reading your wallet and derived Oriel account on Stellar Testnet.";
      case "wrong-network":
        return "Oriel runs on Stellar Testnet. Switch networks in your wallet, then check again.";
      case "server-disabled":
        return serverDisabledReason ?? "The test faucet is disabled right now.";
      case "rate-limited":
        return `Too many setup requests from this session. You can try again in ${formatWaitSeconds(rateLimitSeconds)}.`;
      case "funding":
        return (
          fundingStageHint ??
          "Running the testnet setup steps on your behalf. No wallet prompt is needed for this step."
        );
      case "fund":
        return "Receive test fund shares and test USDC so you can try self-custody borrowing end to end.";
      case "sign-trustlines":
        return "Stellar wallets opt in once before receiving test ORSH and test USDC. One signature covers both.";
      case "move-in":
        return "Shares move from your wallet into your own Oriel contract account. Neither leaves your ownership.";
      case "landed":
        return "Your test ORSH stayed yours every step of the way. You can now borrow test USDC against them.";
      case "done":
        return "Your Oriel account is funded and ready.";
    }
  })();

  const stepsRail = [
    { num: "01", label: "Test funds", done: activeStepIdx > 0 || skippedFundingBecauseWalletFunded },
    { num: "02", label: "Trustlines", done: activeStepIdx > 1 || skippedFundingBecauseWalletFunded },
    { num: "03", label: "Move in", done: activeStepIdx > 2 },
  ];

  return (
    <div className="space-y-5">
      {/* Main Engraved Onboarding Frame */}
      <RegistrationFrame surface="vellum" padded={false} className="overflow-hidden">
        <MicroTextBorder
          text={`ORIEL MOVE IN . OWNER ${shortenAddress(ownerAddress, 6, 4)} . ${orielAddress ? `ACCOUNT ${shortenAddress(orielAddress, 6, 4)}` : "DERIVING ACCOUNT"} . SHARES STAY YOURS . `}
          className="border-t-0"
        />

        <div className="p-5 sm:p-7 space-y-6">
          {/* Header + optional Back to Vault */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-[60ch]">
              <span className="font-mono-label text-gilt-600">
                {addingMoreMode ? "ADD SHARES · SELF-CUSTODY" : "STEP-BY-STEP SETUP · TEST TOKENS"}
              </span>
              <h1 className="font-display text-[clamp(28px,3.2vw,42px)] leading-[1.02] text-ink">
                {headline}
              </h1>
              <p className="text-[14px] leading-relaxed text-ink-2">{subline}</p>
            </div>

            {addingMoreMode && onBackToVault && (
              <Button variant="secondary" size="sm" onClick={onBackToVault} className="shrink-0">
                Back to Vault
              </Button>
            )}
          </div>

          {/* 3-Step Hairline Progress Ledger (hidden only in explicit add-more mode) */}
          {!addingMoreMode && (
            <ol
              aria-label="Move in progress"
              className="grid grid-cols-3 border border-hairline divide-x divide-hairline bg-paper"
            >
              {stepsRail.map((step, idx) => {
                const isActive =
                  phase !== "checking" &&
                  phase !== "wrong-network" &&
                  phase !== "server-disabled" &&
                  activeStepIdx === idx;
                return (
                  <li
                    key={step.num}
                    aria-current={isActive ? "step" : undefined}
                    className={cn(
                      "relative px-3 py-2.5 sm:px-4 sm:py-3 transition-colors",
                      isActive ? "bg-vellum" : "bg-paper",
                    )}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-gilt-600"
                      />
                    )}
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={cn(
                          "font-mono text-[10px] uppercase tracking-[0.08em]",
                          step.done ? "text-ok" : isActive ? "text-gilt-600" : "text-muted",
                        )}
                      >
                        {step.num}
                      </span>
                      {step.done && <CheckIcon size={12} className="text-ok shrink-0" />}
                    </div>
                    <span
                      className={cn(
                        "mt-1 block font-mono text-[11px] sm:text-[11.5px] truncate",
                        isActive || step.done ? "font-medium text-ink" : "text-muted",
                      )}
                    >
                      {step.label}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Contextual notices: resumed after refresh, skipped funding, wallet rejected, RPC errors */}
          {resumed && (
            <div
              role="status"
              className="border border-hairline bg-paper px-4 py-2.5 font-mono text-[11.5px] text-ink-2"
            >
              Resumed where you left off. Earlier setup steps are already confirmed on-chain.
            </div>
          )}

          {skippedFundingBecauseWalletFunded && phase === "move-in" && (
            <div
              role="status"
              className="border border-ok/35 bg-ok-fill/40 px-4 py-2.5 font-mono text-[11.5px] text-ok"
            >
              Your wallet already holds test ORSH. Funding was skipped so you can move shares in now.
            </div>
          )}

          {walletRejectedNotice && (
            <div
              role="status"
              className="border border-ochre-text/45 bg-warn-fill/55 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <WaxSeal label="Not signed" tone="ochre" size="sm" />
                <span className="text-[13.5px] text-ink">{walletRejectedNotice}</span>
              </div>
            </div>
          )}

          {onboardError && (
            <ReadErrorStrip message={onboardError} onRetry={onGetTestFunds} />
          )}

          {balancesError && (
            <ReadErrorStrip
              message="Could not read your latest wallet or Oriel balances from Stellar Testnet."
              onRetry={onRetryReads}
            />
          )}

          {/* ================================================================
              OWNERSHIP PERIMETER: Your wallet -> Your Oriel account
              Both addresses stay inside ONE hairline ownership boundary.
             ================================================================ */}
          <section
            aria-label="Same-owner transfer view"
            className="border border-ink/25 bg-paper p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
              <div className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-gilt-600" aria-hidden="true" />
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.09em] text-ink">
                  Owned by you · {shortenAddress(ownerAddress, 6, 4)}
                </span>
              </div>
              <span className="font-mono text-[10.5px] text-muted">
                Shares never enter a pooled custody wallet
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3 lg:gap-4 items-stretch">
              {/* LEFT CHAMBER: YOUR WALLET */}
              <div className="border border-hairline bg-vellum p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                      Your wallet
                    </span>
                    <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink tabular-nums">
                      <a
                        href={accountExplorerUrl(ownerAddress)}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="hover:text-gilt-600 transition-colors"
                      >
                        {shortenAddress(ownerAddress, 6, 4)}
                      </a>
                      <button
                        type="button"
                        onClick={() => void copyValue(ownerAddress, "wallet")}
                        aria-label="Copy wallet address"
                        className="text-muted hover:text-ink cursor-pointer"
                      >
                        {copiedTarget === "wallet" ? (
                          <CheckIcon size={12} className="text-ok" />
                        ) : (
                          <CopyIcon size={12} />
                        )}
                      </button>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-[0.07em] text-muted shrink-0 whitespace-nowrap">
                    Signer
                  </span>
                </div>

                <div className="space-y-1">
                  {balancesLoading ? (
                    <ValueSkeleton className="h-8 w-36" />
                  ) : (
                    <div className="font-display-num text-[30px] sm:text-[34px] leading-none text-ink">
                      {walletShares === null ? "0" : formatShares(walletShares, 2)}
                    </div>
                  )}
                  <span className="block font-mono text-[11px] text-muted">
                    {walletShares === null && !balancesLoading
                      ? "test ORSH (trustline needed)"
                      : "test ORSH in wallet"}
                  </span>
                </div>

                <div className="border-t border-hairline pt-2 flex items-center justify-between font-mono text-[11px] text-muted tabular-nums">
                  <span>Test USDC</span>
                  {balancesLoading ? (
                    <ValueSkeleton className="h-3.5 w-20" />
                  ) : (
                    <span className="text-ink">
                      {walletUsdc === null ? "No trustline" : formatUsdc(walletUsdc, 2)}
                    </span>
                  )}
                </div>
              </div>

              {/* CENTER BRIDGE: Meaningful <600ms transit after landed */}
              <div className="flex lg:flex-col items-center justify-center py-2 lg:py-0 lg:px-2 min-w-[164px]">
                <div className="relative flex lg:flex-col items-center justify-center w-full lg:w-[164px] h-10 lg:h-full">
                  {/* Horizontal hairline on desktop, vertical indicator on mobile */}
                  <div
                    aria-hidden="true"
                    className="hidden lg:block absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-hairline"
                  />
                  <div
                    aria-hidden="true"
                    className="lg:hidden absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-hairline"
                  />

                  {phase === "landed" && landedReceipt ? (
                    <>
                      <span
                        key={landedReceipt.hash}
                        className="hidden lg:inline-flex relative z-10 items-center gap-1.5 whitespace-nowrap border border-gilt-600 bg-vellum px-2.5 py-1 font-mono text-[10.5px] font-medium text-ink shadow-[var(--shadow-layer)] animate-share-transit-x tabular-nums"
                      >
                        <span className="size-1.5 rounded-full bg-ok shrink-0" aria-hidden="true" />
                        <span>{landedReceipt.amountDisplay}</span>
                      </span>
                      <span
                        key={`${landedReceipt.hash}-mobile`}
                        className="lg:hidden relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap border border-gilt-600 bg-vellum px-2.5 py-1 font-mono text-[10.5px] font-medium text-ink shadow-[var(--shadow-layer)] animate-share-transit-y tabular-nums"
                      >
                        <span className="size-1.5 rounded-full bg-ok shrink-0" aria-hidden="true" />
                        <span>{landedReceipt.amountDisplay}</span>
                      </span>
                    </>
                  ) : (
                    <span className="relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap border border-hairline bg-paper px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                      <span>Same owner</span>
                      <ArrowRightIcon size={11} className="rotate-90 lg:rotate-0 text-gilt-600" />
                    </span>
                  )}
                </div>
              </div>

              {/* RIGHT CHAMBER: YOUR ORIEL ACCOUNT (address shown even BEFORE deployed) */}
              <div
                className={cn(
                  "border p-4 flex flex-col justify-between gap-3 transition-colors duration-[var(--d-base)]",
                  phase === "landed"
                    ? "border-ok bg-ok-fill/25"
                    : "border-hairline bg-vellum",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-ink">
                      Your Oriel account
                    </span>
                    <div className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink tabular-nums">
                      {orielAddress ? (
                        <>
                          {accountDeployed ? (
                            <a
                              href={contractExplorerUrl(orielAddress)}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="hover:text-gilt-600 transition-colors"
                            >
                              {shortenAddress(orielAddress, 6, 4)}
                            </a>
                          ) : (
                            <span title={orielAddress}>{shortenAddress(orielAddress, 6, 4)}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyValue(orielAddress, "oriel")}
                            aria-label="Copy Oriel account address"
                            className="text-muted hover:text-ink cursor-pointer"
                          >
                            {copiedTarget === "oriel" ? (
                              <CheckIcon size={12} className="text-ok" />
                            ) : (
                              <CopyIcon size={12} />
                            )}
                          </button>
                        </>
                      ) : (
                        <ValueSkeleton className="h-3.5 w-28" />
                      )}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "font-mono text-[10px] uppercase tracking-[0.07em] shrink-0 whitespace-nowrap",
                      accountDeployed ? "text-ok" : "text-gilt-600",
                    )}
                  >
                    {accountDeployed ? "Deployed" : "Ready before deploy"}
                  </span>
                </div>

                <div className="space-y-1">
                  {balancesLoading ? (
                    <ValueSkeleton className="h-8 w-36" />
                  ) : (
                    <div className="font-display-num text-[30px] sm:text-[34px] leading-none text-ink">
                      {formatShares(safeAccountShares, 2)}
                    </div>
                  )}
                  <span className="block font-mono text-[11px] text-muted">
                    test ORSH in Oriel account
                  </span>
                </div>

                <div className="border-t border-hairline pt-2 flex items-center justify-between font-mono text-[11px] text-muted tabular-nums">
                  <span>Test USDC</span>
                  {balancesLoading ? (
                    <ValueSkeleton className="h-3.5 w-20" />
                  ) : (
                    <span className="text-ink">{formatUsdc(accountUsdc ?? 0n, 2)}</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* ================================================================
              STATE-SPECIFIC ACTION PANEL (one clear next action)
             ================================================================ */}

          {/* 1. CHECKING */}
          {phase === "checking" && (
            <div className="border border-hairline bg-paper p-5 space-y-3" aria-busy="true">
              <div className="flex items-center justify-between gap-3">
                <ValueSkeleton className="h-4 w-52" />
                <ValueSkeleton className="h-4 w-24" />
              </div>
              <ValueSkeleton className="h-11 w-48" />
            </div>
          )}

          {/* 2. WRONG NETWORK */}
          {phase === "wrong-network" && (
            <div className="border border-oxblood/45 bg-danger-fill/55 p-5 space-y-4">
              <WaxSeal label="Wrong network" tone="oxblood" size="sm" />
              <p className="text-[14px] leading-relaxed text-ink max-w-[54ch]">
                Your wallet is connected to another Stellar network. Switch to{" "}
                <strong>Stellar Testnet</strong> in your wallet extension, then re-check.
              </p>
              <Button variant="primary" size="md" onClick={onRecheckNetwork}>
                Re-check network
              </Button>
            </div>
          )}

          {/* 3. SERVER DISABLED */}
          {phase === "server-disabled" && (
            <div className="border border-ochre-text/45 bg-warn-fill/55 p-5 space-y-4">
              <WaxSeal label="Setup paused" tone="ochre" size="sm" />
              <p className="text-[14px] leading-relaxed text-ink max-w-[56ch]">
                {serverDisabledReason ??
                  "Automatic testnet funding is disabled on this server right now."}
              </p>
              <p className="font-mono text-[11.5px] text-ink-2">
                If this wallet already receives test ORSH elsewhere, refresh and Move in will open
                directly.
              </p>
              <Button variant="secondary" size="md" onClick={onRetryReads}>
                Check again
              </Button>
            </div>
          )}

          {/* 4. RATE LIMITED */}
          {phase === "rate-limited" && (
            <div className="border border-ochre-text/45 bg-warn-fill/55 p-5 space-y-4">
              <WaxSeal label="Rate limited" tone="ochre" size="sm" />
              <p className="text-[14px] leading-relaxed text-ink max-w-[54ch]">
                Test fund requests are temporarily paused for this session. Wait{" "}
                <strong className="font-mono tabular-nums">
                  {formatWaitSeconds(rateLimitSeconds)}
                </strong>{" "}
                and try again.
              </p>
              <Button
                variant="primary"
                size="md"
                disabled={rateLimitSeconds > 0}
                disabledReason={`Wait ${formatWaitSeconds(rateLimitSeconds)} before retrying.`}
                onClick={onGetTestFunds}
              >
                {rateLimitSeconds > 0
                  ? `Retry in ${formatWaitSeconds(rateLimitSeconds)}`
                  : "Get test funds"}
              </Button>
            </div>
          )}

          {/* 5. FUNDING IN PROGRESS */}
          {phase === "funding" && (
            <div className="border border-hairline bg-paper p-5 space-y-4" aria-live="polite">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-label text-gilt-600">SETUP IN PROGRESS</span>
                <span className="font-mono text-[11px] text-muted">Stellar Testnet</span>
              </div>

              <ol className="divide-y divide-hairline border border-hairline bg-vellum">
                {FUNDING_STEP_IDS.map((stepId, idx) => {
                  const completed = serverSteps.find(
                    (s) => s.id.toLowerCase() === stepId.toLowerCase(),
                  );
                  return (
                    <li
                      key={stepId}
                      className="flex items-start justify-between gap-3 px-4 py-2.5 text-[13px]"
                    >
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="font-mono text-[10.5px] text-muted tabular-nums shrink-0">
                          0{idx + 1}
                        </span>
                        <span
                          className={cn(
                            "leading-snug",
                            completed ? "text-ink font-medium" : "text-ink-2",
                          )}
                        >
                          {labelForOnboardStep(stepId, grant)}
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] shrink-0 whitespace-nowrap pt-0.5">
                        {completed ? (
                          <span className="text-ok">
                            {completed.skipped ? "Already done" : "Confirmed"}
                          </span>
                        ) : (
                          <span className="text-gilt-600">Running...</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <p className="font-mono text-[11px] text-muted">
                This can take 10 to 25 seconds while Stellar Testnet confirms each step.
              </p>
            </div>
          )}

          {/* 6. FUND (next === "fund") */}
          {phase === "fund" && (
            <div className="space-y-4">
              <div className="border border-hairline bg-paper">
                <div className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                    What you receive (test tokens only)
                  </span>
                  <span className="font-mono text-[10.5px] text-muted">No real value</span>
                </div>
                {grant ? (
                  <dl className="divide-y divide-hairline text-[13px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <dt className="text-ink">
                        <span className="font-mono font-medium tabular-nums">
                          {formatGrantAmount(grant.shares)} test ORSH
                        </span>
                        <span className="block text-[12px] text-ink-2">
                          Simulated tokenized fund shares to pledge in your Oriel account
                        </span>
                      </dt>
                      <dd className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                        Your wallet
                      </dd>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <dt className="text-ink">
                        <span className="font-mono font-medium tabular-nums">
                          {formatGrantAmount(grant.walletUsdc)} test USDC
                        </span>
                        <span className="block text-[12px] text-ink-2">
                          Test stablecoin for trying Earn deposits or wallet transfers
                        </span>
                      </dt>
                      <dd className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                        Your wallet
                      </dd>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <dt className="text-ink">
                        <span className="font-mono font-medium tabular-nums">
                          {formatGrantAmount(grant.accountUsdc)} test USDC
                        </span>
                        <span className="block text-[12px] text-ink-2">
                          Test repayment and Autopilot buffer (covers origination fee, interest, and
                          future Autopilot rescue)
                        </span>
                      </dt>
                      <dd className="font-mono text-[11px] uppercase tracking-[0.07em] text-muted">
                        Your Oriel account
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <div className="p-4 space-y-2.5">
                    <ValueSkeleton className="h-5 w-48" />
                    <ValueSkeleton className="h-5 w-44" />
                    <ValueSkeleton className="h-5 w-52" />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="primary" size="lg" onClick={onGetTestFunds}>
                  Get test funds
                  <ArrowRightIcon size={14} />
                </Button>
                <span className="font-mono text-[11px] text-muted">
                  Includes testnet XLM and Oriel account deployment
                </span>
              </div>
            </div>
          )}

          {/* 7. SIGN TRUSTLINES (next === "sign-trustlines") */}
          {phase === "sign-trustlines" && (
            <div className="space-y-4">
              {serverSteps.length > 0 && (
                <div className="border border-hairline bg-paper p-4 space-y-2">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-ok">
                    Completed on-chain
                  </span>
                  <ul className="divide-y divide-hairline font-mono text-[11.5px]">
                    {serverSteps.map((step) => (
                      <li
                        key={step.id}
                        className="flex items-center justify-between gap-3 py-1.5"
                      >
                        <span className="text-ink">{labelForOnboardStep(step.id, grant)}</span>
                        {step.hash ? (
                          <a
                            href={txExplorerUrl(step.hash)}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 text-[10.5px] text-muted hover:text-ink"
                          >
                            <span>{step.ledger ? `Ledger ${step.ledger}` : "Receipt"}</span>
                            <ArrowUpRightIcon size={11} />
                          </a>
                        ) : (
                          <span className="text-[10.5px] text-ok">
                            {step.skipped ? "Already done" : "Done"}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="border border-hairline bg-paper p-4 space-y-1.5">
                <span className="block font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
                  One classic wallet transaction
                </span>
                <p className="text-[13.5px] text-ink-2">
                  Adds trustlines for <strong>test ORSH</strong> and <strong>test USDC</strong> in a
                  single signature. Right after confirmation, your test funds are delivered
                  automatically.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="primary" size="lg" onClick={onSignTrustlines}>
                  Allow test tokens in wallet
                  <ArrowRightIcon size={14} />
                </Button>
                <span className="font-mono text-[11px] text-muted">
                  Opens transaction review before signing
                </span>
              </div>
            </div>
          )}

          {/* 8. MOVE IN (next === "move-in") */}
          {phase === "move-in" && (
            <div className="space-y-4">
              {serverSteps.length > 0 && (
                <div className="border border-ok/35 bg-ok-fill/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px]">
                  <span className="text-ok font-medium">Test funds delivered to your wallet</span>
                  <span className="text-ink-2 tabular-nums">
                    {serverSteps.length} setup step{serverSteps.length === 1 ? "" : "s"} complete
                  </span>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="move-in-amount-input" className="font-mono-label text-muted">
                    AMOUNT TO MOVE IN
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeWalletShares <= 0n}
                      onClick={() => {
                        setUserEditedAmount(true);
                        setAmountInput(formatAmount7Plain(safeWalletShares / 2n));
                      }}
                      className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-mono text-[11px] text-ink hover:border-ink disabled:opacity-40 cursor-pointer"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      disabled={safeWalletShares <= 0n}
                      onClick={() => {
                        setUserEditedAmount(true);
                        setAmountInput(formatAmount7Plain(safeWalletShares));
                      }}
                      className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-mono text-[11px] text-ink hover:border-ink disabled:opacity-40 cursor-pointer"
                    >
                      All ({formatShares(safeWalletShares, 2)})
                    </button>
                  </div>
                </div>

                <div
                  className={cn(
                    "flex items-center gap-3 rounded-[var(--r-xs)] border bg-paper px-4 py-3 transition-colors",
                    exceedsWalletShares || moveInvalidFormat
                      ? "border-oxblood"
                      : "border-hairline focus-within:border-ink",
                  )}
                >
                  <input
                    id="move-in-amount-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    value={amountInput}
                    onChange={(e) => {
                      setUserEditedAmount(true);
                      setAmountInput(e.target.value);
                    }}
                    aria-invalid={exceedsWalletShares || moveInvalidFormat || undefined}
                    className="w-full min-w-0 bg-transparent font-display-num text-[clamp(30px,3.6vw,44px)] leading-none text-ink focus:outline-none"
                  />
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted shrink-0">
                    test ORSH
                  </span>
                </div>

                {exceedsWalletShares && (
                  <p className="font-mono text-[11.5px] text-oxblood tabular-nums">
                    Exceeds your wallet balance of {formatShares(safeWalletShares, 2)} test ORSH.
                  </p>
                )}

                {safeWalletShares <= 0n && !balancesLoading && (
                  <p className="font-mono text-[11.5px] text-ink-2">
                    Your wallet currently holds 0 test ORSH. Add test ORSH to your wallet first to
                    move more shares in.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!canSubmitMoveIn}
                  disabledReason={
                    safeWalletShares <= 0n
                      ? "No test ORSH in your wallet to move in."
                      : exceedsWalletShares
                        ? "Amount exceeds wallet test ORSH balance."
                        : "Enter a positive share amount."
                  }
                  onClick={() => onMoveSharesIn(amountInput)}
                >
                  Move {moveAmountRaw > 0n ? formatShares(moveAmountRaw, 2) : ""} test ORSH in
                  <ArrowRightIcon size={14} />
                </Button>
                <span className="font-mono text-[11px] text-muted">
                  1 wallet signature · stays in your custody
                </span>
              </div>
            </div>
          )}

          {/* 9. LANDED WITH RECEIPT LINK */}
          {phase === "landed" && landedReceipt && (
            <div className="border border-ok/40 bg-ok-fill/35 p-5 space-y-4 animate-receipt-print">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
                <WaxSeal label="Shares moved in" tone="ok" size="sm" />
                <SerialStamp
                  serial="MOVE IN"
                  ledger={landedReceipt.ledger}
                  href={txExplorerUrl(landedReceipt.hash)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[12px] tabular-nums">
                <span className="text-ink font-medium">{landedReceipt.amountDisplay}</span>
                <div className="inline-flex items-center gap-2 text-ink-2">
                  <span>{shortenHash(landedReceipt.hash, 8, 6)}</span>
                  <button
                    type="button"
                    onClick={() => void copyValue(landedReceipt.hash, "tx")}
                    aria-label="Copy transaction hash"
                    className="text-muted hover:text-ink cursor-pointer"
                  >
                    {copiedTarget === "tx" ? (
                      <CheckIcon size={12} className="text-ok" />
                    ) : (
                      <CopyIcon size={12} />
                    )}
                  </button>
                  <a
                    href={txExplorerUrl(landedReceipt.hash)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.07em] text-ink underline underline-offset-4 hover:text-gilt-600"
                  >
                    <span>Receipt</span>
                    <ArrowUpRightIcon size={12} />
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button variant="primary" size="lg" href="/app/borrow">
                  Borrow test USDC
                  <ArrowRightIcon size={14} />
                </Button>
                <Button variant="secondary" size="lg" onClick={onContinueToVault}>
                  Open Vault
                </Button>
              </div>
            </div>
          )}
        </div>
      </RegistrationFrame>
    </div>
  );
}
