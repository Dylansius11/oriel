"use client";

import { type PointerEvent, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { formatBps, formatUnits, formatUsdc } from "../../lib/format";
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
  /** Live LP trade preview from right ticket */
  tradeMode: "deposit" | "withdraw";
  tradeAmount: bigint;
  exceedsCash: boolean;
}

/** Piecewise variable kink borrow APR (%) for any utilization uPct in 0..100 */
function computeBorrowAprPct(uPct: number, kinkPct: number): number {
  const u = Math.min(100, Math.max(0, uPct));
  if (u <= kinkPct) {
    return 2 + (u / kinkPct) * 6; // 2% base -> 8% at 80% kink
  }
  return 8 + ((u - kinkPct) / (100 - kinkPct)) * 60; // 8% -> 68% steep slope
}

function computeSupplyAprPct(borrowAprPct: number, uPct: number, reserveFactorBps: number): number {
  return borrowAprPct * (uPct / 100) * (1 - reserveFactorBps / 10_000);
}

/**
 * Bespoke Oriel Instrument #4: Interactive Kink Rate Curve & Pool Composition Vessel.
 * - Top: Live Engraved Liquidity Tank showing Active Borrows, Idle Cash, Reserve Buffer,
 *   AND a translucent post-trade preview slice reacting to Deposit / Withdraw inputs.
 * - Middle: Full hover/touch scrubbable SVG Kink Curve (0%..100%) with crosshair readout
 *   plus Current Marker -> Projected Post-Trade Marker vector!
 * - Bottom: 3-Layer Visual Protection Cascade accented with Antique Balance Scales (A11).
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

  // Projected post-trade pool state (live Before -> After simulation)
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

  // Vessel segment widths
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

  // SVG Coordinate System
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
      {/* 1. LIVE POOL COMPOSITION VESSEL (ENGRAVED LIQUIDITY TANK) */}
      <div className="border border-hairline bg-paper p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
            LIQUIDITY COMPOSITION VESSEL
          </span>
          <span className="font-mono text-[10.5px] font-medium text-ink tabular-nums">
            {formatBps(utilizationBps)} utilized
            {hasProjDelta && (
              <span className={tradeMode === "deposit" ? "text-ok" : "text-ochre-text"}>
                {" "}
                -&gt; {projUtilPct.toFixed(2)}% projected
              </span>
            )}
          </span>
        </div>

        {/* Engraved Segmented Tank */}
        <div className="relative h-10 w-full border border-hairline bg-vellum flex overflow-visible">
          {/* Active Borrows (charcoal/gilt backed by ORSH) */}
          <div
            className="h-full bg-ink text-bone flex items-center justify-center overflow-hidden px-1.5 sm:px-2 transition-[width] duration-300"
            style={{ width: `${borrowsWidth}%` }}
          >
            {borrowsWidth >= 18 && (
              <span className="font-mono text-[9px] sm:text-[9.5px] uppercase tracking-[0.06em] truncate tabular-nums">
                <span className="sm:hidden">LENT</span>
                <span className="hidden sm:inline">
                  LENT ${formatUnits(borrows, { maxFractionDigits: 0 })}
                </span>
              </span>
            )}
          </div>

          {/* Idle Available Cash */}
          <div
            className="relative h-full bg-ok-fill/90 border-l border-hairline flex items-center justify-start sm:justify-center overflow-hidden px-2 transition-[width] duration-300"
            style={{ width: `${idleCashWidth}%` }}
          >
            {idleCashWidth >= 18 && (
              <span className="font-mono text-[9px] sm:text-[9.5px] font-medium uppercase tracking-[0.06em] text-ok truncate tabular-nums">
                <span className="sm:hidden">CASH</span>
                <span className="hidden sm:inline">
                  IDLE CASH ${formatUnits(cash, { maxFractionDigits: 0 })}
                </span>
              </span>
            )}

            {/* Withdraw slice overlay inside idle cash */}
            {withdrawPreviewWidth > 0 && (
              <div
                title="Projected withdrawal"
                className="absolute inset-y-0 right-0 bg-ochre/70 border-l-2 border-ochre-text transition-[width] duration-250"
                style={{
                  width: `${Math.min(100, (withdrawPreviewWidth / Math.max(0.1, idleCashWidth)) * 100)}%`,
                }}
              />
            )}
          </div>

          {/* Deposit expansion preview slice */}
          {depositPreviewWidth > 0 && (
            <div
              title="Projected new deposit"
              className="h-full bg-ok/25 border-l-2 border-dashed border-ok flex items-center justify-center overflow-hidden px-1 transition-[width] duration-250"
              style={{ width: `${depositPreviewWidth}%` }}
            >
              {depositPreviewWidth >= 8 && (
                <span className="font-mono text-[9px] font-medium text-ok truncate">+NEW</span>
              )}
            </div>
          )}

          {/* 80% Kink Vertical Guard Line */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 -bottom-2 w-[2px] bg-ink"
            style={{ left: `${kinkPct}%` }}
          />
        </div>

        {/* Vessel Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink-2 tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 bg-ink" />
              <span>Active Borrows (ORSH lien)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 bg-ok-fill border border-ok/40" />
              <span>Withdrawable Cash</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 bg-gilt-600" />
              <span>Reserves ({formatUsdc(reserves, 0)})</span>
            </span>
          </div>
          <span className="font-medium text-ink">80% KINK GUARD</span>
        </div>
      </div>

      {/* 2. INTERACTIVE SCRUBBABLE PIECEWISE KINK CURVE */}
      <div className="border border-hairline bg-paper p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="block font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
              INTERACTIVE KINK INTEREST MODEL (HOVER OR DRAG TO INSPECT)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10.5px] tabular-nums">
            <span className="border border-hairline bg-vellum px-2 py-0.5 text-ink">
              UTIL <strong>{inspectedUtil.toFixed(0)}%</strong>
            </span>
            <span className="border border-hairline bg-vellum px-2 py-0.5 text-ink">
              BORROW <strong>{inspectedBorrowApr.toFixed(2)}%</strong>
            </span>
            <span className="border border-hairline bg-vellum px-2 py-0.5 text-gilt-600">
              SUPPLY <strong>{inspectedSupplyApr.toFixed(2)}%</strong>
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 600 194"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverUtil(null)}
          className="w-full h-auto max-h-[240px] cursor-crosshair touch-none select-none"
          role="img"
          aria-label="Interactive interest rate kink curve from 2 percent base to 8 percent at 80 percent utilization and 68 percent at 100 percent utilization"
        >
          {/* Soft area fill under curve */}
          <polygon
            points={`${curveX(0)},${yBottom} ${curveX(0)},${curveY(2)} ${curveX(80)},${curveY(8)} ${curveX(100)},${curveY(68)} ${curveX(100)},${yBottom}`}
            fill="var(--gilt-400)"
            fillOpacity="0.09"
          />

          {/* Steep danger band > 80% kink */}
          <rect
            x={curveX(80)}
            y={yTop}
            width={curveX(100) - curveX(80)}
            height={yBottom - yTop}
            fill="var(--oxblood)"
            fillOpacity="0.045"
          />

          {/* Horizontal APR guide lines */}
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
                  strokeWidth="0.8"
                  strokeDasharray="3 4"
                />
                <text
                  x={xMin - 8}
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
            y1={yTop}
            x2={curveX(80)}
            y2={yBottom}
            stroke="var(--ink)"
            strokeOpacity="0.4"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Piecewise rate polyline */}
          <polyline
            points={`${curveX(0)},${curveY(2)} ${curveX(80)},${curveY(8)} ${curveX(100)},${curveY(68)}`}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="2.2"
          />

          {/* Hover / Scrub Crosshair */}
          {hoverUtil !== null && (
            <g>
              <line
                x1={hoverX}
                y1={yTop}
                x2={hoverX}
                y2={yBottom}
                stroke="var(--ink)"
                strokeOpacity="0.32"
                strokeWidth="1"
              />
              <line
                x1={xMin}
                y1={hoverY}
                x2={xMax}
                y2={hoverY}
                stroke="var(--ink)"
                strokeOpacity="0.22"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              <circle
                cx={hoverX}
                cy={hoverY}
                r="4.5"
                fill="var(--ink)"
                stroke="var(--vellum)"
                strokeWidth="1.8"
              />
            </g>
          )}

          {/* Current pool point */}
          <line
            x1={curX}
            y1={curY}
            x2={curX}
            y2={yBottom}
            stroke="var(--gilt-600)"
            strokeWidth="1.2"
            strokeDasharray="2 3"
          />
          <circle
            cx={curX}
            cy={curY}
            r="6"
            fill="var(--vellum)"
            stroke="var(--gilt-600)"
            strokeWidth="2.4"
          />

          {/* Projected post-trade point + vector when LP enters amount */}
          {hasProjDelta && (
            <g>
              <line
                x1={curX}
                y1={curY}
                x2={projX}
                y2={projY}
                stroke={tradeMode === "deposit" ? "var(--ok)" : "var(--ochre-text)"}
                strokeWidth="2"
                strokeDasharray="3 2"
              />
              <circle
                cx={projX}
                cy={projY}
                r="5.5"
                fill="var(--vellum)"
                stroke={tradeMode === "deposit" ? "var(--ok)" : "var(--ochre-text)"}
                strokeWidth="2.2"
              />
              <text
                x={projX}
                y={Math.max(yTop + 12, projY - 11)}
                textAnchor="middle"
                className={cn(
                  "font-mono text-[9px] font-medium",
                  tradeMode === "deposit" ? "fill-ok" : "fill-ochre-text",
                )}
              >
                AFTER ({projUtilPct.toFixed(0)}%)
              </text>
            </g>
          )}

          {/* Axis ticks */}
          <text x={curveX(0)} y="184" className="fill-muted font-mono text-[9.5px]">
            0% (2%)
          </text>
          <text x={curveX(50)} y="184" textAnchor="middle" className="fill-muted font-mono text-[9.5px]">
            50%
          </text>
          <text x={curveX(80)} y="184" textAnchor="middle" className="fill-ink font-mono text-[9.5px] font-medium">
            80% KINK
          </text>
          <text x={curveX(100)} y="184" textAnchor="end" className="fill-oxblood font-mono text-[9.5px]">
            100% (68%)
          </text>
        </svg>
      </div>

      {/* 3. VISUAL 3-LAYER LP PROTECTION WATERFALL (WITH ANTIQUE SCALES A11 VIGNETTE) */}
      <div className="border border-hairline bg-paper p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative size-12 shrink-0 rounded-full border border-hairline bg-vellum p-1.5 flex items-center justify-center">
              <div className="relative size-9">
                <Art id="A11" manifest={manifest} fill priority sizes="40px" />
              </div>
            </div>
            <div>
              <span className="block font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink">
                THREE-LAYER LOSS ABSORPTION WATERFALL
              </span>
              <span className="block font-mono text-[10px] text-muted">
                Verified 0.00 USDC bad debt on Beat B09 atomic foreclosure
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              step: "LAYER 01",
              title: "Borrower Collateral (111%+)",
              detail: "Atomic foreclosure at 90% LTV sells only needed ORSH at 3% discount.",
              tone: "border-ink/35 bg-vellum",
            },
            {
              step: "LAYER 02",
              title: "Protocol Reserve Buffer",
              detail: "10% interest reserve factor + 1% foreclosure fee absorb any shortfall first.",
              tone: "border-gilt-600/40 bg-vellum",
            },
            {
              step: "LAYER 03",
              title: "Senior LP Principal",
              detail: "Protected by steep +60% kink slope above 80% utilization to preserve cash.",
              tone: "border-ok/40 bg-ok-fill/35",
            },
          ].map((layer) => (
            <div key={layer.step} className={cn("border p-3.5 space-y-1.5", layer.tone)}>
              <span className="block font-mono text-[9.5px] font-medium uppercase tracking-[0.09em] text-muted">
                {layer.step}
              </span>
              <p className="font-serif text-[18px] leading-tight text-ink">{layer.title}</p>
              <p className="text-[12.5px] leading-snug text-ink-2">{layer.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
