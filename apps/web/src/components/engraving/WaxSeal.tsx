import { cn } from "../../lib/cn";

export type WaxSealTone = "oxblood" | "ok" | "ochre" | "ink" | "sim" | "bone";

export interface WaxSealProps {
  label: string;
  code?: string;
  tone?: WaxSealTone;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const TONE_MAP: Record<WaxSealTone, { ring: string; fill: string; text: string }> = {
  oxblood: {
    ring: "stroke-oxblood",
    fill: "fill-oxblood/10",
    text: "text-oxblood",
  },
  ok: {
    ring: "stroke-ok",
    fill: "fill-ok/10",
    text: "text-ok",
  },
  ochre: {
    ring: "stroke-ochre-text",
    fill: "fill-ochre/35",
    text: "text-ochre-text",
  },
  ink: {
    ring: "stroke-ink",
    fill: "fill-ink/6",
    text: "text-ink",
  },
  sim: {
    ring: "stroke-sim",
    fill: "fill-sim/10",
    text: "text-sim",
  },
  bone: {
    ring: "stroke-bone",
    fill: "fill-bone/10",
    text: "text-bone",
  },
};

function buildScallopPath(cx: number, cy: number, rOuter: number, rInner: number, teeth = 24): string {
  const pts: string[] = [];
  const total = teeth * 2;
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(" ")} Z`;
}

const SCALLOP = buildScallopPath(24, 24, 21.5, 19.2, 20);

/**
 * Pressed engraved seal for loan health, finality and protocol refusals.
 * Replaces generic rounded coloured status pills.
 */
export function WaxSeal({
  label,
  code,
  tone = "ink",
  size = "sm",
  className,
}: WaxSealProps) {
  const palette = TONE_MAP[tone];
  const iconPx = size === "lg" ? 44 : size === "md" ? 32 : 22;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-mono uppercase tracking-[0.08em] select-none",
        size === "lg" ? "text-[12px] font-medium" : "text-[11px] font-medium",
        palette.text,
        className,
      )}
    >
      <svg
        aria-hidden="true"
        width={iconPx}
        height={iconPx}
        viewBox="0 0 48 48"
        className="shrink-0"
      >
        <path d={SCALLOP} className={cn(palette.fill, palette.ring)} strokeWidth="1.2" />
        <circle cx="24" cy="24" r="15.2" fill="none" className={palette.ring} strokeWidth="0.8" strokeDasharray="2 2" />
        <circle cx="24" cy="24" r="5" className={palette.ring} fill="none" strokeWidth="1.2" />
        <circle cx="24" cy="24" r="1.8" className="fill-current" />
      </svg>
      <span className="inline-flex items-baseline gap-1.5">
        <span>{label}</span>
        {code && <span className="opacity-75">{code}</span>}
      </span>
    </span>
  );
}
