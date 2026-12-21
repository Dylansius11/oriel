"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { useDevStateParam, useOrielManifest, useOrielPool } from "../../lib/data/hooks";
import { formatBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { RegistrationFrame } from "../engraving";
import { Button } from "../ui/Button";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { InteractiveKinkDesk } from "./InteractiveKinkDesk";

type PoolAction = "deposit" | "withdraw";

export interface PoolPanelProps {
  manifest: ArtManifest;
}

/**
 * Engraved Lending Pool Screen (/app/earn):
 * One orienting line, hairline basalt summary plate, kink instrument, and clean ticket.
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
        description: "Demo data preview. Connect a wallet to interact with live pool shares.",
        tone: "ok",
      });
    }, 360);
  };

  return (
    <div className="space-y-5">
      {/* Basalt Pool Summary Plate */}
      <RegistrationFrame
        surface="basalt"
        tickTone="gilt"
        data-surface="basalt"
        className="bg-basalt"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5">
            <span className="font-mono-label text-bone-muted">
              SIMULATED USDC POOL · VARIABLE RATE
            </span>
            <h1 className="font-display text-[clamp(30px,3.2vw,44px)] leading-tight text-bone">
              Implied supply{" "}
              <span className="text-gilt-200 tabular-nums">{formatBps(supplyAprBps)}</span>
            </h1>
            <p className="text-[13.5px] text-bone-muted">
              Rates float with utilization; not a fixed or promised yield.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-4 border-t lg:border-t-0 lg:border-l border-bone/12 pt-4 lg:pt-0 lg:pl-7 shrink-0">
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Supplied
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[20px] font-medium text-bone tabular-nums">
                <Odometer
                  value={`$${formatUnits(totalSupplied, { maxFractionDigits: 0 })}`}
                  triggerOnView={false}
                />
              </span>
            </div>
            <div>
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Available
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[20px] font-medium text-ok-dark tabular-nums">
                <Odometer
                  value={`$${formatUnits(availableCash, { maxFractionDigits: 0 })}`}
                  triggerOnView={false}
                />
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-bone-muted">
                Borrow APR
              </span>
              <span className="mt-1 block font-mono text-[17px] sm:text-[20px] font-medium text-gilt-200 tabular-nums">
                {formatBps(borrowAprBps)}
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
            kinkBps={kinkBps}
            tradeMode={mode}
            tradeAmount={parsedAmount}
            exceedsCash={exceedsCash}
          />
        </div>

        <aside className="xl:col-span-5">
          <RegistrationFrame surface="vellum" className="space-y-5">
            {/* Hairline Tab Strip */}
            <div className="grid grid-cols-2 border-b border-hairline" role="tablist">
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
                  {mode === "deposit" ? "DEPOSIT AMOUNT" : "WITHDRAW AMOUNT"}
                </label>
                <div className="flex items-center gap-1.5">
                  {mode === "deposit" ? (
                    ["100000", "250000", "500000"].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmountInput(val)}
                        className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink cursor-pointer"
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
                      className="rounded-[var(--r-xs)] border border-hairline bg-paper px-2 py-1 font-mono text-[11px] text-ink transition-colors hover:border-ink cursor-pointer"
                    >
                      Max ${formatUnits(availableCash, { maxFractionDigits: 0 })}
                    </button>
                  )}
                </div>
              </div>

              <div
                className={cn(
                  "flex items-center gap-2 rounded-[var(--r-xs)] border bg-paper px-3.5 py-2.5 transition-colors",
                  exceedsCash
                    ? "border-oxblood"
                    : "border-hairline focus-within:border-ink",
                )}
              >
                <span className="font-display-num text-[28px] text-muted">$</span>
                <input
                  id="pool-amount-input"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full min-w-0 bg-transparent font-display-num text-[36px] leading-none text-ink focus:outline-none"
                />
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  USDC
                </span>
              </div>

              {exceedsCash && (
                <p className="border border-oxblood/40 bg-danger-fill/60 px-3 py-2 font-mono text-[11.5px] text-ink tabular-nums">
                  <strong className="text-oxblood">PoolCashLow (#304)</strong> · Max{" "}
                  {formatUsdc(availableCash, 0)} available now.
                </p>
              )}
            </div>

            <dl className="divide-y divide-hairline border-y border-hairline text-[13px]">
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Utilization after</dt>
                <dd className="font-mono font-medium text-ink tabular-nums">
                  {formatBps(utilizationBps)}{" "}
                  {validTrade && projUtilBps !== utilizationBps && (
                    <span className={mode === "deposit" ? "text-ok" : "text-ochre-text"}>
                      {" "}→ {formatBps(projUtilBps)}
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">LP shares</dt>
                <dd className="font-mono font-medium text-ink tabular-nums">
                  {formatUnits(parsedAmount, { maxFractionDigits: 0 })} oLP
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Implied supply APR</dt>
                <dd className="font-mono font-medium text-gilt-600 tabular-nums">
                  {formatBps(supplyAprBps)}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-muted">Reserves</dt>
                <dd className="font-mono text-ink tabular-nums">{formatUsdc(reserves, 2)}</dd>
              </div>
            </dl>

            <Button
              variant="primary"
              size="lg"
              loading={busy}
              disabled={parsedAmount <= 0n || exceedsCash}
              disabledReason={
                exceedsCash ? "Exceeds available pool cash." : "Enter an amount above $0."
              }
              onClick={submitAction}
              className="w-full"
            >
              {mode === "deposit"
                ? `Deposit ${formatUsdc(parsedAmount, 0)}`
                : `Withdraw ${formatUsdc(parsedAmount, 0)}`}
            </Button>
          </RegistrationFrame>
        </aside>
      </div>
    </div>
  );
}
