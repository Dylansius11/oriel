"use client";

import { useState } from "react";
import { computeLiquidationNav, computeMaxBorrow, formatBps, formatNav, formatUnits } from "../../lib/format";
import { RegistrationFrame } from "../engraving";

const SHARE = 10_000_000n;

export interface BorrowPreviewProps {
  /** Live share price, 7 decimals. */
  navPrice: bigint;
  /** Live borrow rate. Null when the pool could not be read. */
  aprBps: number | null;
  maxLtvBps: number;
  liquidationLtvBps: number;
  originationBps: number;
}

/**
 * A wallet-free estimate for visitors: two sliders, three answers. Uses the
 * same math as the real borrow form and never signs anything.
 */
export function BorrowPreview({
  navPrice,
  aprBps,
  maxLtvBps,
  liquidationLtvBps,
  originationBps,
}: BorrowPreviewProps) {
  const [shareCount, setShareCount] = useState(10_000);
  const [percent, setPercent] = useState(50);

  const shares = BigInt(shareCount) * SHARE;
  const value = (shares * navPrice) / SHARE;
  const cash = computeMaxBorrow(shares, navPrice, percent * 100, originationBps);
  const debt = (cash * BigInt(10_000 + originationBps)) / 10_000n;
  const riskPrice = computeLiquidationNav(debt, shares, liquidationLtvBps);
  const fallPercent = Math.max(0, Math.floor((1 - Number(riskPrice) / Number(navPrice)) * 100));
  const yearlyInterest = aprBps === null ? null : (debt * BigInt(Math.round(aprBps))) / 10_000n;
  const dollars = (amount: bigint) => `$${formatUnits(amount, { maxFractionDigits: 0 })}`;

  return (
    <RegistrationFrame surface="vellum" role="region" aria-label="Borrow estimate" className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-[22px] leading-tight text-ink">Try it before you connect</h2>
        <p className="text-[13.5px] text-muted">
          Move the two sliders. This is an estimate: nothing is signed and no money moves.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
        <div className="space-y-5">
          <label className="block space-y-2">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[13.5px] font-semibold text-ink">Shares you own</span>
              <span className="font-mono text-[14px] text-ink tabular-nums">
                {shareCount.toLocaleString("en-US")}, worth {dollars(value)}
              </span>
            </span>
            <input
              type="range"
              min={1_000}
              max={200_000}
              step={1_000}
              value={shareCount}
              onChange={(event) => setShareCount(Number(event.target.value))}
              className="h-8 w-full cursor-pointer accent-gilt-600"
            />
          </label>
          <label className="block space-y-2">
            <span className="flex items-baseline justify-between gap-3">
              <span className="text-[13.5px] font-semibold text-ink">How much of that to borrow</span>
              <span className="font-mono text-[14px] text-ink tabular-nums">{percent}%</span>
            </span>
            <input
              type="range"
              min={10}
              max={maxLtvBps / 100}
              step={5}
              value={percent}
              onChange={(event) => setPercent(Number(event.target.value))}
              className="h-8 w-full cursor-pointer accent-gilt-600"
            />
          </label>
        </div>

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--r-md)] bg-paper-2/60 p-4">
            <dt className="text-[12.5px] text-muted">You get</dt>
            <dd className="font-display-num mt-1 text-[28px] leading-none text-ink tabular-nums">{dollars(cash)}</dd>
            <dd className="mt-2 text-[12px] text-muted">test USDC. You keep your shares.</dd>
          </div>
          <div className="rounded-[var(--r-md)] bg-paper-2/60 p-4">
            <dt className="text-[12.5px] text-muted">Interest for a year</dt>
            <dd className="font-display-num mt-1 text-[28px] leading-none text-ink tabular-nums">
              {yearlyInterest === null ? "Unavailable" : dollars(yearlyInterest)}
            </dd>
            <dd className="mt-2 text-[12px] text-muted">
              {aprBps === null ? "Rate could not be read." : `At today's ${formatBps(aprBps)}. The rate can move.`}
            </dd>
          </div>
          <div className="rounded-[var(--r-md)] bg-paper-2/60 p-4">
            <dt className="text-[12.5px] text-muted">Shares at risk below</dt>
            <dd className="font-display-num mt-1 text-[28px] leading-none text-oxblood tabular-nums">
              ${formatNav(riskPrice)}
            </dd>
            <dd className="mt-2 text-[12px] text-muted">
              A {fallPercent}% fall from ${formatNav(navPrice)} a share.
            </dd>
          </div>
        </dl>
      </div>
    </RegistrationFrame>
  );
}
