"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { useDevStateParam, useOrielManifest, useOrielPool } from "../../lib/data/hooks";
import { formatBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { Button } from "../ui/Button";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { InteractiveKinkDesk } from "./InteractiveKinkDesk";

type PoolAction = "deposit" | "withdraw";

export interface PoolPanelProps {
  manifest: ArtManifest;
}

/**
 * Simple, High-Contrast Earn Screen (/app/earn):
 * - Top Dark Basalt Pool Hero Banner showing Implied Supply APR, Total Pool, Ready Cash, and Active Loans.
 * - Left 7 cols: Interactive Pool Breakdown Tank + Scrubbable Interest Curve + 3-Layer Safety Cards.
 * - Right 5 cols: Crisp White Deposit / Withdraw Card with live impact summary.
 */
export function PoolPanel({ manifest }: PoolPanelProps) {
  const devState = useDevStateParam();
  const { activeBeat } = useAppSession();
  const protocolManifest = useOrielManifest();
  const { data: pool } = useOrielPool(activeBeat);
  const { push } = useToast();

  const [mode, setMode] = useState<PoolAction>("deposit");
  const [amountInput, setAmountInput] = useState("250000");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (devState === "cash-limited") {
      setMode("withdraw");
      setAmountInput("1500000");
    } else if (devState === "deposited") {
      setMode("deposit");
      setAmountInput("250000");
    }
  }, [devState]);

  const cash = pool?.cash ?? 10_000_000_000_000n;
  const borrows = pool?.borrows ?? 10_000_000_000_000n;
  const availableCash = pool?.availableCash ?? cash;
  const reserves = pool?.reserves ?? 25_000_000_000n;
  const totalSupplied = cash + borrows;
  const utilizationBps = pool?.utilizationBps ?? 5000;
  const borrowAprBps = pool?.aprBps ?? 500;
  const reserveFactorBps = protocolManifest.params.reserve_bps;
  const kinkBps = protocolManifest.params.kink_bps;

  const supplyAprBps = Math.floor(
    (borrowAprBps * utilizationBps * (10_000 - reserveFactorBps)) / 100_000_000,
  );

  const parsedAmount = parseUnits(amountInput, 7) ?? 0n;
  const exceedsCash = mode === "withdraw" && parsedAmount > availableCash;

  const validTrade = parsedAmount > 0n && !exceedsCash;
  const projCash = validTrade
    ? mode === "deposit"
      ? cash + parsedAmount
      : cash > parsedAmount
        ? cash - parsedAmount
        : 0n
    : cash;
  const projTotal = projCash + borrows;
  const projUtilBps =
    projTotal > 0n ? Math.round((Number(borrows) / Number(projTotal)) * 10_000) : utilizationBps;

  const submitAction = () => {
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      push({
        title:
          mode === "deposit"
            ? `Simulated deposit: ${formatUsdc(parsedAmount, 0)}`
            : `Simulated withdrawal: ${formatUsdc(parsedAmount, 0)}`,
        description:
          "Demo data preview. Connect Freighter on testnet to mint or redeem live LP shares.",
        tone: "ok",
      });
    }, 520);
  };

  return (
    <div className="space-y-6">
      {/* DARK BASALT POOL OVERVIEW BANNER */}
      <section
        data-surface="basalt"
        className="rounded-[20px] bg-basalt text-bone p-6 sm:p-8 shadow-[var(--shadow-basalt)]"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2">
            <span className="inline-flex rounded-full bg-bone/10 px-3 py-1 text-[12px] font-medium text-gilt-200">
              Variable-Rate Lending Pool . Simulated USDC
            </span>
            <h1 className="font-display text-[clamp(32px,3.6vw,48px)] leading-tight text-bone">
              Lend USDC &amp; earn{" "}
              <span className="text-gilt-200">{formatBps(supplyAprBps)}</span> implied APR
            </h1>
            <p className="text-[14.5px] text-bone/70 max-w-[58ch]">
              Supply USDC for borrowers backed by self-custodied fund shares. Rates adjust
              automatically with demand (not a fixed or promised yield).
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 border-t lg:border-t-0 lg:border-l border-bone/12 pt-4 lg:pt-0 lg:pl-7 shrink-0">
            <div>
              <span className="block text-[12.5px] text-bone/65">Total pool</span>
              <span className="mt-1 block text-[19px] sm:text-[22px] font-semibold text-bone tabular-nums">
                <Odometer
                  value={`$${formatUnits(totalSupplied, { maxFractionDigits: 0 })}`}
                  triggerOnView={false}
                />
              </span>
            </div>
            <div>
              <span className="block text-[12.5px] text-bone/65">Ready cash</span>
              <span className="mt-1 block text-[19px] sm:text-[22px] font-semibold text-[#86efac] tabular-nums">
                <Odometer
                  value={`$${formatUnits(availableCash, { maxFractionDigits: 0 })}`}
                  triggerOnView={false}
                />
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="block text-[12.5px] text-bone/65">Borrow APR</span>
              <span className="mt-1 block text-[19px] sm:text-[22px] font-semibold text-gilt-200 tabular-nums">
                {formatBps(borrowAprBps)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN 2-COLUMN WORKSPACE: VISUAL CURVE & TANK (7 COLS) + SIMPLE TICKET (5 COLS) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7">
          <InteractiveKinkDesk
            manifest={manifest}
            cash={cash}
            borrows={borrows}
            reserves={reserves}
            utilizationBps={utilizationBps}
            borrowAprBps={borrowAprBps}
            reserveFactorBps={reserveFactorBps}
            kinkBps={kinkBps}
            tradeMode={mode}
            tradeAmount={parsedAmount}
            exceedsCash={exceedsCash}
          />
        </div>

        <aside className="xl:col-span-5 rounded-[20px] border border-hairline bg-vellum p-6 space-y-6">
          {/* Clean Rounded Deposit / Withdraw Toggle */}
          <div className="grid grid-cols-2 rounded-full bg-paper p-1" role="tablist">
            {(["deposit", "withdraw"] as const).map((tabId) => {
              const active = mode === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMode(tabId)}
                  className={cn(
                    "h-10 rounded-full text-[14px] font-semibold transition-colors cursor-pointer",
                    active ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
                  )}
                >
                  {tabId === "deposit" ? "Deposit USDC" : "Withdraw USDC"}
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="pool-amount-input" className="text-[14.5px] font-semibold text-ink">
                {mode === "deposit" ? "Amount to deposit" : "Amount to withdraw"}
              </label>
              <div className="flex items-center gap-1.5">
                {mode === "deposit" ? (
                  ["100000", "250000", "500000"].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAmountInput(val)}
                      className="rounded-full border border-hairline bg-paper px-2.5 py-1 text-[12px] font-medium text-ink hover:border-ink/50 cursor-pointer"
                    >
                      ${Number(val) / 1000}k
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountInput(
                        formatUnits(availableCash, {
                          decimals: 7,
                          maxFractionDigits: 0,
                        }).replaceAll(",", ""),
                      )
                    }
                    className="rounded-full bg-gilt-50 px-3 py-1 text-[12px] font-semibold text-gilt-800 hover:bg-gilt-200/60 cursor-pointer"
                  >
                    Max ${formatUnits(availableCash, { maxFractionDigits: 0 })}
                  </button>
                )}
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-2 rounded-[14px] border-2 bg-paper px-4 py-3 transition-colors",
                exceedsCash ? "border-danger" : "border-hairline focus-within:border-ink",
              )}
            >
              <span className="font-display-num text-[30px] text-muted">$</span>
              <input
                id="pool-amount-input"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-w-0 bg-transparent font-display-num text-[38px] leading-none text-ink focus:outline-none"
              />
              <span className="rounded-full bg-vellum border border-hairline px-3 py-1 text-[12.5px] font-semibold text-ink">
                USDC
              </span>
            </div>

            {exceedsCash && (
              <div className="rounded-[12px] border border-danger/35 bg-danger-fill/70 p-3.5 text-[13.5px] text-ink">
                <strong className="text-danger">Not enough idle cash:</strong> Up to{" "}
                <strong>{formatUsdc(availableCash, 0)}</strong> can be withdrawn right now while
                the rest is lent out.
              </div>
            )}
          </div>

          <dl className="divide-y divide-hairline border-y border-hairline text-[14px]">
            <div className="flex justify-between py-3">
              <dt className="text-ink-2">Pool usage after</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {formatBps(utilizationBps)}{" "}
                {validTrade && projUtilBps !== utilizationBps && (
                  <span className={mode === "deposit" ? "text-ok" : "text-ochre-text"}>
                    -&gt; {formatBps(projUtilBps)}
                  </span>
                )}
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-ink-2">
                {mode === "deposit" ? "Pool shares you receive" : "Pool shares redeemed"}
              </dt>
              <dd className="font-semibold text-ink tabular-nums">
                {formatUnits(parsedAmount, { maxFractionDigits: 0 })} oLP
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-ink-2">Implied supply APR</dt>
              <dd className="font-semibold text-gilt-600 tabular-nums">
                {formatBps(supplyAprBps)}
              </dd>
            </div>
            <div className="flex justify-between py-3">
              <dt className="text-ink-2">Safety reserve cushion</dt>
              <dd className="font-medium text-ink tabular-nums">{formatUsdc(reserves, 2)}</dd>
            </div>
          </dl>

          <Button
            variant="primary"
            size="lg"
            loading={busy}
            disabled={parsedAmount <= 0n || exceedsCash}
            disabledReason={
              exceedsCash ? "Exceeds available cash in pool." : "Enter an amount above $0."
            }
            onClick={submitAction}
            className="w-full"
          >
            {mode === "deposit"
              ? `Deposit ${formatUsdc(parsedAmount, 0)}`
              : `Withdraw ${formatUsdc(parsedAmount, 0)}`}
          </Button>
        </aside>
      </div>
    </div>
  );
}
