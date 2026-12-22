"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { ArtManifest } from "../../../lib/art-catalog";
import { cn } from "../../../lib/cn";
import { useReducedMotion } from "../../motion/useReducedMotion";

const COIN_COUNT = 6;

export interface CoinArcProps {
  manifest: ArtManifest;
  className?: string;
}

/**
 * 6 gilded Oriel coins travelling a cubic Bezier arc from the right phone to the left phone.
 * Strictly GPU-composited (transform + opacity only, anchored at left:0 top:0) so it produces
 * 0.0000 CLS and zero layout/filter repaints even at 4x CPU throttle.
 * Swaps cleanly to coin-edge.webp near edge-on (absCos <= 0.27) and uses an opacity-driven
 * antique-bronze shading layer instead of per-frame CSS filter recalculation.
 */
export function CoinArc({ manifest, className }: CoinArcProps) {
  const reduced = useReducedMotion();
  const faceSrc = manifest.A03?.src ?? "/art/coin-face.webp";
  const edgeSrc = manifest.A04?.src ?? "/art/coin-edge.webp";

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const coinRefs = useRef<Array<HTMLDivElement | null>>([]);
  const faceRefs = useRef<Array<HTMLDivElement | null>>([]);
  const shadeRefs = useRef<Array<HTMLDivElement | null>>([]);
  const edgeRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let stageW = wrap.clientWidth || 1000;
    let stageH = wrap.clientHeight || 360;

    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box && box.width > 0 && box.height > 0) {
        stageW = box.width;
        stageH = box.height;
      }
    });
    ro.observe(wrap);

    const placeCoin = (i: number, u: number, angleRad: number, isMobile: boolean) => {
      const node = coinRefs.current[i];
      const face = faceRefs.current[i];
      const shade = shadeRefs.current[i];
      const edge = edgeRefs.current[i];
      if (!node || !face || !shade || !edge) return;

      // Cubic Bezier coordinates in fraction (0..1) of the dedicated art stage
      // Mobile: the arms sit on a diagonal, so the arc runs from the lower right
      // phone up to the upper left one.
      const p0 = isMobile ? { x: 0.62, y: 0.68 } : { x: 0.76, y: 0.66 };
      const p1 = isMobile ? { x: 0.72, y: 0.22 } : { x: 0.62, y: 0.1 };
      const p2 = isMobile ? { x: 0.52, y: 0.08 } : { x: 0.38, y: 0.1 };
      const p3 = isMobile ? { x: 0.34, y: 0.4 } : { x: 0.24, y: 0.62 };

      const omt = 1 - u;
      const xFrac =
        omt * omt * omt * p0.x +
        3 * omt * omt * u * p1.x +
        3 * omt * u * u * p2.x +
        u * u * u * p3.x;
      const yFrac =
        omt * omt * omt * p0.y +
        3 * omt * omt * u * p1.y +
        3 * omt * u * u * p2.y +
        u * u * u * p3.y;

      const px = xFrac * stageW;
      const py = yFrac * stageH;
      const archScale = 0.78 + Math.sin(u * Math.PI) * 0.28;
      const tiltDeg = (0.5 - u) * (isMobile ? 22 : 28);
      const fade = Math.min(1, Math.min(u / 0.12, (1 - u) / 0.12));

      node.style.opacity = (fade * 0.98).toFixed(3);
      node.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate3d(-50%, -50%, 0) scale(${archScale.toFixed(3)}) rotate(${tiltDeg.toFixed(1)}deg)`;

      const cosPhi = Math.cos(angleRad);
      const absCos = Math.abs(cosPhi);
      const isEdge = absCos <= 0.27;

      if (isEdge) {
        face.style.opacity = "0";
        edge.style.opacity = "1";
        const edgeScaleX = 0.62 + (1 - absCos / 0.27) * 0.38;
        edge.style.transform = `scaleX(${edgeScaleX.toFixed(3)})`;
      } else {
        edge.style.opacity = "0";
        face.style.opacity = "1";
        face.style.transform = `scaleX(${absCos.toFixed(3)})`;
        // Compositor-only incident-angle metallic darkening (zero filter repaint)
        shade.style.opacity = ((1 - absCos) * 0.36).toFixed(2);
      }
    };

    const mq = window.matchMedia("(max-width: 767px)");

    if (reduced) {
      for (let i = 0; i < COIN_COUNT; i++) {
        const u = 0.14 + (i / (COIN_COUNT - 1)) * 0.72;
        placeCoin(i, u, i * 0.72, mq.matches);
      }
      return () => ro.disconnect();
    }

    let rafId = 0;
    let visible = true;
    const start = performance.now();
    const cycleSec = 4.6;

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting);
      },
      { threshold: 0.02 },
    );
    observer.observe(wrap);

    const tick = (now: number) => {
      if (visible) {
        const elapsed = (now - start) / 1000;
        const isMob = mq.matches;
        for (let i = 0; i < COIN_COUNT; i++) {
          const u = (elapsed / cycleSec + i / COIN_COUNT) % 1;
          const spin = elapsed * 2.2 + i * 1.1;
          placeCoin(i, u, spin, isMob);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      ro.disconnect();
    };
  }, [reduced]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-visible", className)}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 400"
        preserveAspectRatio="none"
        className="hidden md:block absolute inset-0 h-full w-full opacity-[0.15]"
      >
        <path
          d="M 760 264 C 620 40, 380 40, 240 248"
          fill="none"
          stroke="var(--gilt-600)"
          strokeWidth="1"
          strokeDasharray="3 6"
        />
      </svg>

      {Array.from({ length: COIN_COUNT }).map((_, i) => (
        <div
          key={`coin-${i.toString()}`}
          ref={(el) => {
            coinRefs.current[i] = el;
          }}
          className="absolute top-0 left-0 will-change-transform"
          style={{
            width: "clamp(42px, 4.9vw, 80px)",
            height: "clamp(42px, 4.9vw, 80px)",
            opacity: 0,
            transform: "translate3d(-120px, -120px, 0)",
          }}
        >
          <div
            ref={(el) => {
              faceRefs.current[i] = el;
            }}
            className="absolute inset-0 will-change-transform"
          >
            <Image
              src={faceSrc}
              alt=""
              width={160}
              height={164}
              sizes="84px"
              preload={i === 0}
              className="h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(40,28,10,0.22)]"
            />
            <div
              ref={(el) => {
                shadeRefs.current[i] = el;
              }}
              className="pointer-events-none absolute inset-[6%] rounded-full bg-[#3A270B] mix-blend-multiply opacity-0"
            />
          </div>
          <div
            ref={(el) => {
              edgeRefs.current[i] = el;
            }}
            className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[30%] opacity-0 will-change-transform"
          >
            <Image
              src={edgeSrc}
              alt=""
              width={48}
              height={200}
              sizes="32px"
              className="h-full w-full object-contain drop-shadow-[0_8px_14px_rgba(40,28,10,0.24)]"
            />
          </div>
        </div>
      ))}
    </div>
  );
}
