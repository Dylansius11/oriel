"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import {
  useDevStateParam,
  useOrielBalances,
  useOrielLenderPosition,
  useOrielManifest,
  useOrielPool,
  useOwnerCallAction,
  usePreviewQueryParam,
} from "../../lib/data/hooks";
import { V03_MANIFEST } from "../../lib/data/v03-proofs";
import { useWallet } from "../../lib/data/wallet-context";
import {
  computeBorrowAprBps,
  computeRepayShortfall,
  computeSupplyAprBps,
  computeWithdrawLimits,
  formatAmount7Plain,
  formatExactUsdcShortfall,
} from "../../lib/data/wave1-logic";
import { formatBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { RegistrationFrame } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowRightIcon } from "../ui/Icons";
import { ReadErrorStrip, ValueSkeleton } from "../ui/LiveDataPrimitives";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { InteractiveKinkDesk } from "./InteractiveKinkDesk";
import {
  buildPreviewOwnerCallState,
  type OwnerCallPreviewMode,
  OwnerCallSheet,
} from "./OwnerCallSheet";

type PoolAction = "deposit" | "withdraw";

const PREVIEW_MODES: ReadonlyArray<OwnerCallPreviewMode> = [
  "ready",
  "refused",
  "signing",
  "submitting",
  "landed",
  "timeout",
];

export interface PoolPanelProps {
  manifest: ArtManifest;
}

/**
 * Engraved Lending Pool Screen (/app/earn):
 * - In testnet mode: pool totals from poolState(), lender position from getLenderPosition(),
 *   wallet test USDC from getBalances(), deposit & withdraw through the shared OwnerCallSheet.
 *   Explains plainly where interest comes from (borrowed share + current borrow rate), and
 *   reports exact withdrawable cash when the pool lacks free liquidity.
 * - In fixture mode: preserves Demo data preview cleanly.
 */
