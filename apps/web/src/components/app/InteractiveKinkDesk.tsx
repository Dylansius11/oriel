"use client";

import { type PointerEvent, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { computeBorrowAprPct, type PoolRateModelParams } from "../../lib/data/wave1-logic";
import { formatBps, formatUnits } from "../../lib/format";
import { RegistrationFrame } from "../engraving";

export interface InteractiveKinkDeskProps {
  manifest: ArtManifest;
  cash: bigint;
  borrows: bigint;
  reserves: bigint;
  utilizationBps: number;
  borrowAprBps: number;
  reserveFactorBps: number;
  baseBps: number;
  slope1Bps: number;
  slope2Bps: number;
  kinkBps: number;
  tradeMode: "deposit" | "withdraw";
  tradeAmount: bigint;
  exceedsCash: boolean;
}

function formatAprLabel(pct: number): string {
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function computeSupplyAprPct(borrowAprPct: number, uPct: number, reserveFactorBps: number): number {
  return borrowAprPct * (uPct / 100) * (1 - reserveFactorBps / 10_000);
}

/**
 * Engraved Liquidity Tank & Kink Rate Instrument (/app/earn):
 * Hairline composition bar, interactive kink rate curve driven by manifest rate params,
 * and 3-column protection strip.
 */
export function InteractiveKinkDesk({
  cash,
  borrows,
  reserves,
  utilizationBps,
  borrowAprBps,
  reserveFactorBps,
  baseBps,
  slope1Bps,
  slope2Bps,
  kinkBps,
  tradeMode,
  tradeAmount,
  exceedsCash,
}: InteractiveKinkDeskProps) {
  const [hoverUtil, setHoverUtil] = useState<number | null>(null);

  const rateParams: PoolRateModelParams = {
    baseBps,
    slope1Bps,
    slope2Bps,
    kinkBps,
  };
  const totalSupplied = cash + borrows;
  const utilPct = Math.min(100, utilizationBps / 100);
  const kinkPct = kinkBps / 100;
  const baseAprPct = computeBorrowAprPct(0, rateParams);
  const kinkAprPct = computeBorrowAprPct(kinkPct, rateParams);
  const maxAprPct = computeBorrowAprPct(100, rateParams);
  const baseAprLabel = formatAprLabel(baseAprPct);
  const kinkAprLabel = formatAprLabel(kinkAprPct);
  const maxAprLabel = formatAprLabel(maxAprPct);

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
  const projBorrowAprPct = computeBorrowAprPct(projUtilPct, rateParams);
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
  const yAxisMax = Math.max(10, Math.ceil(maxAprPct / 5) * 5);
  const yTicks = [0, yAxisMax * 0.25, yAxisMax * 0.5, yAxisMax * 0.75, yAxisMax];
  const curveX = (u: number) => xMin + (u / 100) * (xMax - xMin);
  const curveY = (apr: number) =>
    yBottom - (Math.min(yAxisMax, Math.max(0, apr)) / yAxisMax) * (yBottom - yTop);

  const curX = curveX(utilPct);
  const curY = curveY(borrowAprBps / 100);
  const projX = curveX(projUtilPct);
  const projY = curveY(projBorrowAprPct);

  const inspectedUtil = hoverUtil ?? utilPct;
  const inspectedBorrowApr =
    hoverUtil !== null
      ? computeBorrowAprPct(hoverUtil, rateParams)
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
    <div className="space-y-5">
      {/* 1. Pool Composition */}
      <RegistrationFrame surface="vellum" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-mono-label text-muted">Lending pool</span>
            <h2 className="mt-1 font-display text-[22px] leading-tight text-ink">
              Where the money is
            </h2>
          </div>
          <span className="font-mono text-[12px] font-medium text-ink tabular-nums">
            {formatBps(utilizationBps)}
            {hasProjDelta && (
              <span className={tradeMode === "deposit" ? "text-ok" : "text-ochre-text"}>
                {" "}
                → {projUtilPct.toFixed(1)}%
              </span>
            )}
          </span>
        </div>

        {/* Hairline Tank */}
        <div className="relative h-8 w-full border border-hairline bg-paper flex overflow-hidden">
          <div
            className="h-full min-w-0 shrink-0 overflow-hidden bg-ink text-bone flex items-center justify-center px-1.5 sm:px-2.5 transition-[width] duration-[var(--d-base)]"
            style={{ width: `${borrowsWidth}%` }}
          >
            {borrowsWidth >= 18 && (
              <span className="hidden sm:inline font-mono text-[11px] truncate tabular-nums">
                Lent ${formatUnits(borrows, { maxFractionDigits: 0 })}
              </span>
            )}
          </div>

          <div
            className="relative h-full min-w-0 shrink-0 overflow-hidden bg-ok-fill flex items-center justify-center px-1.5 sm:px-2.5 transition-[width] duration-[var(--d-base)]"
            style={{ width: `${idleCashWidth}%` }}
          >
            {idleCashWidth >= 18 && (
              <span className="hidden sm:inline font-mono text-[11px] font-medium text-ok truncate tabular-nums">
                Cash ${formatUnits(cash, { maxFractionDigits: 0 })}
              </span>
            )}

            {withdrawPreviewWidth > 0 && (
              <div
                className="absolute inset-y-0 right-0 bg-ochre/75 border-l border-ochre-text"
                style={{
                  width: `${Math.min(100, (withdrawPreviewWidth / Math.max(0.1, idleCashWidth)) * 100)}%`,
                }}
              />
            )}
          </div>

          {depositPreviewWidth > 0 && (
            <div
              className={cn(
                "h-full min-w-0 shrink-0 overflow-hidden bg-ok text-bone flex items-center justify-center transition-[width] duration-[var(--d-fast)]",
                depositPreviewWidth >= 10 && "px-1.5",
              )}
              style={{ width: `${depositPreviewWidth}%` }}
            >
              {depositPreviewWidth >= 10 && (
                <span className="hidden sm:inline font-mono text-[10.5px] truncate">+Deposit</span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-muted tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <span>Borrows ${formatUnits(borrows, { maxFractionDigits: 0 })}</span>
            <span>Idle ${formatUnits(cash, { maxFractionDigits: 0 })}</span>
            <span>Reserves ${formatUnits(reserves, { maxFractionDigits: 0 })}</span>
          </div>
          <span className="text-ink font-medium">{kinkPct}% kink</span>
        </div>
      </RegistrationFrame>

      {/* 2. Kink Interest Curve */}
      <RegistrationFrame surface="vellum" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <span className="font-mono-label text-muted">Interest rate</span>
            <h2 className="mt-1 font-display text-[22px] leading-tight text-ink">
              The rate rises when cash runs low
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px] tabular-nums">
            <span className="text-muted">
              Util <strong className="text-ink">{inspectedUtil.toFixed(0)}%</strong>
            </span>
            <span className="text-muted">
              Borrow <strong className="text-ink">{inspectedBorrowApr.toFixed(2)}%</strong>
            </span>
            <span className="text-muted">
              Supply <strong className="text-gilt-600">{inspectedSupplyApr.toFixed(2)}%</strong>
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 600 196"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverUtil(null)}
          className="w-full h-auto max-h-[228px] cursor-crosshair touch-none select-none"
          role="img"
          aria-label={`Interest rate curve from ${baseAprLabel} base to ${kinkAprLabel} at ${kinkPct}% utilization and ${maxAprLabel} at 100% utilization`}
        >
          <polygon
            points={`${curveX(0)},${yBottom} ${curveX(0)},${curveY(baseAprPct)} ${curveX(kinkPct)},${curveY(kinkAprPct)} ${curveX(100)},${curveY(maxAprPct)} ${curveX(100)},${yBottom}`}
            fill="var(--gilt-400)"
            fillOpacity="0.1"
          />

          <rect
            x={curveX(kinkPct)}
            y={yTop}
            width={curveX(100) - curveX(kinkPct)}
            height={yBottom - yTop}
            fill="var(--oxblood)"
            fillOpacity="0.05"
          />

          {yTicks.map((apr) => {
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
                  className="fill-muted font-mono text-[10.5px]"
                >
                  {formatAprLabel(apr)}
                </text>
              </g>
            );
          })}

          <line
            x1={curveX(kinkPct)}
            y1={yTop}
            x2={curveX(kinkPct)}
            y2={yBottom}
            stroke="var(--ink)"
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          <polyline
            points={`${curveX(0)},${curveY(baseAprPct)} ${curveX(kinkPct)},${curveY(kinkAprPct)} ${curveX(100)},${curveY(maxAprPct)}`}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="2"
            strokeLinejoin="miter"
          />

          {hoverUtil !== null && (
            <g>
              <line
                x1={hoverX}
                y1={yTop}
                x2={hoverX}
                y2={yBottom}
                stroke="var(--ink)"
                strokeOpacity="0.28"
                strokeWidth="1"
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

          {/* Current point */}
          <circle
            cx={curX}
            cy={curY}
            r="6"
            fill="var(--vellum)"
            stroke="var(--gilt-600)"
            strokeWidth="2.5"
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
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle
                cx={projX}
                cy={projY}
                r="5"
                fill="var(--vellum)"
                stroke={tradeMode === "deposit" ? "var(--ok)" : "var(--ochre-text)"}
                strokeWidth="2.4"
              />
              <text
                x={projX}
                y={Math.max(yTop + 14, projY - 12)}
                textAnchor="middle"
                className={cn(
                  "font-mono text-[10.5px] font-medium",
                  tradeMode === "deposit" ? "fill-ok" : "fill-ochre-text",
                )}
              >
                {projUtilPct.toFixed(0)}%
              </text>
            </g>
          )}

          <text x={curveX(0)} y="186" className="fill-muted font-mono text-[10.5px]">
            0% ({baseAprLabel})
          </text>
          <text x={curveX(50)} y="186" textAnchor="middle" className="fill-muted font-mono text-[10.5px]">
            50%
          </text>
          <text x={curveX(kinkPct)} y="186" textAnchor="middle" className="fill-ink font-mono text-[10.5px] font-medium">
            {kinkPct}% kink
          </text>
          <text x={curveX(100)} y="186" textAnchor="end" className="fill-oxblood font-mono text-[10.5px] font-medium">
            100%
          </text>
        </svg>
      </RegistrationFrame>

      {/* 3. Hairline 3-Column Protection Parameters (no circular art badges, no Layer pills) */}
      <RegistrationFrame surface="vellum" padded={false} className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-hairline">
        {[
          {
            code: "01",
            title: "111% min backing",
            detail: "90% foreclosure threshold, 0 bad debt in test run.",
          },
          {
            code: "02",
            title: `${reserveFactorBps / 100}% reserve factor`,
            detail: "Interest share plus 1% liquidation fee.",
          },
          {
            code: "03",
            title: `${kinkPct}% kink slope`,
            detail: `Rates rise to ${maxAprLabel} to preserve withdrawal liquidity.`,
          },
        ].map((item) => (
          <div key={item.code} className="p-4 sm:p-5 space-y-1">
            <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
              {item.code}
            </span>
            <p className="text-[14px] font-medium text-ink">{item.title}</p>
            <p className="text-[12.5px] leading-snug text-ink-2">{item.detail}</p>
          </div>
        ))}
      </RegistrationFrame>
    </div>
  );
}
