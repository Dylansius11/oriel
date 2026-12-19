"use client";

import { type ReactNode, useEffect } from "react";
import { loadGsap } from "../../lib/gsap-loader";
import { useReducedMotion } from "./useReducedMotion";

/**
 * SmoothScroll:
 * - On desktop fine-pointer devices (>= 1024px, non-reduced motion), lazily boots
 *   Lenis on the first wheel interaction and syncs it with GSAP ScrollTrigger.
 * - Adds zero bytes and zero CPU tasks to initial mobile and desktop paint.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;

    const isDesktopWheel =
      window.innerWidth >= 1024 && window.matchMedia("(pointer: fine)").matches;
    if (!isDesktopWheel) return;

    let cancelled = false;
    let started = false;
    let teardown: (() => void) | undefined;

    const boot = () => {
      if (started || cancelled) return;
      started = true;
      void Promise.all([loadGsap(), import("lenis")]).then(
        ([{ gsap, ScrollTrigger }, { default: Lenis }]) => {
          if (cancelled) return;

          const lenis = new Lenis({
            duration: 1.12,
            easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)),
            smoothWheel: true,
            touchMultiplier: 1.5,
          });

          lenis.on("scroll", ScrollTrigger.update);

          const onTick = (time: number) => {
            lenis.raf(time * 1000);
          };

          gsap.ticker.add(onTick);
          gsap.ticker.lagSmoothing(0);

          if (document.fonts?.ready) {
            void document.fonts.ready.then(() => ScrollTrigger.refresh());
          }

          teardown = () => {
            gsap.ticker.remove(onTick);
            lenis.destroy();
          };
        },
      );
    };

    window.addEventListener("wheel", boot, { passive: true, once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("wheel", boot);
      teardown?.();
    };
  }, [reduced]);

  return <>{children}</>;
}
