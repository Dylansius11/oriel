import type { CSSProperties } from "react";
import { cn } from "../../lib/cn";

/**
 * Exact 28 circles from apps/web/public/brand/oriel-mark.svg ordered centre outward.
 */
export const ORIEL_FULL_DOTS: ReadonlyArray<{ cx: number; cy: number; r: number }> = [
  { cx: 46.58, cy: 53.56, r: 2.76 },
  { cx: 46.64, cy: 45.69, r: 2.7 },
  { cx: 53.9, cy: 57.46, r: 2.43 },
  { cx: 52.82, cy: 41.61, r: 2.55 },
  { cx: 60.33, cy: 53.14, r: 1.56 },
  { cx: 60.03, cy: 45.57, r: 1.35 },
  { cx: 67.84, cy: 32.06, r: 7.39 },
  { cx: 51.02, cy: 23.77, r: 8.89 },
  { cx: 76.48, cy: 47.79, r: 4.74 },
  { cx: 31.44, cy: 30.62, r: 9.79 },
  { cx: 23.03, cy: 51.22, r: 10.84 },
  { cx: 33.54, cy: 71.52, r: 10.51 },
  { cx: 71.74, cy: 67.49, r: 8.32 },
  { cx: 54.5, cy: 78.36, r: 10.06 },
  { cx: 83.75, cy: 28.39, r: 4.2 },
  { cx: 73.54, cy: 16.98, r: 4.62 },
  { cx: 90.3, cy: 41.85, r: 3.81 },
  { cx: 91.32, cy: 56.38, r: 3.9 },
  { cx: 59.19, cy: 8.94, r: 5.13 },
  { cx: 8.2, cy: 62.27, r: 3.42 },
  { cx: 42.85, cy: 7.01, r: 5.01 },
  { cx: 87.42, cy: 72.48, r: 3.99 },
  { cx: 76.48, cy: 85.09, r: 3.93 },
  { cx: 14.69, cy: 76.32, r: 3.18 },
  { cx: 25.92, cy: 87.31, r: 3.42 },
  { cx: 40.51, cy: 93.8, r: 3.57 },
  { cx: 52.64, cy: 95.18, r: 2.82 },
  { cx: 64.77, cy: 93.14, r: 3.3 },
];

export const ORIEL_MARK_DOTS = ORIEL_FULL_DOTS;

/**
 * Compact optical size (12 larger dots) derived directly from the founder's spiral
 * geometry (the 8 primary spiral dots plus 1 inner hub and 3 outer crown anchors)
 * so the mark reads cleanly at 20px to 32px without clumping.
 */
export const ORIEL_COMPACT_DOTS: ReadonlyArray<{ cx: number; cy: number; r: number }> = [
  { cx: 48.5, cy: 50.0, r: 4.8 },
  { cx: 67.84, cy: 32.06, r: 8.2 },
  { cx: 51.02, cy: 23.77, r: 9.6 },
  { cx: 76.48, cy: 47.79, r: 5.9 },
  { cx: 31.44, cy: 30.62, r: 10.4 },
  { cx: 23.03, cy: 51.22, r: 11.4 },
  { cx: 33.54, cy: 71.52, r: 11.0 },
  { cx: 71.74, cy: 67.49, r: 9.1 },
  { cx: 54.5, cy: 78.36, r: 10.6 },
  { cx: 85.8, cy: 28.4, r: 5.2 },
  { cx: 59.19, cy: 8.94, r: 5.9 },
  { cx: 87.42, cy: 72.48, r: 5.1 },
];

export type OrielMarkTone = "ink" | "bone" | "current";
export type OrielMarkOptical = "auto" | "full" | "compact";

export interface OrielMarkProps {
  size?: number;
  optical?: OrielMarkOptical;
  /** Bloom animation is reserved exclusively for the S0 Preloader. */
  bloom?: boolean;
  tone?: OrielMarkTone;
  className?: string;
  decorative?: boolean;
}

const TONE_CLASS: Record<OrielMarkTone, string> = {
  ink: "text-ink",
  bone: "text-bone",
  current: "text-current",
};

export function OrielMark({
  size = 24,
  optical = "auto",
  bloom = false,
  tone = "ink",
  className,
  decorative = true,
}: OrielMarkProps) {
  const clampedSize = Math.max(20, size);
  const resolvedOptical = optical === "auto" ? (clampedSize <= 32 ? "compact" : "full") : optical;
  const dots = resolvedOptical === "compact" ? ORIEL_COMPACT_DOTS : ORIEL_FULL_DOTS;

  return (
    <svg
      width={clampedSize}
      height={clampedSize}
      viewBox="0 0 100 100"
      fill="currentColor"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Oriel"}
      aria-hidden={decorative ? true : undefined}
      className={cn("shrink-0 select-none", TONE_CLASS[tone], className)}
    >
      {dots.map((dot, idx) => (
        <circle
          key={`${dot.cx}-${dot.cy}`}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          className={bloom ? "animate-dot-bloom" : undefined}
          style={
            bloom
              ? ({ "--dot-delay": `${idx * 16}ms` } as CSSProperties)
              : undefined
          }
        />
      ))}
    </svg>
  );
}
