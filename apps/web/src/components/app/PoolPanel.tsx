"use client";

import { useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { useDevStateParam, useOrielManifest, useOrielPool } from "../../lib/data/hooks";
import { formatBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { GuillocheRosette, MicroTextBorder, SerialStamp, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";
import { InteractiveKinkDesk } from "./InteractiveKinkDesk";

type PoolAction = "deposit" | "withdraw";

export interface PoolPanelProps {
  manifest: ArtManifest;
}

/**
 * Institutional Lending Pool Desk (/app/earn):
 * Full-bleed workstation pairing our bespoke InteractiveKinkDesk (Liquidity Composition
 * Vessel + Scrubbable Kink Curve with live Before->After trade vector + 3-Layer Protection
 * Waterfall with A11 Balance Scales) alongside the LP Execution Ticket.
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
  const reserveFactorBps = protocolManifest.params.reserve_bps; // 1000 (10%)
  const kinkBps = protocolManifest.params.kink_bps; // 8000 (80%)

  const supplyAprBps = Math.floor(
    (borrowAprBps * utilizationBps * (10_000 - reserveFactorBps)) / 100_000_000,
  );

  const parsedAmount = parseUnits(amountInput, 7) ?? 0n;
  const exceedsCash = mode === "withdraw" && parsedAmount > availableCash;

  // Projected utilization after LP trade for the right execution ticket summary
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
          "Demo data mode preview. Connect Freighter on testnet to mint or burn live LP shares.",
        serial: `POOL . BEAT ${activeBeat}`,
        tone: "ok",
      });
    }, 550);
  };

  return (
    <div className="w-full">
      {/* Full-bleed Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 py-4">
        <div>
          <span className="font-mono-label text-muted">VARIABLE-RATE LIQUIDITY DESK</span>
          <h1 className="mt-1 font-display text-[clamp(30px,3vw,44px)] leading-[1.03] text-ink">
            Pool utilization {formatBps(utilizationBps)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SerialStamp serial={`BEAT ${activeBeat}`} ledger={pool?.asOfLedger ?? 6316889} />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-sim">
            Simulated USDC
          </span>
        </div>
      </div>

      {/* Full-bleed 4-Column Institutional Pool KPI Strip */}
      <section
        aria-label="Pool summary metrics"
        className="grid grid-cols-2 lg:grid-cols-4 border-b border-hairline bg-vellum divide-y lg:divide-y-0 sm:divide-x divide-hairline"
      >
        <div className="px-4 sm:px-5 lg:px-6 py-3.5 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Total supplied
          </span>
          <div className="mt-1 font-mono text-[17px] sm:text-[21px] font-medium text-ink tabular-nums">
            <Odometer
              value={`$${formatUnits(totalSupplied, { maxFractionDigits: 0 })}`}
              triggerOnView={false}
            />
          </div>
          <span className="mt-0.5 block font-mono text-[10px] text-sim">Simulated USDC</span>
        </div>

        <div className="px-4 sm:px-5 lg:px-6 py-3.5">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Active borrows
          </span>
          <div className="mt-1 font-mono text-[17px] sm:text-[21px] font-medium text-ink tabular-nums">
            <Odometer
              value={`$${formatUnits(borrows, { maxFractionDigits: 0 })}`}
              triggerOnView={false}
            />
          </div>
          <span className="mt-0.5 block font-mono text-[10px] text-muted">
            Backed by self-custodied ORSH
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-6 py-3.5 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Available idle cash
          </span>
          <div className="mt-1 font-mono text-[17px] sm:text-[21px] font-medium text-ink tabular-nums">
            <Odometer
              value={`$${formatUnits(availableCash, { maxFractionDigits: 0 })}`}
              triggerOnView={false}
            />
          </div>
          <span className="mt-0.5 block font-mono text-[10px] text-muted tabular-nums">
            Reserves {formatUsdc(reserves, 2)}
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-6 py-3.5">
          <span className="block font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted">
            Borrow / Implied supply APR
          </span>
          <div className="mt-1 font-mono text-[17px] sm:text-[21px] font-medium text-ink tabular-nums">
            {formatBps(borrowAprBps)}{" "}
            <span className="text-[13px] text-gilt-600">/ {formatBps(supplyAprBps)}</span>
          </div>
          <span className="mt-0.5 block font-mono text-[10px] text-muted">
            10% reserve factor . Not promised yield
          </span>
        </div>
      </section>

      {/* Main 12-Column Full-Bleed Hairline Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 border-b border-hairline">
        {/* Left Desk (8 cols): Bespoke InteractiveKinkDesk */}
        <div className="xl:col-span-8 xl:border-r border-hairline relative overflow-hidden bg-vellum">
          <GuillocheRosette
            size={340}
            tone="ink"
            className="absolute -right-16 -bottom-16 opacity-[0.05]"
          />
          <MicroTextBorder className="border-t-0" />

          <div className="relative z-10 p-5 sm:p-6 lg:p-8">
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
        </div>

        {/* Right Rail (4 cols): Institutional LP Execution Ticket */}
        <aside className="xl:col-span-4 bg-paper/55 p-5 lg:p-6 space-y-6">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
            <span className="font-mono-label text-ink">LP EXECUTION TICKET</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              oLP SHARES
            </span>
          </div>

          <div className="grid grid-cols-2 border border-hairline bg-vellum p-0.5" role="tablist">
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
                    "min-h-10 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] transition-colors cursor-pointer",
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
              <label htmlFor="pool-amount-input" className="font-mono-label text-ink">
                {mode === "deposit" ? "SUPPLY AMOUNT" : "WITHDRAW AMOUNT"}
              </label>
              <div className="flex items-center gap-1.5">
                {mode === "deposit" ? (
                  ["100000", "250000", "500000"].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAmountInput(val)}
                      className="border border-hairline bg-vellum px-2 py-0.5 font-mono text-[10px] text-ink hover:border-ink cursor-pointer"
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
                    className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-gilt-600 hover:underline cursor-pointer"
                  >
                    Max {formatUnits(availableCash, { maxFractionDigits: 0 })}
                  </button>
                )}
              </div>
            </div>

            <div
              className={cn(
                "flex items-baseline justify-between gap-3 border-b-2 pb-2",
                exceedsCash ? "border-oxblood" : "border-ink/30 focus-within:border-ink",
              )}
            >
              <input
                id="pool-amount-input"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-w-0 bg-transparent font-display-num text-[40px] leading-none text-ink focus:outline-none"
              />
              <span className="font-mono text-[12px] uppercase tracking-[0.09em] text-muted">
                USDC
              </span>
            </div>

            {exceedsCash && (
              <div className="border border-oxblood/40 bg-danger-fill/60 p-3.5 space-y-1.5">
                <WaxSeal label="PoolCashLow" tone="oxblood" size="sm" />
                <p className="text-[13px] text-ink">
                  Withdrawals are bounded by idle pool cash ({formatUsdc(availableCash, 2)}).
                  Remaining capital is lent against pledged ORSH.
                </p>
              </div>
            )}
          </div>

          <dl className="divide-y divide-hairline border-y border-hairline text-[12px]">
            <div className="flex justify-between py-2.5">
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">
                Pool utilization impact
              </dt>
              <dd className="font-mono font-medium text-ink tabular-nums">
                {formatBps(utilizationBps)}{" "}
                {validTrade && projUtilBps !== utilizationBps && (
                  <span className={mode === "deposit" ? "text-ok" : "text-ochre-text"}>
                    -&gt; {formatBps(projUtilBps)}
                  </span>
                )}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">Exchange rate</dt>
              <dd className="font-mono text-ink tabular-nums">1.0000 USDC / oLP</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">
                {mode === "deposit" ? "LP shares minted" : "LP shares burned"}
              </dt>
              <dd className="font-mono font-medium text-ink tabular-nums">
                {formatUnits(parsedAmount, { maxFractionDigits: 2 })} oLP
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">
                Implied supply APR
              </dt>
              <dd className="font-mono text-ink tabular-nums">{formatBps(supplyAprBps)}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">Reserve buffer</dt>
              <dd className="font-mono text-ink tabular-nums">{formatUsdc(reserves, 2)}</dd>
            </div>
          </dl>

          <Button
            variant="primary"
            size="lg"
            loading={busy}
            disabled={parsedAmount <= 0n || exceedsCash}
            disabledReason={
              exceedsCash ? "Exceeds available pool cash." : "Enter an amount above 0."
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
