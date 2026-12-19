"use client";

import Link from "next/link";
import { useState } from "react";
import { FIXTURE_AMOUNTS, FIXTURE_RATE_MODEL, FIXTURE_USDC } from "../../content/fixtures";
import { useDevStateParam, useFixturePool } from "../../lib/data/hooks";
import { formatBps, formatShares, formatUsdc, parseUnits } from "../../lib/format";
import { AmountInput } from "../ui/AmountInput";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { TriangleAlertIcon } from "../ui/Icons";
import { ReceiptCard } from "../ui/ReceiptCard";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { StatusBadge } from "../ui/StatusBadge";
import { Stepper, type TxStepState } from "../ui/Stepper";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";

type EarnScreenState = "empty" | "deposited" | "withdraw-limited";

export function PoolPanel() {
  const devParam = useDevStateParam() as EarnScreenState | null;
  const effectiveState: EarnScreenState = devParam ?? "deposited";
  const { data: pool } = useFixturePool("B04");
  const { push } = useToast();

  const [tab, setTab] = useState<"deposit" | "withdraw">(
    effectiveState === "withdraw-limited" ? "withdraw" : "deposit",
  );
  const [amountStr, setAmountStr] = useState(
    effectiveState === "withdraw-limited" ? "1,500,000" : "250,000",
  );
  const [txState, setTxState] = useState<TxStepState>("idle");

  const availableCash =
    effectiveState === "withdraw-limited"
      ? 400_000_000_000n // 40,000 USDC
      : pool?.availableCash ?? FIXTURE_AMOUNTS.poolAvailableCash;

  const totalBorrows = pool?.borrows ?? FIXTURE_AMOUNTS.poolBorrowed;
  const totalReserves = pool?.reserves ?? FIXTURE_AMOUNTS.poolReserves;
  const totalSupplied = availableCash + totalBorrows;
  const utilizationBps =
    effectiveState === "withdraw-limited"
      ? 9616
      : pool?.utilizationBps ?? FIXTURE_RATE_MODEL.currentUtilizationBps;

  const borrowAprBps =
    effectiveState === "withdraw-limited"
      ? 1769
      : pool?.aprBps ?? FIXTURE_RATE_MODEL.borrowAprBps;

  // Supply APR = borrow APR * utilization * (1 - reserveFactor 10%)
  const supplyAprBps = Math.round((borrowAprBps * (utilizationBps / 10_000) * 9000) / 10_000);

  const userShares =
    effectiveState === "empty" ? 0n : FIXTURE_AMOUNTS.poolDeposited;

  const parsed = parseUnits(amountStr) ?? 0n;
  const withdrawOverCash = tab === "withdraw" && parsed > availableCash;

  const handleSubmit = () => {
    if (parsed <= 0n || withdrawOverCash) return;
    setTxState("building");
    window.setTimeout(() => setTxState("awaiting-signature"), 300);
    window.setTimeout(() => setTxState("submitted"), 850);
    window.setTimeout(() => {
      setTxState("confirmed");
      push({
        title: tab === "deposit" ? "USDC deposited to pool" : "USDC withdrawn from pool",
        description: `${formatUsdc(parsed)} settled in fixture mode.`,
        tone: "ok",
      });
    }, 1400);
  };

  const utilPercent = Math.min(100, utilizationBps / 100);

  return (
    <div className="space-y-6">
      {/* Lead number */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Lending pool · Variable kinked rate model
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            Pool utilization {formatBps(utilizationBps)}
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            Supply APR {formatBps(supplyAprBps)} · Borrow APR {formatBps(borrowAprBps)} (rate model
            output, not a promised return).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge label="Simulated USDC pool" size="md" />
          <StatusBadge
            status={utilizationBps >= 8000 ? "at-risk" : "active"}
            label={utilizationBps >= 8000 ? "Above 80% kink" : "Healthy liquidity"}
          />
        </div>
      </div>

      {devParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border border-hairline bg-paper-2/70 px-4 py-2 font-ledger text-[11px] text-ink-2">
          <span>Inspecting state: {devParam}</span>
          <div className="flex flex-wrap gap-2">
            {(["empty", "deposited", "withdraw-limited"] as const).map((s) => (
              <Link
                key={s}
                href={`/app/earn?state=${s}`}
                className={s === devParam ? "font-medium text-ink underline" : "hover:text-ink"}
              >
                {s}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Pool totals strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <span className="font-roman text-[10px] tracking-[0.2em] text-muted">Total supplied</span>
          <p className="mt-2 font-ledger text-[24px] font-medium text-ink">
            {formatUsdc(totalSupplied, 0)}
          </p>
          <p className="mt-1 font-ledger text-[11px] text-muted">Beat B01 seed + accruals</p>
        </Card>
        <Card>
          <span className="font-roman text-[10px] tracking-[0.2em] text-muted">Total borrowed</span>
          <p className="mt-2 font-ledger text-[24px] font-medium text-ink">
            {formatUsdc(totalBorrows, 0)}
          </p>
          <p className="mt-1 font-ledger text-[11px] text-muted">Backed by locked ORSH liens</p>
        </Card>
        <Card>
          <span className="font-roman text-[10px] tracking-[0.2em] text-muted">Available cash</span>
          <p className="mt-2 font-ledger text-[24px] font-medium text-ok">
            {formatUsdc(availableCash, 0)}
          </p>
          <p className="mt-1 font-ledger text-[11px] text-muted">Immediate withdrawal capacity</p>
        </Card>
        <Card>
          <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
            Protocol reserves
          </span>
          <p className="mt-2 font-ledger text-[24px] font-medium text-ink">
            {formatUsdc(totalReserves, 2)}
          </p>
          <p className="mt-1 font-ledger text-[11px] text-muted">10% reserve factor (first-loss)</p>
        </Card>
      </div>

      {/* Utilization bar with 80% kink marker */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Utilization & rate curve
            </span>
            <p className="mt-1 text-[14px] text-ink-2">
              Base 2.00% + 6.00% slope up to 80% kink, then 60.00% steep slope to protect
              withdrawals.
            </p>
          </div>
          <span className="font-ledger text-[13px] font-medium text-ink">
            {formatBps(utilizationBps)} / 80.00% kink
          </span>
        </div>

        <div className="relative pt-5 pb-2">
          <div className="h-3 w-full overflow-hidden rounded-full bg-paper-2">
            <div
              style={{ width: `${utilPercent}%` }}
              className={`h-full rounded-full transition-all duration-500 ${
                utilPercent >= 80 ? "bg-warn" : "bg-ink"
              }`}
            />
          </div>
          {/* 80% Kink marker */}
          <div
            style={{ left: "80%" }}
            className="pointer-events-none absolute top-0 bottom-0 flex -translate-x-1/2 flex-col items-center"
          >
            <span className="font-ledger text-[10px] font-medium text-gilt-600">Kink 80%</span>
            <span className="mt-0.5 h-5 w-[2px] bg-gilt-600" />
          </div>
        </div>
      </Card>

      {/* Deposit / Withdraw + Your pool shares */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-editorial text-[24px] font-light text-ink">
              Supply or withdraw USDC
            </h3>
            <Tabs
              value={tab}
              onChange={(next) => {
                setTab(next);
                setTxState("idle");
              }}
              options={[
                { value: "deposit", label: "Deposit" },
                { value: "withdraw", label: "Withdraw" },
              ]}
            />
          </div>

          <AmountInput
            label={tab === "deposit" ? "Deposit amount" : "Withdraw amount"}
            value={amountStr}
            onChange={(val) => {
              setAmountStr(val);
              setTxState("idle");
            }}
            assetCode={FIXTURE_USDC.code}
            assetIssuer={FIXTURE_USDC.issuer}
            maxLabel={tab === "withdraw" ? formatUsdc(availableCash) : "2,000,000.00 USDC"}
            onMax={() =>
              setAmountStr(tab === "withdraw" ? formatShares(availableCash, 2) : "2,000,000")
            }
            error={
              withdrawOverCash
                ? `PoolCashLow (#304): withdraw limited to ${formatUsdc(availableCash)} available cash.`
                : null
            }
          />

          {withdrawOverCash && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--r-sm)] border border-warn/45 bg-warn-fill/65 p-3.5 text-[13px] text-ink-2"
            >
              <TriangleAlertIcon size={16} className="mt-0.5 shrink-0 text-warn" />
              <span>
                The remaining pool USDC is currently lent against locked ORSH shares. You can
                withdraw up to {formatUsdc(availableCash)} right now.
              </span>
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            disabled={parsed <= 0n || withdrawOverCash}
            onClick={handleSubmit}
          >
            {tab === "deposit" ? `Deposit ${amountStr || "0"} USDC` : `Withdraw ${amountStr || "0"} USDC`}
          </Button>

          <Stepper state={txState} />
        </Card>

        <Card className="xl:col-span-5 space-y-5">
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
              Your pool position
            </span>
            <SimulatedBadge />
          </div>

          <div>
            <p className="font-ledger text-[32px] font-medium text-ink">
              {formatShares(userShares)} <span className="text-[14px] text-muted">LP shares</span>
            </p>
            <p className="mt-1 text-[13px] text-ink-2">
              {effectiveState === "empty"
                ? "Deposit simulated USDC to mint interest-bearing pool shares."
                : "Exchange rate 1.0000 USDC per pool share (fixture snapshot at Beat B01)."}
            </p>
          </div>

          <ReceiptCard
            title="Latest pool deposit receipt (Beat B01)"
            outcome="success"
            txHash="4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db"
            ledger={6316881}
            simulated
            summary="2,000,000.00 USDC supplied to Oriel Market pool on Stellar Testnet."
          />
        </Card>
      </div>
    </div>
  );
}
