"use client";

import type gsapType from "gsap";
import type { ScrollTrigger as ScrollTriggerType } from "gsap/ScrollTrigger";

export interface LoadedGsap {
  gsap: typeof gsapType;
  ScrollTrigger: typeof ScrollTriggerType;
}

let gsapPromise: Promise<LoadedGsap> | null = null;
let macroQueueTail = 0;

/**
 * Lazily loads GSAP + ScrollTrigger once and registers ScrollTrigger.
 * Keeping GSAP off the synchronous React hydration path prevents long tasks
 * during initial mobile boot while keeping every scroll choreography intact.
 */
export function loadGsap(): Promise<LoadedGsap> {
  if (!gsapPromise) {
    gsapPromise = Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(
      ([gsapMod, stMod]) => {
        const gsap = gsapMod.default;
        const ScrollTrigger = stMod.ScrollTrigger;
        gsap.registerPlugin(ScrollTrigger);
        return { gsap, ScrollTrigger };
      },
    );
  }
  return gsapPromise;
}

/**
 * Schedules a GSAP setup callback lazily:
 * - If an element is passed, triggers when it enters within 700px of the viewport
 *   OR immediately on the user's first scroll / wheel / touch interaction.
 * - Yields each setup callback into its own staggered macrotask so multiple
 *   sections never coalesce into a single long task on 4x-throttled mobile CPUs.
 */
export function scheduleGsapSetup(
  target: Element | null,
  setup: (loaded: LoadedGsap) => (() => void) | undefined,
  options?: { eagerDelayMs?: number },
): () => void {
  let cancelled = false;
  let cleanup: (() => void) | undefined;
  let started = false;
  let eagerTimer = 0;
  let runTimer = 0;
  let io: IntersectionObserver | null = null;

  const start = () => {
    if (started || cancelled) return;
    started = true;
    if (eagerTimer) window.clearTimeout(eagerTimer);
    if (io) {
      io.disconnect();
      io = null;
    }
    window.removeEventListener("scroll", start);
    window.removeEventListener("wheel", start);
    window.removeEventListener("touchstart", start);

    void loadGsap().then((loaded) => {
      if (cancelled) return;
      const now = performance.now();
      const staggerDelay = Math.max(0, macroQueueTail - now);
      macroQueueTail = Math.max(now, macroQueueTail) + 28;
      runTimer = window.setTimeout(() => {
        if (cancelled) return;
        cleanup = setup(loaded);
      }, staggerDelay);
    });
  };

  if (options?.eagerDelayMs !== undefined) {
    eagerTimer = window.setTimeout(start, options.eagerDelayMs);
  }

  if (target && typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && (window.scrollY > 2 || e.intersectionRatio >= 0.15))) {
          start();
        }
      },
      { threshold: [0, 0.15] },
    );
    io.observe(target);
  }

  window.addEventListener("scroll", start, { passive: true, once: true });
  window.addEventListener("wheel", start, { passive: true, once: true });
  window.addEventListener("touchstart", start, { passive: true, once: true });

  return () => {
    cancelled = true;
    if (eagerTimer) window.clearTimeout(eagerTimer);
    if (runTimer) window.clearTimeout(runTimer);
    if (io) io.disconnect();
    window.removeEventListener("scroll", start);
    window.removeEventListener("wheel", start);
    window.removeEventListener("touchstart", start);
    cleanup?.();
  };
}
