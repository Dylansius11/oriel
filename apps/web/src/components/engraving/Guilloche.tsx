import { cn } from "../../lib/cn";

/**
 * Pure mathematical SVG guilloche curves (hypotrochoid rosettes and interlocking
 * banknote wave ribbons). Deterministic, zero external assets, hairline strokes.
 */

function buildRosettePath(
  cx: number,
  cy: number,
  baseR: number,
  amp: number,
  lobes: number,
  phase: number,
  steps = 240,
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = baseR + amp * Math.sin(lobes * t + phase) + (amp * 0.35) * Math.cos(lobes * 2 * t - phase);
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(" ")} Z`;
}

const ROSETTE_LAYERS = [
  buildRosettePath(200, 200, 146, 26, 18, 0),
  buildRosettePath(200, 200, 146, 26, 18, Math.PI / 9),
  buildRosettePath(200, 200, 114, 19, 12, 0.3),
  buildRosettePath(200, 200, 114, 19, 12, 0.3 + Math.PI / 6),
  buildRosettePath(200, 200, 76, 12, 18, 0.15),
  buildRosettePath(200, 200, 44, 6, 9, 0),
];

function buildWavePath(
  width: number,
  midY: number,
  amp: number,
  freq: number,
  phase: number,
  steps = 160,
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * width;
    const t = (i / steps) * Math.PI * 2 * freq;
    const y = midY + amp * Math.sin(t + phase) + amp * 0.28 * Math.sin(t * 2 - phase);
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(2)}`);
  }
  return pts.join(" ");
}

const WAVE_LAYERS = [
  buildWavePath(1440, 28, 14, 9, 0),
  buildWavePath(1440, 28, 14, 9, 0.72),
  buildWavePath(1440, 28, 14, 9, 1.44),
  buildWavePath(1440, 28, 10, 18, 0.35),
  buildWavePath(1440, 28, 10, 18, 1.25),
  buildWavePath(1440, 28, 6, 27, 0.8),
];

export type GuillocheTone = "ink" | "bone" | "gilt";

const STROKE_CLASS: Record<GuillocheTone, string> = {
  ink: "stroke-ink",
  bone: "stroke-bone",
  gilt: "stroke-gilt-600",
};

export interface GuillocheRosetteProps {
  tone?: GuillocheTone;
  size?: number;
  className?: string;
}

export function GuillocheRosette({
  tone = "ink",
  size = 400,
  className,
}: GuillocheRosetteProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 400 400"
      fill="none"
      className={cn("pointer-events-none select-none opacity-[0.07]", STROKE_CLASS[tone], className)}
    >
      <circle cx="200" cy="200" r="186" strokeWidth="0.6" strokeDasharray="2 4" />
      <circle cx="200" cy="200" r="176" strokeWidth="0.5" />
      {ROSETTE_LAYERS.map((d, idx) => (
        <path key={`r-${idx.toString()}`} d={d} strokeWidth="0.6" />
      ))}
      <circle cx="200" cy="200" r="24" strokeWidth="0.6" />
    </svg>
  );
}

export interface GuillocheBandProps {
  tone?: GuillocheTone;
  className?: string;
}

export function GuillocheBand({ tone = "ink", className }: GuillocheBandProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 56"
      preserveAspectRatio="none"
      fill="none"
      className={cn("block h-11 w-full pointer-events-none select-none opacity-[0.11]", STROKE_CLASS[tone], className)}
    >
      <line x1="0" y1="2" x2="1440" y2="2" strokeWidth="0.5" />
      {WAVE_LAYERS.map((d, idx) => (
        <path key={`w-${idx.toString()}`} d={d} strokeWidth="0.65" />
      ))}
      <line x1="0" y1="54" x2="1440" y2="54" strokeWidth="0.5" />
    </svg>
  );
}
