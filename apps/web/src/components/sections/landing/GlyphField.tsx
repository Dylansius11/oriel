"use client";

import { useEffect, useRef } from "react";
import { HERO_GLYPH_SEEDS } from "../../../content/landing";
import { useReducedMotion } from "../../motion/useReducedMotion";

const HEX_POOL = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * M-04: Canvas 2D grid of IBM Plex Mono glyphs drawn from real Oriel contract IDs and tx hashes
 * at ~7% ink. Cells within 140px of cursor scramble for 300ms then settle.
 * Slow vertical drift 6px/s, paused automatically when off-screen.
 */
export function GlyphField() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const stream = `${HERO_GLYPH_SEEDS.join("   ")}   `;
    const cellW = 14;
    const cellH = 22;
    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let dpr = 1;
    let rafId = 0;
    let isVisible = true;
    let driftY = 0;
    let lastTime = performance.now();

    const pointer = { x: -9999, y: -9999, active: false };
    let scrambleUntil = new Float32Array(0);
    let baseChars: string[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      cols = Math.ceil(width / cellW) + 2;
      rows = Math.ceil(height / cellH) + 3;
      const total = cols * rows;
      scrambleUntil = new Float32Array(total);
      baseChars = new Array<string>(total);
      for (let i = 0; i < total; i++) {
        baseChars[i] = stream[i % stream.length] ?? " ";
      }
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!reduced) {
        driftY = (driftY + dt * 6) % cellH;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.font = '400 11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textBaseline = "top";

      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const radiusSq = 140 * 140;

      for (let r = 0; r < rows; r++) {
        const y = r * cellH - driftY;
        if (y < -cellH || y > height + cellH) continue;

        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const x = c * cellW;
          let ch = baseChars[idx];
          if (ch === " ") continue;

          let alpha = 0.072;
          if (!reduced && !coarse && pointer.active) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < radiusSq) {
              if (scrambleUntil[idx] < now) {
                scrambleUntil[idx] = now + 300;
              }
              const closeness = 1 - Math.sqrt(d2) / 140;
              alpha = 0.072 + closeness * 0.14;
            }
          }

          if (!reduced && scrambleUntil[idx] > now) {
            const hash = Math.floor((now / 45 + idx * 7) % HEX_POOL.length);
            ch = HEX_POOL[hash] ?? ch;
          }

          ctx.fillStyle = `rgba(21, 20, 18, ${alpha.toFixed(3)})`;
          ctx.fillText(ch, x, y);
        }
      }

      if (!reduced && isVisible) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    resize();
    draw(performance.now());

    const onMove = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active =
        pointer.x >= -140 &&
        pointer.x <= width + 140 &&
        pointer.y >= -140 &&
        pointer.y <= height + 140;
    };

    const onLeave = () => {
      pointer.active = false;
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible && !reduced) {
          lastTime = performance.now();
          rafId = window.requestAnimationFrame(draw);
        } else {
          window.cancelAnimationFrame(rafId);
        }
      },
      { threshold: 0.01 },
    );

    observer.observe(canvas);
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, [reduced]);

  return (
    <canvas
      ref={canvasRef}
      tabIndex={-1}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
