"use client";

import type { EarnPositions, Strategy } from "@oriel/sdk/autopilot";
import { useEffect, useMemo, useState } from "react";
import { cn } from "../../../lib/cn";
import {
  buildEarnSummary,
  detectPostFullExitRemainder,
  type EarnLimitStep,
  type EarnRiskMode,
  type EarnStrategyRow,
  formatEarnInputPlain,
  formatEarnUsdc,
  planEarnLimitChange,
  resolveEarnReadState,
  validateStrategyDeposit,
  validateStrategyWithdraw,
} from "../../../lib/data/autopilot/earn-logic";
import { contractExplorerUrl } from "../../../lib/explorer";
import { formatUnits, parseUnits, shortenAddress } from "../../../lib/format";
import { WaxSeal } from "../../engraving";
import { Button } from "../../ui/Button";
import { ArrowUpRightIcon, CheckIcon } from "../../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../../ui/LiveDataPrimitives";

export interface PendingLimitSequence {
  completedCount: number;
  totalCount: number;
  remainingSteps: ReadonlyArray<EarnLimitStep>;
}

export interface EarnRouterViewProps {
  walletConnected: boolean;
  canExecuteLive: boolean;
  hasOpenLoan: boolean;
  protectArmed: boolean | null;
  strategies: ReadonlyArray<Strategy>;
  strategiesLoading: boolean;
  strategiesError: string | null;
  earn: EarnPositions | null;
  positionsLoading: boolean;
  positionsError: string | null;
  postFullExitStrategy: string | null;
  pendingLimitSequence: PendingLimitSequence | null;
  initialRiskMode?: EarnRiskMode;
  initialLimitInput?: string;
  onRetryReads: () => void;
  onConnectWallet: () => void;
  onStartLimitPlan: (steps: ReadonlyArray<EarnLimitStep>) => void;
  onContinueLimitSequence: () => void;
  onDismissLimitSequence: () => void;
  onDeposit: (row: EarnStrategyRow, amount: bigint) => void;
  onWithdrawPartial: (row: EarnStrategyRow, amount: bigint) => void;
  onWithdrawAll: (row: EarnStrategyRow) => void;
}

const LIMIT_PRESETS = ["5000", "10000", "25000"] as const;

type StrategyDrawerState = {
  strategyAddress: string;
  mode: "deposit" | "withdraw";
} | null;

/**
 * Pure presentational Earn Router view for the Vault Autopilot tab (Section 3 of Wave 2).
 * Keeps Protect and Earn visually distinct, places "Simulated" directly next to every strategy
 * rate, states signature count upfront before signing, enforces loan-locked limits while keeping
 * deposits/withdrawals active, and never replaces a failed read with an empty or zero state.
 */
