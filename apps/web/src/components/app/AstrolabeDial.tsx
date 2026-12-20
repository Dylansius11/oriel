import { cn } from "../../lib/cn";

export interface AstrolabeDialProps {
  /** Current LTV percentage in 0..100 */
  ltvPercent: number;
  /** Optional simulated target LTV percentage (e.g. after planned repayment) */
  projectedLtvPercent?: number | null;
  statusLabel: string;
  statusCode?: string;
  statusTone: "ok" | "ochre" | "oxblood" | "ink" | "sim" | "bone";
  navText: string;
  liquidationNavText?: string;
  previewBadge?: string | null;
  /** Render crisp light theme on vellum card or rich dark theme on basalt card */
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

/**
 * Clean High-Contrast Loan Safety Meter (Light & Dark Basalt modes):
 * Instantly readable semicircular gauge with vivid semantic zones (Emerald safe,
 * Warm Amber caution 85-90%, Crimson liquidation 90-100%), bold Gambetta numeral,
 * and optional green target dot showing where repayment moves your loan health.
 */
export function AstrolabeDial({
  ltvPercent,
  projectedLtvPercent,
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
        ? "#ef6c60"
        : "#9b1c1c"
      : clamped >= 87
        ? isDark
          ? "#e3c77e"
          : "#b4690e"
        : isDark
          ? "#c09a45"
          : "#2e6a57";

  const trackColor = isDark ? "rgba(243, 238, 227, 0.14)" : "#e5dfd3";
  const projColor = isDark ? "#6ee7b7" : "#1f7a5c";

  const ptrDot = polarToCartesian(cx, cy, radius, angle);
  const projDot = polarToCartesian(cx, cy, radius - 14, projAngle);

  const badgeStyle =
    statusTone === "oxblood"
      ? isDark
        ? "bg-[#9b3426]/30 text-[#fca5a5] border-[#ef6c60]/40"
        : "bg-danger-fill text-danger border-danger/25"
      : statusTone === "ochre"
        ? isDark
          ? "bg-[#c09a45]/25 text-gilt-200 border-gilt-400/40"
          : "bg-warn-fill text-ochre-text border-ochre-text/25"
        : statusTone === "ok"
          ? isDark
            ? "bg-[#2e6a57]/30 text-[#86efac] border-[#2e6a57]/50"
            : "bg-ok-fill text-ok border-ok/25"
          : isDark
            ? "bg-bone/10 text-bone border-bone/20"
            : "bg-paper text-ink-2 border-hairline";

  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <div className="relative w-full max-w-[276px]">
        <svg
          viewBox="0 0 300 172"
          className="w-full h-auto overflow-visible"
          aria-hidden="true"
        >
          {/* Clean full track */}
          <path
            d={describeArc(cx, cy, radius, 0, 180)}
            fill="none"
            stroke={trackColor}
            strokeWidth="12"
            strokeLinecap="round"
          />

          {/* Soft warning zone (85..90%) & liquidation zone (90..100%) */}
          <path
            d={describeArc(cx, cy, radius, (85 / 100) * 180, (90 / 100) * 180)}
            fill="none"
            stroke={isDark ? "#e3c77e" : "#dfc79a"}
            strokeWidth="12"
            strokeOpacity={isDark ? "0.45" : "0.75"}
          />
          <path
            d={describeArc(cx, cy, radius, (90 / 100) * 180, 180)}
            fill="none"
            stroke={isDark ? "#ef6c60" : "#9b3426"}
            strokeWidth="12"
            strokeOpacity={isDark ? "0.45" : "0.35"}
            strokeLinecap="round"
          />

          {/* Active fill arc */}
          {clamped > 0.5 && (
            <path
              d={describeArc(cx, cy, radius, 0, angle)}
              fill="none"
              stroke={arcStroke}
              strokeWidth="12"
              strokeLinecap="round"
              className="transition-all duration-300 ease-[var(--ease-out)]"
            />
          )}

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
                strokeWidth="3"
                strokeDasharray="4 4"
              />
              <circle
                cx={projDot.x.toFixed(1)}
                cy={projDot.y.toFixed(1)}
                r="5"
                fill={isDark ? "#12100e" : "#ffffff"}
                stroke={projColor}
                strokeWidth="2.5"
              />
            </>
          )}

          {/* Crisp active thumb ring */}
          <circle
            cx={ptrDot.x.toFixed(1)}
            cy={ptrDot.y.toFixed(1)}
            r="8.5"
            fill={isDark ? "#12100e" : "#ffffff"}
            stroke={arcStroke}
            strokeWidth="3.5"
          />

          {/* Readable 0% / 85% / 90% / 100% anchors */}
          <text
            x={cx - radius}
            y={cy + 20}
            textAnchor="middle"
            className={cn("font-sans text-[11px] font-medium", isDark ? "fill-bone/55" : "fill-muted")}
          >
            0%
          </text>
          <text
            x={cx + radius}
            y={cy + 20}
            textAnchor="middle"
            className={cn("font-sans text-[11px] font-medium", isDark ? "fill-bone/55" : "fill-muted")}
          >
            100%
          </text>
        </svg>

        {/* Big Clear Center Readout */}
        <div className="absolute inset-x-0 bottom-[6px] flex flex-col items-center">
          <span
            className={cn(
              "text-[11.5px] font-medium",
              isDark ? "text-bone/65" : "text-muted",
            )}
          >
            {previewBadge ? previewBadge : "Loan-to-value"}
          </span>
          <span
            className={cn(
              "font-display-num text-[42px] leading-none mt-0.5",
              isDark ? "text-bone" : "text-ink",
            )}
          >
            {clamped.toFixed(1)}%
          </span>
          {hasProjection && (
            <span
              className={cn(
                "mt-1 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums",
                isDark ? "bg-[#2e6a57]/35 text-[#86efac]" : "bg-ok-fill text-ok",
              )}
            >
              After repay: {projClamped.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Clear Pill Status Badge */}
      <div
        className={cn(
          "mt-3 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[13px] font-semibold",
          badgeStyle,
        )}
      >
        <span
          aria-hidden="true"
          className="size-2 rounded-full bg-current"
        />
        <span>{statusLabel}</span>
        {statusCode && <span className="opacity-75 font-mono text-[11.5px]">{statusCode}</span>}
      </div>

      {/* Simple 2-Column Price Reference */}
      <div
        className={cn(
          "mt-4 grid w-full grid-cols-2 gap-3 rounded-[12px] p-3 text-left",
          isDark ? "bg-bone/[0.06]" : "bg-paper",
        )}
      >
        <div>
          <span className={cn("block text-[12px]", isDark ? "text-bone/65" : "text-muted")}>
            Current price
          </span>
          <span
            className={cn(
              "mt-0.5 block text-[16px] font-semibold tabular-nums",
              isDark ? "text-bone" : "text-ink",
            )}
          >
            {navText}
          </span>
        </div>
        <div>
          <span className={cn("block text-[12px]", isDark ? "text-bone/65" : "text-muted")}>
            Auto-payoff at
          </span>
          <span
            className={cn(
              "mt-0.5 block text-[16px] font-semibold tabular-nums",
              isDark ? "text-gilt-200" : "text-ink",
            )}
          >
            {liquidationNavText ?? "$0.9282"}
          </span>
        </div>
      </div>
    </div>
  );
}
