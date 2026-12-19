"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { ArtManifest } from "../../../lib/art-catalog";
import { useReducedMotion } from "../../motion/useReducedMotion";

export interface CoinArcProps {
  manifest: ArtManifest;
}

const COIN_COUNT = 5;
const LOOP_DURATION_SEC = 3.2;
const STAGGER_SEC = 0.55;

// Static arc positions (right phone -> high crest -> left phone) matching the Aureon reference rhythm
const STATIC_SLOTS = [
  { t: 0.14, scale: 0.84, rotZ: -16 },
  { t: 0.32, scale: 0.96, rotZ: -8 },
  { t: 0.5, scale: 1.08, rotZ: 2 },
  { t: 0.68, scale: 0.94, rotZ: 10 },
  { t: 0.86, scale: 0.82, rotZ: 18 },
] as const;

function cubicPoint(
  t: number,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  ];
}

/**
 * M-05: Five burnished gold Oriel coins traveling along a cubic Bezier arc
 * from the right phone to the left phone. Swaps between face (A03) and edge (A04)
 * with rotateY / scaleX so each coin reads as a true spinning coin.
 */
export function CoinArc({ manifest }: CoinArcProps) {
  const reduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const coinRefs = useRef<Array<HTMLDivElement | null>>([]);
  const faceRefs = useRef<Array<HTMLDivElement | null>>([]);
  const edgeRefs = useRef<Array<HTMLDivElement | null>>([]);

  const faceSrc = manifest.A03?.src;
  const edgeSrc = manifest.A04?.src;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const placeCoins = (elapsedSec: number) => {
      const rect = container.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const isMobile = w < 640;

      // Desktop: gentle vaulting arc right-to-left between upper-frame phone tips, cleanly above headline
      // Mobile: graceful arc down the right margin avoiding left-aligned typography
      const p0: [number, number] = isMobile ? [w * 0.84, h * 0.14] : [w * 0.72, h * 0.27];
      const p1: [number, number] = isMobile ? [w * 0.9, h * 0.34] : [w * 0.61, h * 0.04];
      const p2: [number, number] = isMobile ? [w * 0.84, h * 0.56] : [w * 0.39, h * 0.04];
      const p3: [number, number] = isMobile ? [w * 0.7, h * 0.72] : [w * 0.25, h * 0.23];

      for (let i = 0; i < COIN_COUNT; i++) {
        const node = coinRefs.current[i];
        if (!node) continue;

        const slot = STATIC_SLOTS[i];
        if (!slot) continue;
        const t = reduced
          ? slot.t
          : ((elapsedSec + i * STAGGER_SEC) % LOOP_DURATION_SEC) / LOOP_DURATION_SEC;

        const [x, y] = cubicPoint(t, p0, p1, p2, p3);
        const arcLiftScale = 0.78 + Math.sin(t * Math.PI) * 0.3;
        const opacity = reduced
          ? 1
          : Math.min(1, t * 7) * Math.min(1, (1 - t) * 7);

        // Smooth physical spin around vertical axis
        const spinPhase = reduced ? i * 0.6 : t * Math.PI * 3 + i * 0.9;
        const cosSpin = Math.cos(spinPhase);
        const absCos = Math.abs(cosSpin);
        const tiltZ = reduced ? slot.rotZ : Math.sin(t * Math.PI * 2 + i) * 14;

        node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${arcLiftScale.toFixed(3)}) rotate(${tiltZ.toFixed(1)}deg)`;
        node.style.opacity = opacity.toFixed(3);

        const faceNode = faceRefs.current[i];
        const edgeNode = edgeRefs.current[i];
        if (faceNode && edgeNode) {
          const showEdge = !reduced && absCos < 0.32;
          const faceScaleX = Math.max(0.26, absCos);
          faceNode.style.opacity = showEdge ? "0" : "1";
          faceNode.style.transform = `scaleX(${faceScaleX.toFixed(3)})`;
          edgeNode.style.opacity = showEdge ? "1" : "0";
          edgeNode.style.transform = `scaleX(${(0.75 + (0.32 - Math.min(0.32, absCos))).toFixed(3)})`;
        }
      }
    };

    let rafId = 0;
    let isVisible = true;
    const start = performance.now();

    const tick = (now: number) => {
      placeCoins((now - start) / 1000);
      if (!reduced && isVisible) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    placeCoins(0);
    if (!reduced) {
      rafId = window.requestAnimationFrame(tick);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible && !reduced) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          window.cancelAnimationFrame(rafId);
        }
      },
      { threshold: 0.02 },
    );
    observer.observe(container);

    const onResize = () => placeCoins((performance.now() - start) / 1000);
    window.addEventListener("resize", onResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [reduced]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {STATIC_SLOTS.map((slot, idx) => (
        <div
          key={`coin-slot-${slot.t}`}
          ref={(el) => {
            coinRefs.current[idx] = el;
          }}
          data-hero-coin
          className="absolute left-0 top-0 size-14 sm:size-18 md:size-22 lg:size-26 will-change-transform"
        >
          <div
            ref={(el) => {
              faceRefs.current[idx] = el;
            }}
            className="absolute inset-0 transition-opacity duration-75 will-change-transform"
          >
            {faceSrc ? (
              <Image
                src={faceSrc}
                alt=""
                fill
                sizes="112px"
                preload={idx === 0}
                className="object-contain drop-shadow-[0_14px_20px_rgba(40,28,10,0.22)]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full border border-gilt-600/50 bg-gilt-400/25 font-ledger text-[10px] text-gilt-800">
                A03
              </div>
            )}
          </div>
          <div
            ref={(el) => {
              edgeRefs.current[idx] = el;
            }}
            className="absolute inset-0 opacity-0 transition-opacity duration-75 will-change-transform"
          >
            {edgeSrc ? (
              <Image
                src={edgeSrc}
                alt=""
                fill
                sizes="112px"
                className="object-contain drop-shadow-[0_14px_20px_rgba(40,28,10,0.2)]"
              />
            ) : (
              <div className="mx-auto h-full w-1/3 rounded-full border border-gilt-600/50 bg-gilt-400/40" />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
