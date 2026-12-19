import { cn } from "../../lib/cn";
import { WaxSeal, type WaxSealTone } from "../engraving";

export interface AstrolabeDialProps {
  /** LTV percentage in 0..100 */
  ltvPercent: number;
  statusLabel: string;
  statusCode?: string;
  statusTone: WaxSealTone;
  navText: string;
  liquidationNavText?: string;
  className?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Astrolabe Health Instrument (revamp-v2 section 7.3):
 * Engraved semicircular scale (0% to 100%) with hairline degree ticks, emphasized
 * 85/87/90 threshold markers, single gilt/risk-ramp arc to current LTV, orbital
 * engraved pointer riding along the ring (never obscuring the center numeral),
 * accessible numeric text, and pressed wax status seal.
 */
export function AstrolabeDial({
  ltvPercent,
  statusLabel,
  statusCode,
  statusTone,
  navText,
  liquidationNavText,
  className,
}: AstrolabeDialProps) {
  const clamped = Math.min(100, Math.max(0, ltvPercent));
  const angle = (clamped / 100) * 180;

  const cx = 150;
  const cy = 150;
  const radius = 108;

  const arcStroke =
    clamped >= 90
      ? "var(--oxblood)"
      : clamped >= 87
        ? "var(--ochre-text)"
        : "var(--gilt-600)";

  const ticks = Array.from({ length: 21 }, (_, idx) => idx * 5);
  const thresholds = [
    { pct: 85, tone: "var(--ink)" },
    { pct: 87, tone: "var(--ochre-text)" },
    { pct: 90, tone: "var(--oxblood)" },
  ];

  // Precision orbital pointer on the astrolabe ring (outer tip + inner caret + center jewel)
  const ptrOuter = polarToCartesian(cx, cy, radius + 11, angle);
  const ptrInner = polarToCartesian(cx, cy, radius - 13, angle);
  const ptrDot = polarToCartesian(cx, cy, radius, angle);

  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <div className="relative w-full max-w-[290px]">
        <svg
          viewBox="0 0 300 178"
          className="w-full h-auto overflow-visible"
          aria-hidden="true"
        >
          {/* Astrolabe inner & outer engraved guide rings */}
          <path
            d={describeArc(cx, cy, radius - 18, 0, 180)}
            fill="none"
            stroke="var(--hairline)"
            strokeWidth="0.7"
            strokeDasharray="2 3"
          />
          <path
            d={describeArc(cx, cy, radius + 13, 0, 180)}
            fill="none"
            stroke="var(--hairline)"
            strokeWidth="0.6"
          />

          {/* Base semicircular track */}
          <path
            d={describeArc(cx, cy, radius, 0, 180)}
            fill="none"
            stroke="var(--hairline)"
            strokeWidth="5"
          />

          {/* Active gilt / risk-ramp LTV arc */}
          {clamped > 0.5 && (
            <path
              d={describeArc(cx, cy, radius, 0, angle)}
              fill="none"
              stroke={arcStroke}
              strokeWidth="5.5"
              className="transition-all duration-500 ease-[var(--ease-out)]"
            />
          )}

          {/* Engraved fine degree ticks every 5% */}
          {ticks.map((pct) => {
            const deg = (pct / 100) * 180;
            const isMajor = pct % 25 === 0;
            const p1 = polarToCartesian(cx, cy, radius + 5, deg);
            const p2 = polarToCartesian(cx, cy, radius + (isMajor ? 14 : 9), deg);
            return (
              <line
                key={pct}
                x1={p1.x.toFixed(1)}
                y1={p1.y.toFixed(1)}
                x2={p2.x.toFixed(1)}
                y2={p2.y.toFixed(1)}
                stroke="var(--ink)"
                strokeOpacity={isMajor ? 0.45 : 0.2}
                strokeWidth={isMajor ? 1 : 0.7}
              />
            );
          })}

          {/* Threshold ticks at 85, 87, 90 */}
          {thresholds.map((th) => {
            const deg = (th.pct / 100) * 180;
            const inner = polarToCartesian(cx, cy, radius - 8, deg);
            const outer = polarToCartesian(cx, cy, radius + 18, deg);
            return (
              <line
                key={th.pct}
                x1={inner.x.toFixed(1)}
                y1={inner.y.toFixed(1)}
                x2={outer.x.toFixed(1)}
                y2={outer.y.toFixed(1)}
                stroke={th.tone}
                strokeWidth="1.5"
              />
            );
          })}

          {/* Orbital astrolabe index pointer (cleanly frames the ring without crossing center type) */}
          <line
            x1={ptrInner.x.toFixed(1)}
            y1={ptrInner.y.toFixed(1)}
            x2={ptrOuter.x.toFixed(1)}
            y2={ptrOuter.y.toFixed(1)}
            stroke="var(--ink)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle
            cx={ptrDot.x.toFixed(1)}
            cy={ptrDot.y.toFixed(1)}
            r="5"
            fill="var(--vellum)"
            stroke="var(--ink)"
            strokeWidth="1.8"
          />
          <circle
            cx={ptrDot.x.toFixed(1)}
            cy={ptrDot.y.toFixed(1)}
            r="2"
            fill={arcStroke}
          />

          {/* Clean 0% and 100% floor labels */}
          <text x={cx - radius} y={cy + 20} textAnchor="middle" className="fill-muted font-mono text-[9.5px]">
            0%
          </text>
          <text x={cx + radius} y={cy + 20} textAnchor="middle" className="fill-muted font-mono text-[9.5px]">
            100%
          </text>
        </svg>

        {/* Accessible text readout seated cleanly inside the open ring */}
        <div className="absolute inset-x-0 bottom-[32px] flex flex-col items-center">
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
            CURRENT LTV
          </span>
          <span className="font-display-num text-[44px] leading-none text-ink mt-1">
            {clamped.toFixed(2)}%
          </span>
        </div>
      </div>

      {/* Engraved threshold legend */}
      <div className="mt-1 flex items-center justify-center gap-4 font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted tabular-nums">
        <span>MAX 85%</span>
        <span className="text-ochre-text">WARN 87%</span>
        <span className="text-oxblood">LIQ 90%</span>
      </div>

      {/* Status wax seal */}
      <div className="mt-5">
        <WaxSeal label={statusLabel} code={statusCode} tone={statusTone} size="md" />
      </div>

      {/* NAV & Liquidation threshold metadata */}
      <div className="mt-5 grid w-full grid-cols-2 gap-3 border-t border-hairline pt-4 text-left">
        <div>
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Issuer NAV
          </span>
          <span className="mt-1 block font-mono text-[15px] font-medium text-ink tabular-nums">
            {navText}
          </span>
        </div>
        <div>
          <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
            Liquidation NAV
          </span>
          <span className="mt-1 block font-mono text-[15px] font-medium text-ink tabular-nums">
            {liquidationNavText ?? "$0.9282"}
          </span>
        </div>
      </div>
    </div>
  );
}
