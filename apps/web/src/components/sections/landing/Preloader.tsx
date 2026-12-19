"use client";

import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { OrielMark } from "../../brand/OrielMark";

const STORAGE_KEY = "oriel_preloader_v2";

function buildRosettePath(
  cx: number,
  cy: number,
  baseR: number,
  amp: number,
  lobes: number,
  phase: number,
  steps = 220,
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r =
      baseR +
      amp * Math.sin(lobes * t + phase) +
      amp * 0.32 * Math.cos(lobes * 2 * t - phase);
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    pts.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(" ")} Z`;
}

const PRELOADER_ROSETTES = [
  { d: buildRosettePath(180, 180, 134, 22, 18, 0), delay: "0ms" },
  { d: buildRosettePath(180, 180, 134, 22, 18, Math.PI / 9), delay: "70ms" },
  { d: buildRosettePath(180, 180, 98, 15, 12, 0.25), delay: "130ms" },
  { d: buildRosettePath(180, 180, 68, 9, 12, 0.6), delay: "190ms" },
];

/**
 * S0 Engraved Loading Screen (revamp-v2 + founder upgrade):
 * - First visit per session only (sessionStorage).
 * - Hero renders live underneath at full opacity so LCP is never delayed.
 * - Full 28-dot OrielMark blooms dot by dot from the centre outward.
 * - Concentric mathematical guilloche rosette draws itself in hairline ink.
 * - Geist Mono serial counter rolls 000 to 100 alongside a gilt draw-in rule.
 * - Warm paper splits cleanly apart from the centre seam (under 1.35s total).
 * - Immediately skippable via click or any key; reduced motion shows a 300ms fade.
 */
export function Preloader() {
  const [phase, setPhase] = useState<"idle" | "active" | "splitting" | "fading" | "done">("idle");
  const [count, setCount] = useState(0);
  const [isReduced, setIsReduced] = useState(false);
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number>(0);

  const finishEarly = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    setCount(100);
    setPhase((curr) => {
      if (curr === "done" || curr === "idle") return curr;
      return isReduced ? "fading" : "splitting";
    });
    const endTimer = window.setTimeout(() => setPhase("done"), isReduced ? 310 : 440);
    timersRef.current.push(endTimer);
  }, [isReduced]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setIsReduced(reduced);

    try {
      const forceDemo =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("preloader") === "1";
      if (!forceDemo && window.sessionStorage.getItem(STORAGE_KEY) === "1") {
        setPhase("done");
        return;
      }
      if (!forceDemo) {
        window.sessionStorage.setItem(STORAGE_KEY, "1");
      }
    } catch {
      setPhase("done");
      return;
    }

    setPhase("active");

    if (reduced) {
      setCount(100);
      const t1 = window.setTimeout(() => setPhase("fading"), 120);
      const t2 = window.setTimeout(() => setPhase("done"), 420);
      timersRef.current.push(t1, t2);
      return () => {
        for (const id of timersRef.current) window.clearTimeout(id);
      };
    }

    // Smoothly roll serial counter 000 -> 100 over 840ms
    const start = performance.now();
    const countDuration = 840;

    const tick = (now: number) => {
      const raw = Math.min(1, (now - start) / countDuration);
      // Ease-out cubic so the final digits settle with mechanical weight
      const eased = 1 - (1 - raw) ** 3;
      setCount(Math.round(eased * 100));
      if (raw < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        setPhase("splitting");
        const doneTimer = window.setTimeout(() => setPhase("done"), 440);
        timersRef.current.push(doneTimer);
      }
    };
    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      for (const id of timersRef.current) window.clearTimeout(id);
    };
  }, []);

  // Skippable on any pointer press or keypress while active
  useEffect(() => {
    if (phase !== "active") return;
    const onSkip = () => finishEarly();
    window.addEventListener("keydown", onSkip, { once: true });
    window.addEventListener("pointerdown", onSkip, { once: true });
    return () => {
      window.removeEventListener("keydown", onSkip);
      window.removeEventListener("pointerdown", onSkip);
    };
  }, [phase, finishEarly]);

  if (phase === "idle" || phase === "done") return null;

  const splitting = phase === "splitting";
  const fading = phase === "fading";

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[70] select-none overflow-hidden cursor-pointer"
      style={{
        pointerEvents: splitting || fading ? "none" : "auto",
        opacity: fading ? 0 : 1,
        transition: fading ? "opacity 300ms ease-out" : undefined,
      }}
    >
      {/* Top warm paper curtain half */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1/2 bg-paper border-b border-ink/15 will-change-transform"
        style={{
          transform: splitting ? "translate3d(0, -104%, 0)" : "translate3d(0, 0, 0)",
          transition: "transform 440ms cubic-bezier(0.76, 0, 0.24, 1)",
        }}
      />

      {/* Bottom warm paper curtain half */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-1/2 bg-paper border-t border-ink/15 will-change-transform"
        style={{
          transform: splitting ? "translate3d(0, 104%, 0)" : "translate3d(0, 0, 0)",
          transition: "transform 440ms cubic-bezier(0.76, 0, 0.24, 1)",
        }}
      />

      {/* Center engraved seam + self-drawing guilloche rosette + blooming 28-dot mark + serial */}
      <div
        aria-hidden="true"
        className="relative z-10 flex h-full w-full flex-col items-center justify-center px-6"
        style={{
          opacity: splitting ? 0 : 1,
          transform: splitting ? "scale(0.96)" : "scale(1)",
          transition: "opacity 220ms ease-out, transform 280ms var(--ease-out)",
        }}
      >
        {/* Center rosette & full 28-dot mark */}
        <div className="relative flex size-[260px] sm:size-[320px] items-center justify-center">
          <svg
            aria-hidden="true"
            viewBox="0 0 360 360"
            fill="none"
            className="absolute inset-0 h-full w-full stroke-ink/22"
          >
            <circle
              cx="180"
              cy="180"
              r="164"
              pathLength={1}
              strokeWidth="0.6"
              className={isReduced ? undefined : "animate-rosette-draw"}
              style={{ "--draw-delay": "0ms" } as CSSProperties}
            />
            {PRELOADER_ROSETTES.map((layer, idx) => (
              <path
                key={`pr-${idx.toString()}`}
                d={layer.d}
                pathLength={1}
                strokeWidth="0.7"
                className={isReduced ? undefined : "animate-rosette-draw"}
                style={{ "--draw-delay": layer.delay } as CSSProperties}
              />
            ))}
          </svg>

          {/* Corner registration ticks framing the medallion */}
          <span className="absolute top-3 left-3 h-2 w-2 border-t border-l border-ink/40" />
          <span className="absolute top-3 right-3 h-2 w-2 border-t border-r border-ink/40" />
          <span className="absolute bottom-3 left-3 h-2 w-2 border-b border-l border-ink/40" />
          <span className="absolute bottom-3 right-3 h-2 w-2 border-b border-r border-ink/40" />

          <OrielMark size={72} optical="full" bloom={!isReduced} tone="ink" />
        </div>

        {/* Engraved gilt hairline progress rule */}
        <div className="mt-4 h-[1.5px] w-48 overflow-hidden bg-hairline">
          <div
            className="h-full w-full origin-left bg-gilt-600 will-change-transform"
            style={{ transform: `scaleX(${(count / 100).toFixed(3)})` }}
          />
        </div>

        {/* Geist Mono serial counter rolling 000 to 100 */}
        <div className="mt-4 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.12em] text-muted tabular-nums">
          <span>NO. 0001</span>
          <span className="opacity-40">.</span>
          <span>LEDGER 6316900</span>
          <span className="opacity-40">.</span>
          <span className="font-medium text-ink">{String(count).padStart(3, "0")}</span>
        </div>

        <span className="mt-5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted/65">
          Click or press any key to enter
        </span>
      </div>
    </div>
  );
}