export function PoolPanel({ manifest }: PoolPanelProps) {
  const devState = useDevStateParam();
  const sheetParam = usePreviewQueryParam("sheet");
  const { mode: dataMode, activeBeat } = useAppSession();
  const { session, isFixtureSession, openModal } = useWallet();
  const protocolManifest = useOrielManifest();
  const poolQuery = useOrielPool(activeBeat);

  const isLiveMode = dataMode === "testnet";
  const hasLiveWallet = isLiveMode && Boolean(session) && !isFixtureSession;

  const lenderPosQuery = useOrielLenderPosition(hasLiveWallet ? session?.owner : null);
  const walletBalancesQuery = useOrielBalances(hasLiveWallet ? session?.owner : null);
  const ownerCall = useOwnerCallAction();
  const { push } = useToast();

  const [actionMode, setActionMode] = useState<PoolAction>("deposit");
  const [amountInput, setAmountInput] = useState(isLiveMode ? "1000" : "250000");
  const [userEdited, setUserEdited] = useState(false);
  const [withdrawAllMode, setWithdrawAllMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewDismissed, setPreviewDismissed] = useState(false);

  const pool = poolQuery.data;
  const poolLoading = isLiveMode && poolQuery.isLoading;
  const poolError = isLiveMode && poolQuery.isError;
  const positionLoading = hasLiveWallet && (lenderPosQuery.isLoading || walletBalancesQuery.isLoading);
  const positionError = hasLiveWallet && (lenderPosQuery.isError || walletBalancesQuery.isError);

  const retryReads = () => {
    void Promise.all([
      poolQuery.refetch(),
      hasLiveWallet ? lenderPosQuery.refetch() : Promise.resolve(),
      hasLiveWallet ? walletBalancesQuery.refetch() : Promise.resolve(),
    ]);
  };

  useEffect(() => {
    if (devState === "cash-limited") {
      setActionMode("withdraw");
      setWithdrawAllMode(false);
      setUserEdited(true);
      setAmountInput("1500000");
    } else if (devState === "deposited") {
      setActionMode("deposit");
      setUserEdited(true);
      setAmountInput("250000");
    }
  }, [devState]);

  const walletUsdcRaw: bigint | null = hasLiveWallet
    ? (walletBalancesQuery.data?.usdc ?? null)
    : null;
  const walletNeedsUsdcTrustline =
    hasLiveWallet && !walletBalancesQuery.isLoading && walletBalancesQuery.data?.usdc === null;

  const positionValueRaw: bigint = hasLiveWallet ? (lenderPosQuery.data?.value ?? 0n) : 0n;
  const positionSharesRaw: bigint = hasLiveWallet ? (lenderPosQuery.data?.lpShares ?? 0n) : 0n;

  // Initialize sensible live deposit default from actual wallet balance
  useEffect(() => {
    if (!isLiveMode || userEdited || actionMode !== "deposit") return;
    if (walletUsdcRaw !== null && walletUsdcRaw > 0n) {
      const half = walletUsdcRaw / 2n;
      const target = half > 0n ? half : walletUsdcRaw;
      setAmountInput(
        formatUnits(target, { decimals: 7, maxFractionDigits: 2 }).replaceAll(",", ""),
      );
    }
  }, [actionMode, isLiveMode, userEdited, walletUsdcRaw]);

  const cash = pool?.cash ?? (isLiveMode ? 0n : 10_000_000_000_000n);
  const borrows = pool?.borrows ?? (isLiveMode ? 0n : 10_000_000_000_000n);
  const availableCash = pool?.availableCash ?? cash;
  const reserves = pool?.reserves ?? (isLiveMode ? 0n : 25_000_000_000n);
  const totalSupplied = cash + borrows;
  const utilizationBps = pool?.utilizationBps ?? (isLiveMode ? 0 : 5000);
  const borrowAprBps = pool?.aprBps ?? (isLiveMode ? 0 : 500);
  const manifestParams = isLiveMode ? V03_MANIFEST.params : protocolManifest.params;
  const reserveFactorBps = manifestParams.reserve_bps;
  const baseBps = manifestParams.base_bps;
  const slope1Bps = manifestParams.slope1_bps;
  const slope2Bps = manifestParams.slope2_bps;
  const kinkBps = manifestParams.kink_bps;

  const supplyAprBps = computeSupplyAprBps(borrowAprBps, utilizationBps, reserveFactorBps);

  const parsedInput = useMemo(() => parseUnits(amountInput, 7) ?? 0n, [amountInput]);
  const effectiveWithdrawTarget = withdrawAllMode ? positionValueRaw : parsedInput;
  const effectiveTradeAmount =
    actionMode === "withdraw" ? effectiveWithdrawTarget : parsedInput;

  const withdrawLimits = useMemo(
    () =>
      computeWithdrawLimits({
        requested: parsedInput,
        allMode: withdrawAllMode,
        positionValue: hasLiveWallet ? positionValueRaw : availableCash + 5_000_000_000_000n,
        availableCash,
      }),
    [availableCash, hasLiveWallet, parsedInput, positionValueRaw, withdrawAllMode],
  );

  const depositShortfall =
    hasLiveWallet && actionMode === "deposit" && !walletBalancesQuery.isLoading
      ? computeRepayShortfall(parsedInput, walletUsdcRaw)
      : 0n;

  const exceedsCash = actionMode === "withdraw" && withdrawLimits.exceedsPoolCash;
  const exceedsPosition =
    hasLiveWallet && actionMode === "withdraw" && withdrawLimits.exceedsPosition;
  const hasNoPositionToWithdraw =
    hasLiveWallet && actionMode === "withdraw" && positionValueRaw <= 0n;

  const validTrade =
    effectiveTradeAmount > 0n &&
    !exceedsCash &&
    !exceedsPosition &&
    depositShortfall === 0n &&
    !poolLoading &&
    !poolError;

  const projCash = validTrade
    ? actionMode === "deposit"
      ? cash + effectiveTradeAmount
      : cash > effectiveTradeAmount
        ? cash - effectiveTradeAmount
        : 0n
    : cash;
  const projTotal = projCash + borrows;
  const projUtilPct =
    projTotal > 0n
      ? Math.min(100, (Number(borrows) / Number(projTotal)) * 100)
      : utilizationBps / 100;
  const projUtilBps =
    projTotal > 0n ? Math.floor((Number(borrows) / Number(projTotal)) * 10_000) : utilizationBps;
  const projBorrowAprBps = computeBorrowAprBps(projUtilPct, {
    baseBps,
    slope1Bps,
    slope2Bps,
    kinkBps,
  });
  const projSupplyAprBps = computeSupplyAprBps(projBorrowAprBps, projUtilBps, reserveFactorBps);

  // Quote LP shares minted or redeemed using live lpShareSupply when available
  const lpShareSupply = pool?.lpShareSupply ?? 0n;
  const estimatedLpShares = useMemo(() => {
    if (effectiveTradeAmount <= 0n) return 0n;
    if (actionMode === "withdraw" && withdrawAllMode) return positionSharesRaw;
    if (lpShareSupply > 0n && totalSupplied > 0n) {
      return (effectiveTradeAmount * lpShareSupply) / totalSupplied;
    }
    return effectiveTradeAmount;
  }, [actionMode, effectiveTradeAmount, lpShareSupply, positionSharesRaw, totalSupplied, withdrawAllMode]);

  const submitAction = () => {
    if (isLiveMode) {
      if (!session || isFixtureSession) {
        openModal();
        return;
      }
      if (actionMode === "deposit") {
        void ownerCall.simulate({
          kind: "pool_deposit",
          amount: amountInput,
        });
      } else if (withdrawAllMode) {
        void ownerCall.simulate({
          kind: "pool_withdraw",
          all: true,
          expectedDisplay: formatUsdc(positionValueRaw, 2),
        });
      } else {
        void ownerCall.simulate({
          kind: "pool_withdraw",
          amount: amountInput,
        });
      }
      return;
    }

    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      push({
        title:
          actionMode === "deposit"
            ? `Simulated deposit: ${formatUsdc(parsedInput, 0)}`
            : `Simulated withdrawal: ${formatUsdc(parsedInput, 0)}`,
        description: "Demo data preview. Connect a wallet to interact with live pool shares.",
        tone: "ok",
      });
    }, 360);
  };

  const previewState =
    !previewDismissed &&
    sheetParam &&
    PREVIEW_MODES.includes(sheetParam as OwnerCallPreviewMode)
      ? buildPreviewOwnerCallState(sheetParam as OwnerCallPreviewMode)
      : null;

  const activeSheetState = ownerCall.state.phase !== "idle" ? ownerCall.state : previewState;

  return (
    <div className="space-y-5">
      {poolError && (
        <ReadErrorStrip
          message="Could not read live lending pool totals from Stellar Testnet."
          onRetry={retryReads}
        />
      )}

      {/* Basalt Pool Summary Plate */}
      <RegistrationFrame
        surface="basalt"
        tickTone="gilt"
        data-surface="basalt"
        className="bg-basalt space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5">
            <span className="font-mono-label text-bone-muted">
              TEST USDC LENDING POOL · VARIABLE RATE
            </span>
            <h1 className="font-display text-[clamp(30px,3.2vw,44px)] leading-tight text-bone">
              Implied supply{" "}
              {poolLoading ? (
                <ValueSkeleton surface="dark" className="h-9 w-24" />
              ) : (
                <span className="text-gilt-200 tabular-nums">{formatBps(supplyAprBps)}</span>
              )}
            </h1>
            <p className="text-[13.5px] text-bone-muted max-w-[60ch]">
              {poolLoading ? (
                <ValueSkeleton surface="dark" className="h-4 w-80" />
              ) : (
                <>
                  Interest comes from active borrowers:{" "}
                  <strong className="font-medium text-bone tabular-nums">
                    ${formatUnits(borrows, { maxFractionDigits: 0 })}
                  </strong>{" "}
                  of{" "}
                  <strong className="font-medium text-bone tabular-nums">
                    ${formatUnits(totalSupplied, { maxFractionDigits: 0 })}
                  </strong>{" "}
                  ({formatBps(utilizationBps)} utilized) is borrowed at{" "}
                  <strong className="font-medium text-gilt-200 tabular-nums">
                    {formatBps(borrowAprBps)}
                  </strong>{" "}
                  borrow APR. Variable rate, not promised yield.
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-4 border-t lg:border-t-0 lg:border-l border-bone/12 pt-4 lg:pt-0 lg:pl-7 shrink-0">
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Supplied
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[19px] font-medium text-bone tabular-nums">
                {poolLoading ? (
                  <ValueSkeleton surface="dark" className="h-5 w-20" />
                ) : (
                  <Odometer
                    value={`$${formatUnits(totalSupplied, { maxFractionDigits: 0 })}`}
                    triggerOnView={false}
                  />
                )}
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Borrowed
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[19px] font-medium text-bone tabular-nums">
                {poolLoading ? (
                  <ValueSkeleton surface="dark" className="h-5 w-20" />
                ) : (
                  <Odometer
                    value={`$${formatUnits(borrows, { maxFractionDigits: 0 })}`}
                    triggerOnView={false}
                  />
                )}
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Free cash
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[19px] font-medium text-ok-dark tabular-nums">
                {poolLoading ? (
                  <ValueSkeleton surface="dark" className="h-5 w-20" />
                ) : (
                  <Odometer
                    value={`$${formatUnits(availableCash, { maxFractionDigits: 0 })}`}
                    triggerOnView={false}
                  />
                )}
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Borrow APR
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[19px] font-medium text-gilt-200 tabular-nums">
                {poolLoading ? (
                  <ValueSkeleton surface="dark" className="h-5 w-14" />
                ) : (
                  formatBps(borrowAprBps)
                )}
              </span>
            </div>
          </div>
        </div>
      </RegistrationFrame>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7">
          <InteractiveKinkDesk
            manifest={manifest}
            cash={cash}
            borrows={borrows}
            reserves={reserves}
            utilizationBps={utilizationBps}
            borrowAprBps={borrowAprBps}
            reserveFactorBps={reserveFactorBps}
            baseBps={baseBps}
            slope1Bps={slope1Bps}
            slope2Bps={slope2Bps}
            kinkBps={kinkBps}
            tradeMode={actionMode}
            tradeAmount={effectiveTradeAmount}
            exceedsCash={exceedsCash}
          />
        </div>

        <aside className="xl:col-span-5 space-y-5">
          {/* Live Lender Position Ledger (testnet mode) */}
          {isLiveMode && (
            <RegistrationFrame surface="vellum" className="space-y-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono-label text-muted">YOUR LENDING POSITION</span>
                {hasLiveWallet && (
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {positionLoading ? (
                      <ValueSkeleton className="h-3.5 w-16" />
                    ) : (
                      `${formatUnits(positionSharesRaw, { maxFractionDigits: 2 })} oLP`
                    )}
                  </span>
                )}
              </div>

              {!hasLiveWallet ? (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[13.5px] text-ink-2">
                    Connect your Stellar wallet to see your pool position and supply test USDC.
                  </p>
                  <Button variant="primary" size="sm" onClick={openModal}>
                    Connect wallet
                  </Button>
                </div>
              ) : positionError ? (
                <ReadErrorStrip
                  message="Could not read your lending position or wallet test USDC balance."
                  onRetry={retryReads}
                />
              ) : (
                <div className="grid grid-cols-2 border border-hairline divide-x divide-hairline bg-paper">
                  <div className="p-3.5">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                      Supplied value
                    </span>
                    <span className="mt-1 block font-mono text-[18px] font-medium text-ink tabular-nums">
                      {positionLoading ? (
                        <ValueSkeleton className="h-5 w-24" />
                      ) : (
                        `$${formatUnits(positionValueRaw, { maxFractionDigits: 2 })}`
                      )}
                    </span>
                    <span className="block font-mono text-[10.5px] text-muted">test USDC</span>
                  </div>
                  <div className="p-3.5">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                      Wallet balance
                    </span>
                    <span className="mt-1 block font-mono text-[18px] font-medium text-ink tabular-nums">
                      {positionLoading ? (
                        <ValueSkeleton className="h-5 w-24" />
                      ) : walletUsdcRaw === null ? (
                        "No trustline"
                      ) : (
                        `$${formatUnits(walletUsdcRaw, { maxFractionDigits: 2 })}`
                      )}
                    </span>
                    <span className="block font-mono text-[10.5px] text-muted">test USDC</span>
                  </div>
                </div>
              )}

              {walletNeedsUsdcTrustline && (
                <p className="font-mono text-[11px] text-ink-2">
                  Add test token trustlines in{" "}
                  <Link href="/app" className="text-ink underline underline-offset-4 hover:text-gilt-600">
                    Move in
                  </Link>{" "}
                  before supplying test USDC.
                </p>
              )}
            </RegistrationFrame>
          )}

          {/* Deposit / Withdraw Ticket */}
          <RegistrationFrame surface="vellum" className="space-y-5">
            {/* Hairline Tab Strip */}
            <div className="grid grid-cols-2 border-b border-hairline" role="tablist">
              {(["deposit", "withdraw"] as const).map((tabId) => {
                const active = actionMode === tabId;
                return (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActionMode(tabId);
                      setWithdrawAllMode(false);
                    }}
                    className={cn(
                      "pb-3 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] border-b-2 transition-colors duration-[var(--d-press)] cursor-pointer",
                      active
                        ? "border-ink text-ink"
                        : "border-transparent text-muted hover:text-ink",
                    )}
                  >
                    {tabId === "deposit" ? "Deposit" : "Withdraw"}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="pool-amount-input"
                  className="font-mono-label text-muted"
                >
                  {actionMode === "deposit" ? "DEPOSIT AMOUNT" : "WITHDRAW AMOUNT"}
                </label>
                <div className="flex items-center gap-1.5">
                  {actionMode === "deposit" ? (
                    hasLiveWallet && walletUsdcRaw !== null && walletUsdcRaw > 0n ? (
                      [
                        { label: "25%", raw: walletUsdcRaw / 4n },
                        { label: "50%", raw: walletUsdcRaw / 2n },
                        { label: "Max", raw: walletUsdcRaw },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setUserEdited(true);
                            setAmountInput(formatAmount7Plain(preset.raw));
                          }}
                          className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))
                    ) : (
                      (isLiveMode ? ["500", "1000", "2500"] : ["100000", "250000", "500000"]).map(
                        (val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => {
                              setUserEdited(true);
                              setAmountInput(val);
                            }}
                            className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink cursor-pointer"
                          >
                            {Number(val) >= 1000 ? `$${Number(val) / 1000}k` : `$${val}`}
                          </button>
                        ),
                      )
                    )
                  ) : hasLiveWallet ? (
                    <>
                      <button
                        type="button"
                        disabled={positionValueRaw <= 0n}
                        onClick={() => {
                          setWithdrawAllMode(false);
                          setUserEdited(true);
                          setAmountInput(formatAmount7Plain(positionValueRaw / 2n));
                        }}
                        className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink disabled:opacity-40 cursor-pointer"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        aria-pressed={withdrawAllMode}
                        disabled={positionValueRaw <= 0n}
                        onClick={() => {
                          setWithdrawAllMode(true);
                          setUserEdited(true);
                        }}
                        className={cn(
                          "rounded-[var(--r-xs)] border px-2 py-1 font-mono text-[11px] transition-colors disabled:opacity-40 cursor-pointer",
                          withdrawAllMode
                            ? "border-ink bg-ink text-bone"
                            : "border-hairline bg-paper text-ink hover:border-ink",
                        )}
                      >
                        All
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setUserEdited(true);
                        setAmountInput(
                          formatUnits(availableCash, {
                            decimals: 7,
                            maxFractionDigits: 0,
                          }).replaceAll(",", ""),
                        );
                      }}
                      className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink cursor-pointer"
                    >
                      Max ${formatUnits(availableCash, { maxFractionDigits: 0 })}
                    </button>
                  )}
                </div>
              </div>

              {actionMode === "withdraw" && withdrawAllMode ? (
                <div className="rounded-[var(--r-xs)] border border-ink bg-paper px-3.5 py-3 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-[26px] leading-none text-ink">
                      Full position
                    </span>
                    <button
                      type="button"
                      onClick={() => setWithdrawAllMode(false)}
                      className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted underline underline-offset-4 hover:text-ink cursor-pointer"
                    >
                      Enter amount
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-ink-2 tabular-nums">
                    Redeems all {formatUnits(positionSharesRaw, { maxFractionDigits: 2 })} oLP
                    (approx. {formatUsdc(positionValueRaw, 2)}).
                  </p>
                </div>
              ) : (
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-[var(--r-xs)] border bg-paper px-3.5 py-2.5 transition-colors",
                    exceedsCash || exceedsPosition || depositShortfall > 0n
                      ? "border-oxblood"
                      : "border-hairline focus-within:border-ink",
                  )}
                >
                  <span className="font-display-num text-[28px] text-muted">$</span>
                  <input
                    id="pool-amount-input"
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    value={amountInput}
                    onChange={(e) => {
                      setWithdrawAllMode(false);
                      setUserEdited(true);
                      setAmountInput(e.target.value);
                    }}
                    className="w-full min-w-0 bg-transparent font-display-num text-[36px] leading-none text-ink focus:outline-none"
                  />
                  <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted shrink-0">
                    {isLiveMode ? "test USDC" : "USDC"}
                  </span>
                </div>
              )}

              {/* Pre-sign warnings: PoolCashLow, exceeds position, or insufficient wallet USDC */}
              {exceedsCash && (
                <div
                  role="alert"
                  className="border border-oxblood/45 bg-danger-fill/60 px-3.5 py-2.5 space-y-2 font-mono text-[11.5px] text-ink tabular-nums"
                >
                  <p>
                    <strong className="text-oxblood">PoolCashLow (#304)</strong> ·{" "}
                    {formatUsdc(borrows, 2)} is currently borrowed.{" "}
                    {hasLiveWallet
                      ? `Only ${formatUsdc(availableCash, 2)} in free cash is available; you can withdraw up to ${formatUsdc(withdrawLimits.maxWithdrawableNow, 2)} now.`
                      : `Up to ${formatUsdc(availableCash, 2)} in free pool cash can be withdrawn now.`}
                  </p>
                  {withdrawLimits.maxWithdrawableNow > 0n && (
                    <button
                      type="button"
                      onClick={() => {
                        setWithdrawAllMode(false);
                        setUserEdited(true);
                        setAmountInput(formatAmount7Plain(withdrawLimits.maxWithdrawableNow));
                      }}
                      className="rounded-[var(--r-xs)] bg-oxblood px-2.5 py-1 text-[10.5px] uppercase tracking-[0.06em] text-bone hover:bg-oxblood-deep cursor-pointer"
                    >
                      Set to {formatUsdc(withdrawLimits.maxWithdrawableNow, 2)}
                    </button>
                  )}
                </div>
              )}

              {exceedsPosition && !exceedsCash && (
                <p
                  role="alert"
                  className="border border-oxblood/40 bg-danger-fill/60 px-3 py-2 font-mono text-[11.5px] text-ink tabular-nums"
                >
                  Amount exceeds your supplied position of {formatUsdc(positionValueRaw, 2)}.
                </p>
              )}

              {depositShortfall > 0n && (
                <p
                  role="alert"
                  className="border border-oxblood/40 bg-danger-fill/60 px-3 py-2 font-mono text-[11.5px] text-ink tabular-nums"
                >
                  <strong className="text-oxblood">Insufficient wallet balance.</strong> Missing{" "}
                  {formatExactUsdcShortfall(depositShortfall)} in your wallet.
                </p>
              )}

              {hasNoPositionToWithdraw && (
                <p className="font-mono text-[11.5px] text-muted">
                  You do not have an active lending position to withdraw yet.
                </p>
              )}
            </div>

            <dl className="divide-y divide-hairline border-y border-hairline text-[13px]">
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Utilization after</dt>
                <dd className="font-mono font-medium text-ink tabular-nums">
                  {poolLoading ? (
                    <ValueSkeleton className="h-4 w-16" />
                  ) : (
                    <>
                      {formatBps(utilizationBps)}{" "}
                      {validTrade && projUtilBps !== utilizationBps && (
                        <span className={actionMode === "deposit" ? "text-ok" : "text-ochre-text"}>
                          {" "}
                          → {formatBps(projUtilBps)}
                        </span>
                      )}
                    </>
                  )}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">
                  {actionMode === "deposit" ? "Estimated LP shares" : "LP shares redeemed"}
                </dt>
                <dd className="font-mono font-medium text-ink tabular-nums">
                  {formatUnits(estimatedLpShares, { maxFractionDigits: 2 })} oLP
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Implied supply APR</dt>
                <dd className="font-mono font-medium text-gilt-600 tabular-nums">
                  {poolLoading ? (
                    <ValueSkeleton className="h-4 w-14" />
                  ) : (
                    <>
                      {formatBps(supplyAprBps)}
                      {validTrade && projSupplyAprBps !== supplyAprBps && (
                        <span className={actionMode === "deposit" ? "text-muted" : "text-ok"}>
                          {" "}
                          → {formatBps(projSupplyAprBps)}
                        </span>
                      )}
                    </>
                  )}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Reserves</dt>
                <dd className="font-mono text-ink tabular-nums">
                  {poolLoading ? <ValueSkeleton className="h-4 w-20" /> : formatUsdc(reserves, 2)}
                </dd>
              </div>
            </dl>

            <Button
              variant="primary"
              size="lg"
              loading={busy}
              disabled={
                isLiveMode && !hasLiveWallet
                  ? false
                  : !validTrade || hasNoPositionToWithdraw
              }
              disabledReason={
                hasNoPositionToWithdraw
                  ? "No lending position to withdraw."
                  : depositShortfall > 0n
                    ? `Missing ${formatExactUsdcShortfall(depositShortfall)} in your wallet.`
                    : exceedsPosition
                      ? "Exceeds your supplied position."
                      : exceedsCash
                        ? `Only ${formatUsdc(withdrawLimits.maxWithdrawableNow, 2)} available to withdraw now.`
                        : "Enter an amount above $0."
              }
              onClick={submitAction}
              className="w-full"
            >
              {isLiveMode && !hasLiveWallet ? (
                <>
                  Connect wallet to {actionMode}
                  <ArrowRightIcon size={14} />
                </>
              ) : actionMode === "deposit" ? (
                `Deposit ${formatUsdc(parsedInput, 2)}`
              ) : withdrawAllMode ? (
                `Withdraw full position (${formatUsdc(positionValueRaw, 2)})`
              ) : (
                `Withdraw ${formatUsdc(parsedInput, 2)}`
              )}
            </Button>
          </RegistrationFrame>
        </aside>
      </div>

      {/* Shared Review / Refusal / Signing / Receipt Sheet */}
      {activeSheetState && (
        <OwnerCallSheet
          state={activeSheetState}
          onApprove={() => {
            if (ownerCall.state.phase !== "idle") {
              void ownerCall.approveAndSubmit();
            }
          }}
          onCancel={() => {
            if (ownerCall.state.phase !== "idle") {
              ownerCall.cancel();
            } else {
              setPreviewDismissed(true);
            }
          }}
        />
      )}
    </div>
  );
}
