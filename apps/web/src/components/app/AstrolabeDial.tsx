import { cn } from "../../lib/cn";
import { WaxSeal } from "../engraving";

export interface AstrolabeDialProps {
  /** Current LTV percentage in 0..100 */
  ltvPercent: number;
  /** Optional simulated target LTV percentage (e.g. after planned repayment or borrow more) */
  projectedLtvPercent?: number | null;
  /** Label shown beside projectedLtvPercent (defaults to "After repay") */
  projectionLabel?: string;
  /** Optional tone override for projected arc/label ("ok" for repay, "ochre"/"oxblood" for borrow more) */
  projectionTone?: "ok" | "ochre" | "oxblood";
  statusLabel: string;
  statusCode?: string;
  statusTone: "ok" | "ochre" | "oxblood" | "ink" | "sim" | "bone";
  navText: string;
  liquidationNavText?: string;
  previewBadge?: string | null;
  /** Render light vellum instrument or dark basalt instrument */
  surface?: "light" | "dark";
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
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const THRESHOLD_TICKS = [85, 87, 90] as const;

/**
 * Engraved Astrolabe LTV Instrument:
 * Hairline concentric calibration arcs, explicit 85/87/90% threshold ticks,
 * single signal-accent active arc (gilt in healthy range, ochre at 87%, oxblood at 90%),
 * and WaxSeal status stamp instead of rounded pill bubbles.
 */
export function AstrolabeDial({
  ltvPercent,
  projectedLtvPercent,
  projectionLabel = "After repay",
  projectionTone = "ok",
  statusLabel,
  statusCode,
  statusTone,
  navText,
  liquidationNavText,
  previewBadge,
  surface = "light",
  className,
}: AstrolabeDialProps) {
  const isDark = surface === "dark";
  const clamped = Math.min(100, Math.max(0, ltvPercent));
  const angle = (clamped / 100) * 180;

  const hasProjection =
    typeof projectedLtvPercent === "number" &&
    Math.abs(projectedLtvPercent - clamped) >= 0.25;
  const projClamped = hasProjection
    ? Math.min(100, Math.max(0, projectedLtvPercent))
    : clamped;
  const projAngle = (projClamped / 100) * 180;

  const cx = 150;
  const cy = 148;
  const radius = 108;

  const arcStroke =
    clamped >= 90
      ? isDark
        ? "var(--danger-dark)"
        : "var(--oxblood)"
      : clamped >= 87
        ? isDark
          ? "var(--gilt-200)"
          : "var(--ochre-text)"
        : isDark
          ? "var(--gilt-400)"
          : "var(--gilt-600)";

  const trackColor = isDark ? "rgba(243, 238, 227, 0.14)" : "var(--hairline)";
  const hairlineColor = isDark ? "rgba(243, 238, 227, 0.22)" : "rgba(21, 20, 18, 0.22)";
  const projColor =
    projectionTone === "oxblood"
      ? isDark
        ? "var(--danger-dark)"
        : "var(--oxblood)"
      : projectionTone === "ochre"
        ? isDark
          ? "var(--gilt-200)"
          : "var(--ochre-text)"
        : isDark
          ? "var(--ok-dark)"
          : "var(--ok)";

  const ptrDot = polarToCartesian(cx, cy, radius, angle);
  const projDot = polarToCartesian(cx, cy, radius - 14, projAngle);

  const sealTone =
    isDark && statusTone === "ink"
      ? "bone"
      : isDark && statusTone === "ok"
        ? "bone"
        : statusTone;

  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <div className="relative w-full max-w-[272px]">
        <svg
          viewBox="0 0 300 172"
          className="w-full h-auto overflow-visible"
          aria-hidden="true"
        >
          {/* Inner engraved reference ring */}
          <path
            d={describeArc(cx, cy, radius - 14, 0, 180)}
            fill="none"
            stroke={hairlineColor}
            strokeWidth="0.75"
            strokeDasharray="2 3"
          />

          {/* Base track */}
          <path
            d={describeArc(cx, cy, radius, 0, 180)}
            fill="none"
            stroke={trackColor}
            strokeWidth="6"
          />

          {/* Calibrated 85..90% warning zone & 90..100% liquidation zone */}
          <path
            d={describeArc(cx, cy, radius, (85 / 100) * 180, (90 / 100) * 180)}
            fill="none"
            stroke="var(--ochre)"
            strokeWidth="6"
            strokeOpacity={isDark ? "0.55" : "0.95"}
          />
          <path
            d={describeArc(cx, cy, radius, (90 / 100) * 180, 180)}
            fill="none"
            stroke={isDark ? "var(--danger-dark)" : "var(--oxblood)"}
            strokeWidth="6"
            strokeOpacity={isDark ? "0.45" : "0.45"}
          />

          {/* Active fill arc */}
          {clamped > 0.5 && (
            <path
              d={describeArc(cx, cy, radius, 0, angle)}
              fill="none"
              stroke={arcStroke}
              strokeWidth="6"
              className="transition-all duration-[var(--d-base)] ease-[var(--ease-out)]"
            />
          )}

          {/* Engraved 85 / 87 / 90 threshold registration ticks */}
          {THRESHOLD_TICKS.map((tick) => {
            const deg = (tick / 100) * 180;
            const inner = polarToCartesian(cx, cy, radius - 8, deg);
            const outer = polarToCartesian(cx, cy, radius + 7, deg);
            return (
              <line
                key={tick}
                x1={inner.x.toFixed(1)}
                y1={inner.y.toFixed(1)}
                x2={outer.x.toFixed(1)}
                y2={outer.y.toFixed(1)}
                stroke={isDark ? "var(--bone)" : "var(--ink)"}
                strokeOpacity={tick === 90 ? "0.85" : "0.45"}
                strokeWidth={tick === 90 ? "1.4" : "1"}
              />
            );
          })}

          {/* Optional projected target inner arc */}
          {hasProjection && (
            <>
              <path
                d={describeArc(
                  cx,
                  cy,
                  radius - 14,
                  Math.min(angle, projAngle),
                  Math.max(angle, projAngle),
                )}
                fill="none"
                stroke={projColor}
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle
                cx={projDot.x.toFixed(1)}
                cy={projDot.y.toFixed(1)}
                r="4"
                fill={isDark ? "var(--basalt)" : "var(--vellum)"}
                stroke={projColor}
                strokeWidth="2"
              />
            </>
          )}

          {/* Crisp calibrated needle reticle */}
          <circle
            cx={ptrDot.x.toFixed(1)}
            cy={ptrDot.y.toFixed(1)}
            r="6.5"
            fill={isDark ? "var(--basalt)" : "var(--vellum)"}
            stroke={arcStroke}
            strokeWidth="2.5"
          />

          <text
            x={cx - radius}
            y={cy + 18}
            textAnchor="middle"
            className={cn(
              "font-mono text-[10px]",
              isDark ? "fill-bone-muted" : "fill-muted",
            )}
          >
            0%
          </text>
          <text
            x={cx + radius}
            y={cy + 18}
            textAnchor="middle"
            className={cn(
              "font-mono text-[10px]",
              isDark ? "fill-bone-muted" : "fill-muted",
            )}
          >
            100%
          </text>
        </svg>

        {/* Center Readout */}
        <div className="absolute inset-x-0 bottom-[6px] flex flex-col items-center">
          <span
            className={cn(
              "font-mono text-[10.5px] uppercase tracking-[0.08em]",
              isDark ? "text-bone-muted" : "text-muted",
            )}
          >
            {previewBadge ?? "LTV"}
          </span>
          <span
            className={cn(
              "font-display-num text-[40px] leading-none mt-1",
              isDark ? "text-bone" : "text-ink",
            )}
          >
            {clamped.toFixed(1)}%
          </span>
          {hasProjection && (
            <span
              className={cn(
                "mt-1 font-mono text-[10.5px] font-medium tabular-nums",
                projectionTone === "oxblood"
                  ? isDark
                    ? "text-danger-dark"
                    : "text-oxblood"
                  : projectionTone === "ochre"
                    ? isDark
                      ? "text-gilt-200"
                      : "text-ochre-text"
                    : isDark
                      ? "text-ok-dark"
                      : "text-ok",
              )}
            >
              {projectionLabel} {projClamped.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Engraved seal status (no rounded pill) */}
      <div className="mt-2.5 flex items-center justify-center">
        <WaxSeal
          label={statusLabel}
          code={statusCode}
          tone={sealTone}
          size="sm"
          className={cn(
            isDark && statusTone === "oxblood" && "text-danger-dark [&>svg_*]:stroke-danger-dark",
            isDark && statusTone === "ochre" && "text-gilt-200 [&>svg_*]:stroke-gilt-200",
            isDark && statusTone === "ok" && "text-ok-dark [&>svg_*]:stroke-ok-dark",
          )}
        />
      </div>

      {/* Hairline-ruled 2-column NAV reference */}
      <div
        className={cn(
          "mt-4 grid w-full grid-cols-2 divide-x border-y text-left",
          isDark
            ? "divide-bone/12 border-bone/12"
            : "divide-hairline border-hairline",
        )}
      >
        <div className="py-2.5 pr-3">
          <span
            className={cn(
              "block font-mono text-[10px] uppercase tracking-[0.08em]",
              isDark ? "text-bone-muted" : "text-muted",
            )}
          >
            Share price
          </span>
          <span
            className={cn(
              "mt-0.5 block font-mono text-[14px] font-medium tabular-nums",
              isDark ? "text-bone" : "text-ink",
            )}
          >
            {navText}
          </span>
        </div>
        <div className="py-2.5 pl-3">
          <span
            className={cn(
              "block font-mono text-[10px] uppercase tracking-[0.08em]",
              isDark ? "text-bone-muted" : "text-muted",
            )}
          >
            Risk price
          </span>
          <span
            className={cn(
              "mt-0.5 block font-mono text-[14px] font-medium tabular-nums",
              isDark ? "text-gilt-200" : "text-ink",
            )}
          >
            {liquidationNavText ?? "None"}
          </span>
        </div>
      </div>
    </div>
  );
}
