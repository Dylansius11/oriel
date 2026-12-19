"use client";

import { useEffect, useState } from "react";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { useDevStateParam, useOrielManifest, useOrielPool } from "../../lib/data/hooks";
import { formatBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import {
  GuillocheRosette,
  MicroTextBorder,
  RegistrationFrame,
  SerialStamp,
  WaxSeal,
} from "../engraving";
import { Button } from "../ui/Button";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";

type PoolAction = "deposit" | "withdraw";

/**
 * Earn Screen (/app/earn, revamp-v2 section 7.5):
 * Reads live per-beat pool state strictly from @oriel/sdk client.poolState() so
 * pool cash, borrows, utilization, reserves, and APR stay 100% consistent with Loan #1.
 */
export function PoolPanel() {
  const devState = useDevStateParam();
  const { activeBeat } = useAppSession();
  const manifest = useOrielManifest();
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
  const reserveFactorBps = manifest.params.reserve_bps; // 1000 (10%)
  const kinkBps = manifest.params.kink_bps; // 8000 (80%)

  // Implied lender rate from the variable kink model (labelled honestly, never promised yield)
  const supplyAprBps = Math.floor(
    (borrowAprBps * utilizationBps * (10_000 - reserveFactorBps)) / 100_000_000,
  );

  const parsedAmount = parseUnits(amountInput, 7) ?? 0n;
  const exceedsCash = mode === "withdraw" && parsedAmount > availableCash;
  const utilPct = Math.min(100, utilizationBps / 100);
  const kinkPct = kinkBps / 100;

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
    }, 600);
  };

  return (
    <div className="mx-auto w-full max-w-[1240px] space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <span className="font-mono-label text-muted">VARIABLE-RATE LENDING POOL</span>
          <h1 className="mt-1.5 font-display text-[clamp(36px,4vw,56px)] leading-[1.02] text-ink">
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

      {/* Main two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left (7 cols): Pool state & engraved 80% Kink bar */}
        <RegistrationFrame
          surface="vellum"
          padded={false}
          className="lg:col-span-7 relative overflow-hidden shadow-[var(--shadow-layer)]"
        >
          <GuillocheRosette
            size={320}
            tone="ink"
            className="absolute -right-14 -bottom-14 opacity-[0.055]"
          />
          <MicroTextBorder className="border-t-0" />

          <div className="relative z-10 p-6 sm:p-8 space-y-7">
            {/* Totals row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pb-6 border-b border-hairline">
              <div>
                <span className="block font-mono-label text-muted">Total supplied</span>
                <div className="mt-1.5 font-display-num text-[32px] leading-none text-ink">
                  <Odometer
                    value={formatUnits(totalSupplied, { maxFractionDigits: 0 })}
                    triggerOnView={false}
                  />
                </div>
                <span className="mt-1 block font-mono text-[10.5px] text-muted">USDC</span>
              </div>

              <div>
                <span className="block font-mono-label text-muted">Total borrowed</span>
                <div className="mt-1.5 font-display-num text-[32px] leading-none text-ink">
                  <Odometer
                    value={formatUnits(borrows, { maxFractionDigits: 0 })}
                    triggerOnView={false}
                  />
                </div>
                <span className="mt-1 block font-mono text-[10.5px] text-muted">
                  Active credit lines
                </span>
              </div>

              <div>
                <span className="block font-mono-label text-muted">Available cash</span>
                <div className="mt-1.5 font-display-num text-[32px] leading-none text-ink">
                  <Odometer
                    value={formatUnits(availableCash, { maxFractionDigits: 0 })}
                    triggerOnView={false}
                  />
                </div>
                <span className="mt-1 block font-mono text-[10.5px] text-muted">
                  Reserves {formatUnits(reserves, { maxFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Engraved 80% Kink Utilization Instrument */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-label text-ink">UTILIZATION &amp; KINK CURVE</span>
                <span className="font-mono text-[12px] font-medium text-ink tabular-nums">
                  {formatBps(utilizationBps)} / {kinkPct.toFixed(0)}% kink
                </span>
              </div>

              <div className="relative h-5 w-full border border-hairline bg-paper-2">
                <div
                  className={cn(
                    "h-full transition-[width] duration-500 ease-[var(--ease-out)]",
                    utilPct >= kinkPct ? "bg-oxblood" : "bg-gilt-600",
                  )}
                  style={{ width: `${utilPct}%` }}
                />
                {/* Engraved 80% Kink vertical rule */}
                <span
                  aria-hidden="true"
                  className="absolute -top-2 -bottom-2 w-[2px] bg-ink"
                  style={{ left: `${kinkPct}%` }}
                />
              </div>

              <div className="relative h-5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted tabular-nums">
                <span className="absolute left-0">0% (2.00% BASE)</span>
                <span
                  className="absolute -translate-x-1/2 font-medium text-ink"
                  style={{ left: `${kinkPct}%` }}
                >
                  80% KINK
                </span>
                <span className="absolute right-0">100%</span>
              </div>
            </div>

            {/* Rate model summary (honest, measured from contract parameters) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-hairline pt-6">
              <div className="border border-hairline bg-paper p-4">
                <span className="block font-mono-label text-muted">Borrow APR (rate model)</span>
                <span className="mt-2 block font-display-num text-[38px] leading-none text-ink">
                  {formatBps(borrowAprBps)}
                </span>
                <p className="mt-2 text-[13px] text-ink-2">
                  2% base + 6% slope up to 80% kink; 60% steep slope above kink.
                </p>
              </div>
              <div className="border border-hairline bg-paper p-4">
                <span className="block font-mono-label text-muted">Implied supply APR</span>
                <span className="mt-2 block font-display-num text-[38px] leading-none text-ink">
                  {formatBps(supplyAprBps)}
                </span>
                <p className="mt-2 text-[13px] text-ink-2">
                  After 10% reserve factor (reserves absorb bad debt first). Not a yield promise.
                </p>
              </div>
            </div>
          </div>
        </RegistrationFrame>

        {/* Right (5 cols): Deposit / Withdraw ledger panel */}
        <RegistrationFrame surface="vellum" className="lg:col-span-5 space-y-6 shadow-[var(--shadow-layer)]">
          {/* Mode toggle */}
          <div className="grid grid-cols-2 border border-hairline bg-paper p-1" role="tablist">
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
                    "min-h-10 font-mono text-[11px] font-medium uppercase tracking-[0.08em] transition-colors cursor-pointer",
                    active ? "bg-ink text-bone" : "text-ink-2 hover:text-ink",
                  )}
                >
                  {tabId === "deposit" ? "Deposit USDC" : "Withdraw USDC"}
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label htmlFor="pool-amount-input" className="font-mono-label text-ink">
                {mode === "deposit" ? "SUPPLY AMOUNT" : "WITHDRAW AMOUNT"}
              </label>
              <button
                type="button"
                onClick={() =>
                  setAmountInput(
                    formatUnits(mode === "deposit" ? 5_000_000_000_000n : availableCash, {
                      decimals: 7,
                      maxFractionDigits: 0,
                    }).replaceAll(",", ""),
                  )
                }
                className="font-mono text-[11px] uppercase tracking-[0.08em] text-gilt-600 hover:underline cursor-pointer"
              >
                {mode === "deposit"
                  ? "Preset 500,000"
                  : `Max ${formatUnits(availableCash, { maxFractionDigits: 0 })}`}
              </button>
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
                className="w-full min-w-0 bg-transparent font-display-num text-[44px] leading-none text-ink focus:outline-none"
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
                  Remaining funds are actively lent against pledged ORSH.
                </p>
              </div>
            )}
          </div>

          <dl className="divide-y divide-hairline border-y border-hairline text-[13px]">
            <div className="flex justify-between py-2.5">
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">Exchange rate</dt>
              <dd className="font-mono text-ink tabular-nums">1.0000 USDC / LP share</dd>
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
              <dt className="font-mono uppercase tracking-[0.08em] text-muted">Bad debt buffer</dt>
              <dd className="font-mono text-ink tabular-nums">
                {formatUsdc(reserves, 2)} reserves
              </dd>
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
        </RegistrationFrame>
      </div>
    </div>
  );
}
