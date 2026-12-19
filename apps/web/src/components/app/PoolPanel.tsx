"use client";

import { useEffect, useState } from "react";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { useDevStateParam, useOrielManifest, useOrielPool } from "../../lib/data/hooks";
import { formatBps, formatUnits, formatUsdc, parseUnits } from "../../lib/format";
import { GuillocheRosette, MicroTextBorder, SerialStamp, WaxSeal } from "../engraving";
import { Button } from "../ui/Button";
import { Odometer } from "../ui/Odometer";
import { useToast } from "../ui/Toast";

type PoolAction = "deposit" | "withdraw";

/**
 * Institutional Lending Pool Desk (/app/earn):
 * Full-bleed edge-to-edge hairline workstation reading live per-beat pool state
 * strictly from @oriel/sdk client.poolState() so cash, borrows, utilization, reserves,
 * and variable-rate kink APR stay 100% synchronized with Loan #1.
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

  // Coordinates on SVG kink rate curve (0..100% utilization -> 2%..68% APR)
  const curveX = (uPct: number) => 40 + (uPct / 100) * 520;
  const curveY = (aprPct: number) => 160 - (Math.min(70, aprPct) / 70) * 136;
  const curX = curveX(utilPct);
  const curY = curveY(borrowAprBps / 100);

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
    <div className="w-full">
      {/* Full-bleed Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-hairline bg-paper px-5 lg:px-7 py-5">
        <div>
          <span className="font-mono-label text-muted">VARIABLE-RATE LIQUIDITY DESK</span>
          <h1 className="mt-1 font-display text-[clamp(32px,3.2vw,48px)] leading-[1.03] text-ink">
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
        <div className="px-4 sm:px-5 lg:px-7 py-4 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Total supplied
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            <Odometer
              value={`$${formatUnits(totalSupplied, { maxFractionDigits: 0 })}`}
              triggerOnView={false}
            />
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-sim">Simulated USDC</span>
        </div>

        <div className="px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Active borrows
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            <Odometer
              value={`$${formatUnits(borrows, { maxFractionDigits: 0 })}`}
              triggerOnView={false}
            />
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
            Backed by self-custodied ORSH
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-7 py-4 border-r border-hairline sm:border-r-0">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Available idle cash
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            <Odometer
              value={`$${formatUnits(availableCash, { maxFractionDigits: 0 })}`}
              triggerOnView={false}
            />
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted tabular-nums">
            Reserves {formatUsdc(reserves, 2)}
          </span>
        </div>

        <div className="px-4 sm:px-5 lg:px-7 py-4">
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Borrow / Implied supply APR
          </span>
          <div className="mt-1.5 font-mono text-[17px] sm:text-[22px] xl:text-[24px] font-medium text-ink tabular-nums">
            {formatBps(borrowAprBps)}{" "}
            <span className="text-[13px] sm:text-[14px] text-gilt-600">
              / {formatBps(supplyAprBps)}
            </span>
          </div>
          <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
            10% reserve factor . Not promised yield
          </span>
        </div>
      </section>

      {/* Main 12-Column Full-Bleed Hairline Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 border-b border-hairline">
        {/* Left Desk (8 cols): Utilization Bar + Kink Interest Curve + Reserve Waterfall */}
        <div className="xl:col-span-8 xl:border-r border-hairline relative overflow-hidden bg-vellum">
          <GuillocheRosette
            size={340}
            tone="ink"
            className="absolute -right-16 -bottom-16 opacity-[0.05]"
          />
          <MicroTextBorder className="border-t-0" />

          <div className="relative z-10 p-6 lg:p-8 space-y-8">
            {/* Utilization Progress Bar */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-label text-ink">UTILIZATION &amp; 80% KINK GUARD</span>
                <span className="font-mono text-[12px] font-medium text-ink tabular-nums">
                  {formatBps(utilizationBps)} utilized . {kinkPct.toFixed(0)}% kink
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
                <span
                  aria-hidden="true"
                  className="absolute -top-2 -bottom-2 w-[2px] bg-ink"
                  style={{ left: `${kinkPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted tabular-nums">
                <span>0% (2% BASE)</span>
                <span className="flex items-center gap-3">
                  <span className="font-medium text-ink">80% KINK (8%)</span>
                  <span>100% (68%)</span>
                </span>
              </div>
            </div>

            {/* Engraved SVG Variable Rate Curve */}
            <div className="border border-hairline bg-paper p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.09em] text-ink">
                  PIECEWISE KINK INTEREST RATE MODEL
                </span>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted tabular-nums">
                  CURRENT POINT: {formatBps(utilizationBps)} UTIL -&gt; {formatBps(borrowAprBps)} BORROW
                </span>
              </div>

              <svg
                viewBox="0 0 600 184"
                className="w-full h-auto max-h-[210px]"
                role="img"
                aria-label="Interest rate kink curve from 2 percent base to 8 percent at 80 percent utilization and 68 percent at 100 percent utilization"
              >
                {/* Horizontal guide rules */}
                {[0, 20, 40, 60].map((apr) => {
                  const y = curveY(apr);
                  return (
                    <g key={apr}>
                      <line
                        x1="40"
                        y1={y}
                        x2="560"
                        y2={y}
                        stroke="var(--hairline)"
                        strokeWidth="0.8"
                        strokeDasharray="3 4"
                      />
                      <text
                        x="32"
                        y={y + 3}
                        textAnchor="end"
                        className="fill-muted font-mono text-[9.5px]"
                      >
                        {apr}%
                      </text>
                    </g>
                  );
                })}

                {/* Vertical 80% Kink rule */}
                <line
                  x1={curveX(80)}
                  y1="20"
                  x2={curveX(80)}
                  y2="160"
                  stroke="var(--ink)"
                  strokeOpacity="0.35"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />

                {/* Piecewise rate polyline: (0%, 2%) -> (80%, 8%) -> (100%, 68%) */}
                <polyline
                  points={`${curveX(0)},${curveY(2)} ${curveX(80)},${curveY(8)} ${curveX(100)},${curveY(68)}`}
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth="2"
                />

                {/* Live drop line & gilt marker */}
                <line
                  x1={curX}
                  y1={curY}
                  x2={curX}
                  y2="160"
                  stroke="var(--gilt-600)"
                  strokeWidth="1.2"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={curX}
                  cy={curY}
                  r="5.5"
                  fill="var(--vellum)"
                  stroke="var(--gilt-600)"
                  strokeWidth="2.2"
                />

                {/* Axis labels */}
                <text x="40" y="176" className="fill-muted font-mono text-[9.5px]">
                  0%
                </text>
                <text x={curveX(50)} y="176" textAnchor="middle" className="fill-muted font-mono text-[9.5px]">
                  50%
                </text>
                <text x={curveX(80)} y="176" textAnchor="middle" className="fill-ink font-mono text-[9.5px]">
                  80% KINK
                </text>
                <text x="560" y="176" textAnchor="end" className="fill-muted font-mono text-[9.5px]">
                  100%
                </text>
              </svg>
            </div>

            {/* Pool Parameter & Loss-Absorption Table */}
            <div className="grid grid-cols-1 md:grid-cols-3 border border-hairline divide-y md:divide-y-0 md:divide-x divide-hairline bg-paper">
              <div className="p-4 space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                  Slope below kink
                </span>
                <p className="font-mono text-[16px] font-medium text-ink">2.00% + 6.00%</p>
                <p className="text-[12.5px] text-ink-2">
                  Linear borrow pricing up to 80% pool utilization.
                </p>
              </div>
              <div className="p-4 space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                  Slope above kink
                </span>
                <p className="font-mono text-[16px] font-medium text-ink">+60.00% steep</p>
                <p className="text-[12.5px] text-ink-2">
                  Incentivizes repayments to preserve withdrawal liquidity.
                </p>
              </div>
              <div className="p-4 space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                  Bad debt waterfall
                </span>
                <p className="font-mono text-[16px] font-medium text-ok">Reserves absorb first</p>
                <p className="text-[12.5px] text-ink-2">
                  10% reserve factor + 1% foreclosure fee protect LPs.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Rail (4 cols): Institutional LP Execution Ticket */}
        <aside className="xl:col-span-4 bg-paper/55 p-6 lg:p-7 space-y-6">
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
                className="w-full min-w-0 bg-transparent font-display-num text-[42px] leading-none text-ink focus:outline-none"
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

          <dl className="divide-y divide-hairline border-y border-hairline text-[12.5px]">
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
