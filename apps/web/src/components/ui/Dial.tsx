"use client";

import { cn } from "../../lib/cn";

export interface DialProps {
  ltvPercent: number;
  maxBorrow?: number;
  warning?: number;
  liquidation?: number;
  size?: number;
  surface?: "paper" | "basalt";
  label?: string;
  className?: string;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, radius: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * LTV gauge with threshold ticks at 85% (max borrow), 87% (warning), 90% (foreclosure).
 * Exposes final value as text for screen readers.
 */
export function Dial({
  ltvPercent,
  maxBorrow = 85,
  warning = 87,
  liquidation = 90,
  size = 240,
  surface = "paper",
  label = "Loan to value",
  className,
}: DialProps) {
  const clamped = Math.max(0, Math.min(100, ltvPercent));
  const startAngle = -132;
  const endAngle = 132;
  const sweep = endAngle - startAngle;
  const cx = 120;
  const cy = 124;
  const radius = 92;

  const angleFor = (pct: number) => startAngle + (Math.max(0, Math.min(100, pct)) / 100) * sweep;
  const activeAngle = angleFor(clamped);

  const toneColor =
    clamped >= liquidation
      ? "var(--danger)"
      : clamped >= warning
        ? "var(--warn)"
        : "var(--gilt-400)";

  const trackColor = surface === "paper" ? "var(--hairline)" : "rgba(243,238,227,0.14)";
  const tickColor = surface === "paper" ? "var(--ink-2)" : "rgba(243,238,227,0.72)";

  const ticks = [
    { value: maxBorrow, label: `${maxBorrow}%`, emphasis: false },
    { value: warning, label: `${warning}%`, emphasis: false },
    { value: liquidation, label: `${liquidation}%`, emphasis: true },
  ];

  const pointerPos = polarToCartesian(cx, cy, radius, activeAngle);

  return (
    <div
      className={cn("relative inline-flex flex-col items-center select-none", className)}
      style={{ width: size }}
    >
      <svg
        width={size}
        height={Math.round(size * 0.88)}
        viewBox="0 0 240 212"
        role="img"
        aria-label={`${label}: ${clamped.toFixed(2)} percent`}
        className="overflow-visible"
      >
        {/* Background arc */}
        <path
          d={describeArc(cx, cy, radius, startAngle, endAngle)}
          fill="none"
          stroke={trackColor}
          strokeWidth={8}
          strokeLinecap="round"
        />

        {/* Warning-to-liquidation zone subtle tint */}
        <path
          d={describeArc(cx, cy, radius, angleFor(warning), angleFor(liquidation))}
          fill="none"
          stroke="var(--warn)"
          strokeOpacity={0.32}
          strokeWidth={8}
        />

        {/* Above liquidation zone tint */}
        <path
          d={describeArc(cx, cy, radius, angleFor(liquidation), endAngle)}
          fill="none"
          stroke="var(--danger)"
          strokeOpacity={0.38}
          strokeWidth={8}
          strokeLinecap="round"
        />

        {/* Active value arc */}
        {clamped > 0.2 && (
          <path
            d={describeArc(cx, cy, radius, startAngle, activeAngle)}
            fill="none"
            stroke={toneColor}
            strokeWidth={8}
            strokeLinecap="round"
            style={{
              transition: "stroke 320ms var(--ease-out)",
            }}
          />
        )}

        {/* Threshold ticks: 85, 87, 90 */}
        {ticks.map((tick) => {
          const ang = angleFor(tick.value);
          const inner = polarToCartesian(cx, cy, radius - 11, ang);
          const outer = polarToCartesian(cx, cy, radius + 9, ang);
          return (
            <g key={tick.value}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={tick.emphasis ? "var(--danger)" : tickColor}
                strokeWidth={tick.emphasis ? 2 : 1.25}
              />
            </g>
          );
        })}

        {/* Active needle dot */}
        <circle
          cx={pointerPos.x}
          cy={pointerPos.y}
          r={5.5}
          fill={surface === "paper" ? "var(--vellum)" : "var(--basalt)"}
          stroke={toneColor}
          strokeWidth={2.5}
        />

        {/* Scale labels */}
        <text
          x={24}
          y={204}
          fill={surface === "paper" ? "var(--muted)" : "rgba(243,238,227,0.5)"}
          fontSize="10"
          className="font-ledger"
        >
          0%
        </text>
        <text
          x={186}
          y={204}
          fill={surface === "paper" ? "var(--muted)" : "rgba(243,238,227,0.5)"}
          fontSize="10"
          className="font-ledger"
        >
          100%
        </text>
      </svg>

      {/* Center readout */}
      <div className="pointer-events-none absolute inset-x-0 top-[40%] flex flex-col items-center text-center">
        <span
          className={cn(
            "font-roman text-[10px] tracking-[0.2em]",
            surface === "paper" ? "text-muted" : "text-bone/60",
          )}
        >
          {label}
        </span>
        <span
          className={cn(
            "mt-1 font-ledger text-[30px] font-medium tracking-[-0.02em] leading-none",
            surface === "paper" ? "text-ink" : "text-bone",
          )}
        >
          {clamped.toFixed(2)}%
        </span>
      </div>

      {/* Threshold legend */}
      <div
        className={cn(
          "mt-1 flex items-center justify-center gap-3 font-ledger text-[11px]",
          surface === "paper" ? "text-muted" : "text-bone/65",
        )}
      >
        <span>Max {maxBorrow}%</span>
        <span aria-hidden="true" className="text-hairline">/</span>
        <span className="text-warn">Warn {warning}%</span>
        <span aria-hidden="true" className="text-hairline">/</span>
        <span className="text-danger">Liq {liquidation}%</span>
      </div>
    </div>
  );
}
