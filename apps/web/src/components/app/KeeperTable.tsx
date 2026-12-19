"use client";

import Link from "next/link";
import { useState } from "react";
import { FIXTURE_ADDRESSES, FIXTURE_AMOUNTS, FIXTURE_ASSET } from "../../content/fixtures";
import { useDevStateParam, useFixturePosition } from "../../lib/data/hooks";
import { formatBps, formatShares, formatUsdc, shortenAddress } from "../../lib/format";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ReceiptCard } from "../ui/ReceiptCard";
import { SimulatedBadge } from "../ui/SimulatedBadge";
import { StatusBadge } from "../ui/StatusBadge";
import { Stepper, type TxStepState } from "../ui/Stepper";
import { useToast } from "../ui/Toast";

type KeeperScreenState = "none" | "foreclosable" | "foreclosing" | "done";

export function KeeperTable() {
  const devParam = useDevStateParam() as KeeperScreenState | null;
  const effectiveState: KeeperScreenState = devParam ?? "foreclosable";
  const { data: position } = useFixturePosition("B08");
  const { push } = useToast();

  const [txState, setTxState] = useState<TxStepState>("idle");
  const [settled, setSettled] = useState(false);

  const isForeclosable = effectiveState === "foreclosable" && !settled;
  const isDone = effectiveState === "done" || settled;
  const isNone = effectiveState === "none";

  const activeStepper: TxStepState =
    effectiveState === "foreclosing" ? "submitted" : isDone ? "confirmed" : txState;

  const handleForeclose = () => {
    setTxState("building");
    window.setTimeout(() => setTxState("awaiting-signature"), 300);
    window.setTimeout(() => setTxState("submitted"), 800);
    window.setTimeout(() => {
      setTxState("confirmed");
      setSettled(true);
      push({
        title: "Atomic foreclosure settled",
        description: "1,159,822.55 ORSH sold, 40,177.45 ORSH returned to Alice, 0 bad debt.",
        tone: "ok",
      });
    }, 1450);
  };

  return (
    <div className="space-y-6">
      {/* Lead number */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="font-roman text-[11px] tracking-[0.2em] text-gilt-600">
            Permissionless settlement · Server demo liquidator
          </p>
          <h2 className="mt-2 font-display text-[32px] sm:text-[44px] font-light text-ink leading-[1.04]">
            {isForeclosable ? "1 loan foreclosable" : "0 loans foreclosable"}
          </h2>
          <p className="mt-2 max-w-[60ch] text-[15px] text-ink-2">
            Anyone can trigger foreclosure once LTV reaches 90.00% on a fresh NAV. The contract
            sells only what the debt needs and returns the rest to the holder atomically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge label="Simulated liquidator" size="md" />
          <StatusBadge
            status={isForeclosable ? "foreclosable" : "active"}
            label={isForeclosable ? "Actionable" : "All clear"}
          />
        </div>
      </div>

      {devParam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border border-hairline bg-paper-2/70 px-4 py-2 font-ledger text-[11px] text-ink-2">
          <span>Inspecting state: {devParam}</span>
          <div className="flex flex-wrap gap-2">
            {(["none", "foreclosable", "foreclosing", "done"] as const).map((s) => (
              <Link
                key={s}
                href={`/app/keeper?state=${s}`}
                className={s === devParam ? "font-medium text-ink underline" : "hover:text-ink"}
              >
                {s}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Loans table */}
      <Card padded="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-5 py-4">
          <span className="font-roman text-[10px] tracking-[0.2em] text-muted">
            Monitored Oriel positions
          </span>
          <span className="font-ledger text-[11px] text-muted">
            Allowlisted liquidator: {shortenAddress(FIXTURE_ADDRESSES.liquidator, 6, 4)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-hairline bg-paper/70 font-roman text-[10px] tracking-[0.18em] text-muted">
                <th className="px-5 py-3 font-medium">Loan / Account</th>
                <th className="px-5 py-3 font-medium">Collateral</th>
                <th className="px-5 py-3 font-medium">LTV</th>
                <th className="px-5 py-3 font-medium">Debt</th>
                <th className="px-5 py-3 font-medium">Expected proceeds</th>
                <th className="px-5 py-3 font-medium">Discount</th>
                <th className="px-5 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {isNone ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-ink-2">
                    No loans are at or above 90.00% LTV. Mark NAV down to 0.9000 in the Issuer
                    console to stage a foreclosure.
                  </td>
                </tr>
              ) : (
                <tr>
                  <td className="px-5 py-4">
                    <p className="font-ledger font-medium text-ink">Loan #1</p>
                    <p className="font-ledger text-[12px] text-muted">
                      {shortenAddress(position?.account ?? FIXTURE_ADDRESSES.aliceOrielAccount, 6, 4)}
                    </p>
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-ledger text-ink">
                      {formatShares(FIXTURE_AMOUNTS.aliceShares)} {FIXTURE_ASSET.code}
                    </p>
                    <p className="font-ledger text-[11px] text-muted">NAV 0.9000 · Fresh</p>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2">
                      <span className="font-ledger font-medium text-danger">
                        {isDone ? "0.00%" : formatBps(position?.ltvBps ?? 9282)}
                      </span>
                      <StatusBadge
                        status={isDone ? "closed" : "foreclosable"}
                        label={isDone ? "Settled" : "Foreclosable"}
                      />
                    </div>
                  </td>
                  <td className="px-5 py-4 font-ledger text-ink">
                    {isDone ? "0.00 USDC" : formatUsdc(FIXTURE_AMOUNTS.debtWithFee)}
                  </td>
                  <td className="px-5 py-4 font-ledger text-ink">
                    {formatUsdc(FIXTURE_AMOUNTS.foreclosureProceeds)}
                  </td>
                  <td className="px-5 py-4 font-ledger text-ink-2">3.00% (1.00% fee)</td>
                  <td className="px-5 py-4 text-right">
                    <Button
                      variant={isDone ? "ghost" : "danger"}
                      size="sm"
                      disabled={isDone || effectiveState === "foreclosing"}
                      onClick={handleForeclose}
                    >
                      {isDone
                        ? "Settled"
                        : effectiveState === "foreclosing"
                          ? "Settling..."
                          : "Foreclose (demo)"}
                    </Button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Stepper
        state={activeStepper}
        detail={
          activeStepper === "submitted"
            ? "Demo liquidator authorizing USDC payoff and receiving 1,159,822.55 ORSH atomically..."
            : activeStepper === "confirmed"
              ? "Debt cleared with 0 bad debt. 40,177.45 ORSH returned to Alice's Oriel account."
              : undefined
        }
      />

      {isDone && (
        <ReceiptCard
          title="Atomic foreclosure complete (Beat B09)"
          outcome="success"
          txHash="62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d"
          ledger={6316900}
          simulated
          summary="Sold 1,159,822.55 ORSH for 1,012,525.09 USDC proceeds (10,025.00 USDC fee to reserves). Bad debt: 0. 40,177.45 ORSH returned untouched to Alice."
        />
      )}
    </div>
  );
}