export function EarnRouterView({
  walletConnected,
  canExecuteLive,
  hasOpenLoan,
  protectArmed,
  strategies,
  strategiesLoading,
  strategiesError,
  earn,
  positionsLoading,
  positionsError,
  postFullExitStrategy,
  pendingLimitSequence,
  initialRiskMode,
  initialLimitInput,
  onRetryReads,
  onConnectWallet,
  onStartLimitPlan,
  onContinueLimitSequence,
  onDismissLimitSequence,
  onDeposit,
  onWithdrawPartial,
  onWithdrawAll,
}: EarnRouterViewProps) {
  const strategiesState = resolveEarnReadState({
    loading: strategiesLoading,
    error: strategiesError,
  });
  const positionsState = resolveEarnReadState({
    loading: positionsLoading,
    error: positionsError,
  });

  const readsUncertain =
    strategiesState !== "ready" || (walletConnected && positionsState !== "ready");

  const summary = useMemo(
    () => buildEarnSummary(strategies, earn),
    [strategies, earn],
  );

  const [selectedMode, setSelectedMode] = useState<EarnRiskMode>(
    initialRiskMode ?? summary.currentMode,
  );
  const [userEditedMode, setUserEditedMode] = useState(Boolean(initialRiskMode));
  const [limitInput, setLimitInput] = useState<string>(() => {
    if (initialLimitInput !== undefined) return initialLimitInput;
    if (summary.currentLimit > 0n) return formatEarnInputPlain(summary.currentLimit);
    return "10000";
  });
  const [userEditedLimit, setUserEditedLimit] = useState(Boolean(initialLimitInput !== undefined));

  const [drawer, setDrawer] = useState<StrategyDrawerState>(null);
  const [drawerAmountInput, setDrawerAmountInput] = useState("");

  // Sync defaults once live positions load unless the user already edited them
  useEffect(() => {
    if (userEditedMode) return;
    if (summary.hasAnyLimitConfigured) {
      setSelectedMode(summary.currentMode);
    }
  }, [summary.currentMode, summary.hasAnyLimitConfigured, userEditedMode]);

  useEffect(() => {
    if (userEditedLimit) return;
    if (summary.currentLimit > 0n) {
      setLimitInput(formatEarnInputPlain(summary.currentLimit));
    } else if (earn && earn.idleUsdc > 0n) {
      // Prefill sensible default capped at 10,000 USDC or full idle USDC
      const defaultCap = earn.idleUsdc < 100_000_000_000n ? earn.idleUsdc : 100_000_000_000n;
      setLimitInput(formatEarnInputPlain(defaultCap));
    }
  }, [summary.currentLimit, earn, userEditedLimit]);

  const parsedLimit = useMemo(() => parseUnits(limitInput, 7), [limitInput]);
  const idleUsdc = earn?.idleUsdc ?? 0n;

  const limitPlan = useMemo(
    () =>
      planEarnLimitChange({
        mode: selectedMode,
        limitAmount: parsedLimit,
        strategies,
        positions: earn?.positions ?? [],
        hasOpenLoan,
        readsUncertain,
      }),
    [selectedMode, parsedLimit, strategies, earn?.positions, hasOpenLoan, readsUncertain],
  );

  const remainderCheck = useMemo(
    () => detectPostFullExitRemainder(postFullExitStrategy, earn?.positions ?? []),
    [postFullExitStrategy, earn?.positions],
  );

  const openStrategyDrawer = (row: EarnStrategyRow, mode: "deposit" | "withdraw") => {
    if (drawer?.strategyAddress === row.address && drawer.mode === mode) {
      setDrawer(null);
      setDrawerAmountInput("");
      return;
    }
    setDrawer({ strategyAddress: row.address, mode });
    if (mode === "deposit") {
      const remainingTotal =
        summary.currentLimit > summary.totalAllocated
          ? summary.currentLimit - summary.totalAllocated
          : 0n;
      let suggested = idleUsdc;
      if (row.remainingCap < suggested) suggested = row.remainingCap;
      if (summary.currentLimit > 0n && remainingTotal < suggested) suggested = remainingTotal;
      setDrawerAmountInput(suggested > 0n ? formatEarnInputPlain(suggested) : "");
    } else {
      setDrawerAmountInput(row.value > 0n ? formatEarnInputPlain(row.value) : "");
    }
  };

  const parsedDrawerAmount = useMemo(() => parseUnits(drawerAmountInput, 7), [drawerAmountInput]);

  return (
    <section
      aria-labelledby="earn-router-heading"
      className="border-t border-hairline bg-vellum"
    >
      {/* Header strip: clearly distinguishes Earn from Protect */}
      <div className="p-5 sm:p-6 border-b border-hairline flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-[62ch]">
          <span className="font-mono-label text-gilt-600">Earn inside your limits</span>
          <h3
            id="earn-router-heading"
            className="font-display text-[clamp(24px,2.4vw,30px)] leading-[1.08] text-ink"
          >
            Put idle USDC to work inside your limits.
          </h3>
          <p className="text-[13.5px] leading-relaxed text-ink-2">
            Uses only idle USDC left after your Protect buffer and queued payments. All strategy
            rates shown below are simulated on testnet.
          </p>
          {protectArmed !== null && (
            <p className="text-[13.5px] leading-relaxed text-ink">
              {protectArmed
                ? "The helper may move idle USDC only between the strategies you allow, once this account has opened a loan. You can also move it yourself here."
                : "Automatic moves need Protect armed and at least one loan opened before. You can still move USDC yourself."}
            </p>
          )}
        </div>

        {/* Idle USDC summary well */}
        <div className="border border-hairline bg-paper px-4 py-3 min-w-[230px] shrink-0 space-y-1">
          <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
            Idle USDC available
          </span>
          {!walletConnected ? (
            <span className="block font-mono text-[13px] text-ink-2">Connect wallet to read</span>
          ) : positionsState === "loading" ? (
            <ValueSkeleton className="h-6 w-36" />
          ) : positionsState === "error" ? (
            <span className="block font-mono text-[12.5px] text-ochre-text">Read failed</span>
          ) : (
            <>
              <span
                data-testid="earn-idle-usdc"
                title={formatEarnUsdc(idleUsdc)}
                className="block font-display-num text-[24px] leading-none text-ink"
              >
                {formatUnits(idleUsdc, { decimals: 7, maxFractionDigits: 2 })} test USDC
              </span>
              <span className="block font-mono text-[11px] text-muted tabular-nums">
                In strategies: {formatEarnUsdc(summary.totalValue)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Main 2-column hairline layout: Limits left, Ranked strategies + actions right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-hairline">
        {/* LEFT COLUMN: RISK CHOICE + ONE LIMIT + UPFRONT SIGNATURE COUNT */}
        <div className="lg:col-span-5 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-label text-muted">Earn limits</span>
            {strategiesState === "error" || (walletConnected && positionsState === "error") ? (
              <WaxSeal label="Read failed" tone="ochre" size="sm" />
            ) : strategiesState === "loading" || (walletConnected && positionsState === "loading") ? (
              <ValueSkeleton className="h-5 w-24" />
            ) : hasOpenLoan ? (
              <WaxSeal label="Locked by loan" code="#101" tone="ochre" size="sm" />
            ) : summary.hasAnyLimitConfigured ? (
              <WaxSeal
                label={summary.currentMode === "allow-higher-risk" ? "Higher risk on" : "Safe only"}
                tone="ok"
                size="sm"
              />
            ) : (
              <WaxSeal label="No limit set" tone="sim" size="sm" />
            )}
          </div>

          {/* Pending 2nd signature continuation banner */}
          {pendingLimitSequence && pendingLimitSequence.remainingSteps.length > 0 && (
            <div
              role="status"
              className="border border-gilt-600/50 bg-paper p-4 space-y-3"
            >
              <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.07em] text-ok">
                <CheckIcon size={12} />
                <span>
                  Signature {pendingLimitSequence.completedCount} of{" "}
                  {pendingLimitSequence.totalCount} confirmed
                </span>
              </div>
              <p className="text-[13.5px] leading-relaxed text-ink">
                Next ({pendingLimitSequence.completedCount + 1} of{" "}
                {pendingLimitSequence.totalCount}):{" "}
                {pendingLimitSequence.remainingSteps[0]?.label}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button variant="primary" size="sm" onClick={onContinueLimitSequence}>
                  Continue ({pendingLimitSequence.completedCount + 1} of{" "}
                  {pendingLimitSequence.totalCount})
                </Button>
                <Button variant="quiet" size="sm" onClick={onDismissLimitSequence}>
                  Stop here
                </Button>
              </div>
            </div>
          )}

          {hasOpenLoan ? (
            /* Loan open: explain clearly that limits lock, deposits/withdrawals still work */
            <div className="border border-hairline bg-paper p-4 space-y-3">
              <p className="text-[13.5px] leading-relaxed text-ink">
                Earn limits lock while a loan is open (AccountLocked #101). Close your loan before
                changing risk tier or caps.
              </p>
              <p className="text-[13px] leading-relaxed text-ink-2">
                Deposits and withdrawals within your existing limits still work in the strategy
                list.
              </p>
              {summary.hasAnyLimitConfigured && (
                <dl className="pt-2.5 border-t border-hairline space-y-1.5 font-mono text-[11.5px] tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="uppercase tracking-[0.07em] text-muted">Current mode</dt>
                    <dd className="text-ink">
                      {summary.currentMode === "allow-higher-risk"
                        ? "Allow higher risk"
                        : "Safe only"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="uppercase tracking-[0.07em] text-muted">Configured limit</dt>
                    <dd className="text-ink font-medium">{formatEarnUsdc(summary.currentLimit)}</dd>
                  </div>
                </dl>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Risk choice: Safe only vs Allow higher risk */}
              <div className="space-y-2">
                <span className="block font-mono-label text-muted">Risk choice</span>
                <fieldset className="m-0 p-0 border-0 min-w-0">
                  <legend className="sr-only">Choose Earn strategy risk tier</legend>
                  <div className="grid grid-cols-2 overflow-hidden border border-hairline divide-x divide-hairline bg-paper [&>button]:-outline-offset-4">
                    {(
                      [
                        {
                          id: "safe-only" as const,
                          label: "Safe only",
                          hint: "Safe strategy only",
                        },
                        {
                          id: "allow-higher-risk" as const,
                          label: "Allow higher risk",
                          hint: "Safe + Zenex Hedge",
                        },
                      ] as const
                    ).map((opt) => {
                      const active = selectedMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelectedMode(opt.id);
                            setUserEditedMode(true);
                          }}
                          className={cn(
                            "min-h-[52px] px-3 py-2.5 text-left transition-colors duration-[var(--d-press)] cursor-pointer",
                            active
                              ? "bg-ink text-bone"
                              : "bg-vellum text-ink hover:bg-paper-2/70",
                          )}
                        >
                          <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.07em]">
                            {opt.label}
                          </span>
                          <span
                            className={cn(
                              "mt-0.5 block font-mono text-[10.5px]",
                              active ? "text-bone-muted" : "text-muted",
                            )}
                          >
                            {opt.hint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>

              {/* Single amount limit input */}
              <div className="space-y-2">
                <label htmlFor="earn-limit-input" className="block font-mono-label text-muted">
                  Amount limit (test USDC)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="earn-limit-input"
                    type="text"
                    inputMode="decimal"
                    value={limitInput}
                    onChange={(e) => {
                      setLimitInput(e.target.value);
                      setUserEditedLimit(true);
                    }}
                    placeholder="10000"
                    className="h-11 w-full sm:w-44 border border-hairline bg-paper px-3 font-mono text-[14.5px] text-ink tabular-nums focus:border-ink"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {LIMIT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setLimitInput(preset);
                          setUserEditedLimit(true);
                        }}
                        className={cn(
                          "min-h-11 rounded-full border px-2.5 font-mono text-[10.5px] uppercase tracking-[0.06em] tabular-nums transition-colors cursor-pointer",
                          limitInput.replaceAll(",", "").trim() === preset
                            ? "border-ink bg-ink text-bone"
                            : "border-hairline bg-vellum text-ink-2 hover:border-ink hover:text-ink",
                        )}
                      >
                        ${Number(preset).toLocaleString("en-US")}
                      </button>
                    ))}
                    {walletConnected && positionsState === "ready" && idleUsdc > 0n && (
                      <button
                        type="button"
                        onClick={() => {
                          setLimitInput(formatEarnInputPlain(idleUsdc));
                          setUserEditedLimit(true);
                        }}
                        className="min-h-11 border border-hairline bg-vellum px-2.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-ink-2 hover:border-ink hover:text-ink transition-colors cursor-pointer"
                      >
                        Max idle
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Upfront signature count & step plan BEFORE the first signature starts */}
              {limitPlan.ok ? (
                <div
                  data-testid="earn-signature-plan"
                  className="border border-hairline bg-paper p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.07em]">
                    <span className="text-muted">Before you sign</span>
                    <span className="font-medium text-ink tabular-nums">
                      {limitPlan.signatureCount}{" "}
                      {limitPlan.signatureCount === 1 ? "wallet signature" : "wallet signatures"}
                    </span>
                  </div>
                  <ol className="space-y-1 text-[12.5px] leading-snug text-ink-2">
                    {limitPlan.steps.map((step, idx) => (
                      <li key={step.strategy} className="font-mono text-[11.5px] tabular-nums">
                        {idx + 1}. {step.label}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <div className="border border-hairline bg-paper px-3.5 py-3 space-y-2.5">
                  <p className="font-mono text-[11.5px] leading-relaxed text-ink-2">
                    {limitPlan.reason === "reads-uncertain" &&
                    (strategiesState === "error" || (walletConnected && positionsState === "error"))
                      ? "Retry the failed read before changing Earn limits."
                      : limitPlan.message}
                  </p>
                  {limitPlan.reason === "zenex-has-allocation" &&
                    limitPlan.blockingStrategy &&
                    canExecuteLive && (() => {
                      const zenexRow = summary.rows.find(
                        (r) => r.address === limitPlan.blockingStrategy?.address,
                      );
                      if (!zenexRow || zenexRow.value <= 0n) return null;
                      return (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onWithdrawAll(zenexRow)}
                        >
                          Withdraw all from {zenexRow.name}
                        </Button>
                      );
                    })()}
                </div>
              )}

              {/* Save button or Connect button (no dead buttons) */}
              <div>
                {!walletConnected || !canExecuteLive ? (
                  <Button variant="primary" size="md" onClick={onConnectWallet}>
                    Connect wallet to set limits
                  </Button>
                ) : limitPlan.ok ? (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => onStartLimitPlan(limitPlan.steps)}
                  >
                    Save limits ({limitPlan.signatureCount}{" "}
                    {limitPlan.signatureCount === 1 ? "signature" : "signatures"})
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: RANKED STRATEGIES (getStrategies) + POSITIONS + DEPOSIT / WITHDRAW */}
        <div className="lg:col-span-7 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-label text-muted">Strategies by rank</span>
            <span className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted">
              Rates are simulated
            </span>
          </div>

          {strategiesState === "loading" ? (
            <div role="status" aria-label="Loading Earn strategies" className="space-y-3">
              <ValueSkeleton className="h-20 w-full" />
              <ValueSkeleton className="h-20 w-full" />
            </div>
          ) : strategiesState === "error" && strategiesError ? (
            <ReadErrorStrip message={strategiesError} onRetry={onRetryReads} />
          ) : (
            <div className="space-y-4">
              {walletConnected && positionsState === "error" && positionsError && (
                <ReadErrorStrip message={positionsError} onRetry={onRetryReads} />
              )}

              <div className="divide-y divide-hairline border-y border-hairline">
                {summary.rows.map((row) => {
                  const isDrawerOpen = drawer?.strategyAddress === row.address;
                  const drawerMode = isDrawerOpen ? drawer.mode : null;
                  const hasRemainder =
                    postFullExitStrategy === row.address && remainderCheck.hasRemainder;

                  const depositValidation =
                    drawerMode === "deposit"
                      ? validateStrategyDeposit({
                          amount: parsedDrawerAmount,
                          idleUsdc,
                          row,
                          totalAllocated: summary.totalAllocated,
                          totalCap: summary.currentLimit,
                          readsUncertain,
                        })
                      : null;

                  const withdrawValidation =
                    drawerMode === "withdraw"
                      ? validateStrategyWithdraw({
                          mode: "partial",
                          amount: parsedDrawerAmount,
                          row,
                          readsUncertain,
                        })
                      : null;

                  return (
                    <article
                      key={row.address}
                      data-testid={`earn-strategy-${row.id}`}
                      className="py-4 space-y-3.5"
                    >
                      {/* Top line: Rank + Name + Risk label + Rate with "Simulated" right beside it */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted tabular-nums">
                              RANK #{row.rank}
                            </span>
                            <h4 className="font-display text-[22px] leading-none text-ink">
                              {row.name}
                            </h4>
                            <span className="border border-hairline bg-paper px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.07em] text-ink-2">
                              {row.riskLabel}
                            </span>
                          </div>
                          <a
                            href={contractExplorerUrl(row.address)}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-muted hover:text-ink tabular-nums"
                          >
                            <span>{shortenAddress(row.address, 6, 4)}</span>
                            <ArrowUpRightIcon size={11} />
                          </a>
                        </div>

                        {/* Rate + "Simulated" label directly next to the rate */}
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono text-[16px] font-medium text-ink tabular-nums">
                            {row.rateDisplay}
                          </span>
                          <span className="border border-hairline bg-sim-fill px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.07em] text-sim">
                            Simulated
                          </span>
                        </div>
                      </div>

                      {/* Position metrics (never zeroed on failed read) */}
                      {!walletConnected ? (
                        <p className="font-mono text-[11.5px] text-muted">
                          Connect a wallet to see your {row.name} limit and balance.
                        </p>
                      ) : positionsState === "loading" ? (
                        <ValueSkeleton className="h-10 w-full" />
                      ) : positionsState === "error" ? (
                        <p className="font-mono text-[11.5px] text-ochre-text">
                          Position unavailable until account read succeeds.
                        </p>
                      ) : (
                        <>
                          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[11.5px] tabular-nums">
                            <div>
                              <dt className="text-[10px] uppercase tracking-[0.07em] text-muted">
                                Limit
                              </dt>
                              <dd className="mt-0.5 text-ink font-medium">
                                {row.cap > 0n ? formatEarnUsdc(row.cap) : "Not enabled"}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[10px] uppercase tracking-[0.07em] text-muted">
                                Allocated
                              </dt>
                              <dd className="mt-0.5 text-ink">{formatEarnUsdc(row.allocated)}</dd>
                            </div>
                            <div>
                              <dt className="text-[10px] uppercase tracking-[0.07em] text-muted">
                                Current value
                              </dt>
                              <dd className="mt-0.5 text-ink font-medium">
                                {formatEarnUsdc(row.value)}
                              </dd>
                            </div>
                          </dl>

                          {/* Post full-exit dust remainder banner */}
                          {hasRemainder && (
                            <div
                              data-testid={`earn-remainder-${row.id}`}
                              role="status"
                              className="border border-ochre-text/45 bg-warn-fill/55 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="space-y-0.5">
                                <span className="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ochre-text">
                                  Remainder after withdraw all
                                </span>
                                <p className="font-mono text-[12px] text-ink tabular-nums">
                                  {formatEarnUsdc(remainderCheck.value)} accrued before ledger
                                  close.
                                </p>
                              </div>
                              {canExecuteLive ? (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => onWithdrawAll(row)}
                                >
                                  Collect remainder
                                </Button>
                              ) : (
                                <Button variant="secondary" size="sm" onClick={onConnectWallet}>
                                  Connect wallet
                                </Button>
                              )}
                            </div>
                          )}

                          {/* Action row */}
                          <div className="flex flex-wrap items-center gap-2">
                            {row.enabled ? (
                              <Button
                                variant={drawerMode === "deposit" ? "primary" : "secondary"}
                                size="sm"
                                disabled={!canExecuteLive || idleUsdc <= 0n || row.remainingCap <= 0n}
                                disabledReason={
                                  !canExecuteLive
                                    ? "Connect a live wallet on testnet."
                                    : idleUsdc <= 0n
                                      ? "No idle USDC available after Protect buffer."
                                      : "Strategy limit is full."
                                }
                                onClick={() => openStrategyDrawer(row, "deposit")}
                              >
                                Deposit
                              </Button>
                            ) : (
                              <span className="font-mono text-[11px] text-muted">
                                Set a limit to deposit into {row.name}.
                              </span>
                            )}

                            {row.value > 0n && (
                              <>
                                <Button
                                  variant={drawerMode === "withdraw" ? "primary" : "secondary"}
                                  size="sm"
                                  disabled={!canExecuteLive}
                                  disabledReason="Connect a live wallet on testnet."
                                  onClick={() => openStrategyDrawer(row, "withdraw")}
                                >
                                  Withdraw
                                </Button>
                                <Button
                                  variant="quiet"
                                  size="sm"
                                  disabled={!canExecuteLive}
                                  disabledReason="Connect a live wallet on testnet."
                                  onClick={() => onWithdrawAll(row)}
                                >
                                  Withdraw all
                                </Button>
                              </>
                            )}
                          </div>

                          {/* Inline Deposit / Partial Withdraw drawer */}
                          {isDrawerOpen && drawerMode && (
                            <div className="border border-hairline bg-paper p-3.5 space-y-3">
                              <div className="flex flex-wrap items-end gap-2.5">
                                <div className="flex-1 min-w-[180px] space-y-1">
                                  <label
                                    htmlFor={`earn-amt-${row.id}`}
                                    className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted"
                                  >
                                    {drawerMode === "deposit"
                                      ? `Deposit to ${row.name} (test USDC)`
                                      : `Withdraw from ${row.name} (test USDC)`}
                                  </label>
                                  <input
                                    id={`earn-amt-${row.id}`}
                                    type="text"
                                    inputMode="decimal"
                                    value={drawerAmountInput}
                                    onChange={(e) => setDrawerAmountInput(e.target.value)}
                                    className="h-10 w-full border border-hairline bg-vellum px-3 font-mono text-[13.5px] text-ink tabular-nums focus:border-ink"
                                  />
                                </div>
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={
                                    drawerMode === "deposit"
                                      ? !depositValidation?.ok
                                      : !withdrawValidation?.ok
                                  }
                                  onClick={() => {
                                    if (parsedDrawerAmount === null || parsedDrawerAmount <= 0n) {
                                      return;
                                    }
                                    if (drawerMode === "deposit") {
                                      onDeposit(row, parsedDrawerAmount);
                                    } else {
                                      onWithdrawPartial(row, parsedDrawerAmount);
                                    }
                                  }}
                                >
                                  {drawerMode === "deposit"
                                    ? "Review deposit"
                                    : "Review withdrawal"}
                                </Button>
                              </div>

                              {drawerMode === "deposit" && depositValidation && !depositValidation.ok && (
                                <p className="font-mono text-[11px] text-oxblood">
                                  {depositValidation.message}
                                </p>
                              )}
                              {drawerMode === "withdraw" &&
                                withdrawValidation &&
                                !withdrawValidation.ok && (
                                  <p className="font-mono text-[11px] text-oxblood">
                                    {withdrawValidation.message}
                                  </p>
                                )}
                            </div>
                          )}
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
