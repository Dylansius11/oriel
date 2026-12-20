"use client";

import { type PointerEvent, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { formatBps, formatUnits } from "../../lib/format";
import { Art } from "../ui/Art";

export interface InteractiveKinkDeskProps {
  manifest: ArtManifest;
  cash: bigint;
  borrows: bigint;
  reserves: bigint;
  utilizationBps: number;
  borrowAprBps: number;
  reserveFactorBps: number;
  kinkBps: number;
  tradeMode: "deposit" | "withdraw";
  tradeAmount: bigint;
  exceedsCash: boolean;
}

function computeBorrowAprPct(uPct: number, kinkPct: number): number {
  const u = Math.min(100, Math.max(0, uPct));
  if (u <= kinkPct) {
    return 2 + (u / kinkPct) * 6;
  }
  return 8 + ((u - kinkPct) / (100 - kinkPct)) * 60;
}

function computeSupplyAprPct(borrowAprPct: number, uPct: number, reserveFactorBps: number): number {
  return borrowAprPct * (uPct / 100) * (1 - reserveFactorBps / 10_000);
}

/**
 * Friendly Interactive Liquidity Tank + Scrubbable Interest Rate Curve (/app/earn):
 * Replaces technical jargon with clear visual explanations:
 * 1. Pool Tank showing Lent Money vs Available Cash + live "+Your Deposit" / "-Withdrawal" slice.
 * 2. Interactive Curve you can hover/drag to see exact Borrower APR & Lender APR at any usage level.
 * 3. Clean 3-Layer Lender Safety Shield featuring Antique Balance Scales (A11).
 */
export function InteractiveKinkDesk({
  manifest,
  cash,
  borrows,
  reserves,
  utilizationBps,
  borrowAprBps,
  reserveFactorBps,
  kinkBps,
  tradeMode,
  tradeAmount,
  exceedsCash,
}: InteractiveKinkDeskProps) {
  const [hoverUtil, setHoverUtil] = useState<number | null>(null);

  const totalSupplied = cash + borrows;
  const utilPct = Math.min(100, utilizationBps / 100);
  const kinkPct = kinkBps / 100;

  const hasValidTrade = tradeAmount > 0n && !exceedsCash;
  const projCash = hasValidTrade
    ? tradeMode === "deposit"
      ? cash + tradeAmount
      : cash > tradeAmount
        ? cash - tradeAmount
        : 0n
    : cash;
  const projTotal = projCash + borrows;
  const projUtilPct =
    projTotal > 0n
      ? Math.min(100, (Number(borrows) / Number(projTotal)) * 100)
      : utilPct;
  const projBorrowAprPct = computeBorrowAprPct(projUtilPct, kinkPct);
  const hasProjDelta = hasValidTrade && Math.abs(projUtilPct - utilPct) >= 0.15;

  const safeDenom = Math.max(1, Number(projTotal > totalSupplied ? projTotal : totalSupplied));
  const borrowsWidth = Math.min(100, (Number(borrows) / safeDenom) * 100);
  const idleCashWidth = Math.min(100 - borrowsWidth, (Number(cash) / safeDenom) * 100);
  const depositPreviewWidth =
    hasValidTrade && tradeMode === "deposit"
      ? Math.min(100 - borrowsWidth - idleCashWidth, (Number(tradeAmount) / safeDenom) * 100)
      : 0;
  const withdrawPreviewWidth =
    hasValidTrade && tradeMode === "withdraw"
      ? Math.min(idleCashWidth, (Number(tradeAmount) / safeDenom) * 100)
      : 0;

  const xMin = 44;
  const xMax = 564;
  const yBottom = 166;
  const yTop = 20;
  const curveX = (u: number) => xMin + (u / 100) * (xMax - xMin);
  const curveY = (apr: number) => yBottom - (Math.min(70, apr) / 70) * (yBottom - yTop);

  const curX = curveX(utilPct);
  const curY = curveY(borrowAprBps / 100);
  const projX = curveX(projUtilPct);
  const projY = curveY(projBorrowAprPct);

  const inspectedUtil = hoverUtil ?? utilPct;
  const inspectedBorrowApr =
    hoverUtil !== null
      ? computeBorrowAprPct(hoverUtil, kinkPct)
      : borrowAprBps / 100;
  const inspectedSupplyApr = computeSupplyAprPct(
    inspectedBorrowApr,
    inspectedUtil,
    reserveFactorBps,
  );
  const hoverX = curveX(inspectedUtil);
  const hoverY = curveY(inspectedBorrowApr);

  const handlePointer = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * 600;
    const rawU = ((svgX - xMin) / (xMax - xMin)) * 100;
    setHoverUtil(Math.min(100, Math.max(0, Math.round(rawU))));
  };

  return (
    <div className="space-y-6">
      {/* 1. POOL LIQUIDITY BAR */}
      <div className="rounded-[18px] border border-hairline bg-vellum p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[24px] leading-tight text-ink">
              Pool balance breakdown
            </h2>
            <p className="text-[13.5px] text-ink-2 mt-0.5">
              See how much USDC is currently lent out vs ready for instant withdrawal.
            </p>
          </div>
          <span className="rounded-full bg-paper px-3 py-1 text-[13px] font-semibold text-ink tabular-nums">
            {formatBps(utilizationBps)} lent
            {hasProjDelta && (
              <span className={tradeMode === "deposit" ? "text-ok" : "text-ochre-text"}>
                {" "}
                -&gt; {projUtilPct.toFixed(1)}%
              </span>
            )}
          </span>
        </div>

        {/* Clean Rounded Composition Tank */}
        <div className="relative h-10 w-full rounded-full border border-hairline bg-paper flex overflow-hidden">
          <div
            className="h-full bg-ink text-bone flex items-center justify-center px-3 transition-[width] duration-300"
            style={{ width: `${borrowsWidth}%` }}
          >
            {borrowsWidth >= 18 && (
              <span className="text-[12px] font-semibold truncate tabular-nums">
                <span className="sm:hidden">Lent</span>
                <span className="hidden sm:inline">
                  Lent out ${formatUnits(borrows, { maxFractionDigits: 0 })}
                </span>
              </span>
            )}
          </div>

          <div
            className="relative h-full bg-ok-fill flex items-center justify-start sm:justify-center px-3 transition-[width] duration-300"
            style={{ width: `${idleCashWidth}%` }}
          >
            {idleCashWidth >= 18 && (
              <span className="text-[12px] font-semibold text-ok truncate tabular-nums">
                <span className="sm:hidden">Cash</span>
                <span className="hidden sm:inline">
                  Ready cash ${formatUnits(cash, { maxFractionDigits: 0 })}
                </span>
              </span>
            )}

            {withdrawPreviewWidth > 0 && (
              <div
                className="absolute inset-y-0 right-0 bg-ochre/75 border-l-2 border-ochre-text"
                style={{
                  width: `${Math.min(100, (withdrawPreviewWidth / Math.max(0.1, idleCashWidth)) * 100)}%`,
                }}
              />
            )}
          </div>

          {depositPreviewWidth > 0 && (
            <div
              className="h-full bg-ok text-bone flex items-center justify-center px-1.5 transition-[width] duration-250"
              style={{ width: `${depositPreviewWidth}%` }}
            >
              {depositPreviewWidth >= 10 && (
                <span className="hidden sm:inline text-[11.5px] font-semibold truncate">+You</span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-2 tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" />
              <span>Lent to borrowers</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-ok-fill border border-ok/50" />
              <span>Available to withdraw</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-gilt-600" />
              <span>Safety reserve (${formatUnits(reserves, { maxFractionDigits: 0 })})</span>
            </span>
          </div>
          <span className="font-semibold text-ink">80% target limit</span>
        </div>
      </div>

      {/* 2. INTERACTIVE RATE CURVE */}
      <div className="rounded-[18px] border border-hairline bg-vellum p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-[24px] leading-tight text-ink">
              How interest rates adjust
            </h2>
            <p className="text-[13.5px] text-ink-2 mt-0.5">
              Hover or drag across the curve to explore rates at any pool usage level.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold tabular-nums">
            <span className="rounded-full bg-paper px-3 py-1 text-ink">
              {inspectedUtil.toFixed(0)}% lent
            </span>
            <span className="rounded-full bg-paper px-3 py-1 text-ink">
              Borrow {inspectedBorrowApr.toFixed(2)}%
            </span>
            <span className="rounded-full bg-gilt-50 px-3 py-1 text-gilt-800">
              Earn {inspectedSupplyApr.toFixed(2)}%
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 600 196"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverUtil(null)}
          className="w-full h-auto max-h-[240px] cursor-crosshair touch-none select-none"
          role="img"
          aria-label="Interactive interest rate curve from 2 percent base to 8 percent at 80 percent usage and 68 percent at 100 percent usage"
        >
          <polygon
            points={`${curveX(0)},${yBottom} ${curveX(0)},${curveY(2)} ${curveX(80)},${curveY(8)} ${curveX(100)},${curveY(68)} ${curveX(100)},${yBottom}`}
            fill="var(--gilt-400)"
            fillOpacity="0.12"
          />

          <rect
            x={curveX(80)}
            y={yTop}
            width={curveX(100) - curveX(80)}
            height={yBottom - yTop}
            fill="var(--danger)"
            fillOpacity="0.06"
          />

          {[0, 20, 40, 60].map((apr) => {
            const y = curveY(apr);
            return (
              <g key={apr}>
                <line
                  x1={xMin}
                  y1={y}
                  x2={xMax}
                  y2={y}
                  stroke="var(--hairline)"
                  strokeWidth="1"
                />
                <text
                  x={xMin - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted font-sans text-[11px]"
                >
                  {apr}%
                </text>
              </g>
            );
          })}

          <line
            x1={curveX(80)}
            y1={yTop}
            x2={curveX(80)}
            y2={yBottom}
            stroke="var(--ink)"
            strokeOpacity="0.35"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />

          <polyline
            points={`${curveX(0)},${curveY(2)} ${curveX(80)},${curveY(8)} ${curveX(100)},${curveY(68)}`}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />

          {hoverUtil !== null && (
            <g>
              <line
                x1={hoverX}
                y1={yTop}
                x2={hoverX}
                y2={yBottom}
                stroke="var(--ink)"
                strokeOpacity="0.3"
                strokeWidth="1.2"
              />
              <circle
                cx={hoverX}
                cy={hoverY}
                r="5.5"
                fill="var(--ink)"
                stroke="var(--vellum)"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Current point */}
          <circle
            cx={curX}
            cy={curY}
            r="7"
            fill="var(--vellum)"
            stroke="var(--gilt-600)"
            strokeWidth="3"
          />

          {/* Projected post-trade point */}
          {hasProjDelta && (
            <g>
              <line
                x1={curX}
                y1={curY}
                x2={projX}
                y2={projY}
                stroke={tradeMode === "deposit" ? "var(--ok)" : "var(--ochre-text)"}
                strokeWidth="2.4"
                strokeDasharray="4 3"
              />
              <circle
                cx={projX}
                cy={projY}
                r="6"
                fill="var(--vellum)"
                stroke={tradeMode === "deposit" ? "var(--ok)" : "var(--ochre-text)"}
                strokeWidth="2.8"
              />
              <text
                x={projX}
                y={Math.max(yTop + 14, projY - 13)}
                textAnchor="middle"
                className={cn(
                  "font-sans text-[11px] font-semibold",
                  tradeMode === "deposit" ? "fill-ok" : "fill-ochre-text",
                )}
              >
                After: {projUtilPct.toFixed(0)}%
              </text>
            </g>
          )}

          <text x={curveX(0)} y="186" className="fill-muted font-sans text-[11px]">
            0% (2% min)
          </text>
          <text x={curveX(50)} y="186" textAnchor="middle" className="fill-muted font-sans text-[11px]">
            50%
          </text>
          <text x={curveX(80)} y="186" textAnchor="middle" className="fill-ink font-sans text-[11px] font-semibold">
            80% jump
          </text>
          <text x={curveX(100)} y="186" textAnchor="end" className="fill-danger font-sans text-[11px] font-semibold">
            100% (68%)
          </text>
        </svg>
      </div>

      {/* 3. HOW LENDERS STAY PROTECTED */}
      <div className="rounded-[18px] border border-hairline bg-vellum p-6 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="relative size-12 shrink-0 rounded-full border border-hairline bg-paper p-1.5 flex items-center justify-center">
            <div className="relative size-9">
              <Art id="A11" manifest={manifest} fill priority sizes="40px" />
            </div>
          </div>
          <div>
            <h2 className="font-display text-[22px] leading-tight text-ink">
              Three layers protecting lenders
            </h2>
            <p className="text-[13.5px] text-ink-2">
              Verified $0.00 bad debt during automatic stress payoff.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              badge: "Layer 1",
              title: "Over-collateralized shares",
              detail: "Every loan is backed by at least 111% in verified fund shares.",
            },
            {
              badge: "Layer 2",
              title: "Built-in safety reserve",
              detail: "10% of interest plus 1% payoff fees build a reserve cushion first.",
            },
            {
              badge: "Layer 3",
              title: "Cash protection curve",
              detail: "Rates jump steeply above 80% so borrowers repay and cash stays liquid.",
            },
          ].map((item) => (
            <div key={item.badge} className="rounded-[12px] bg-paper p-4 space-y-1.5">
              <span className="inline-flex rounded-full bg-vellum border border-hairline px-2.5 py-0.5 text-[11.5px] font-semibold text-ink-2">
                {item.badge}
              </span>
              <p className="text-[15px] font-semibold text-ink">{item.title}</p>
              <p className="text-[13px] leading-relaxed text-ink-2">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
