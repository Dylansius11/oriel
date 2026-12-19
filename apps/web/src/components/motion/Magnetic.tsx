"use client";

import { motion, useMotionValue, useSpring } from "motion/react";
import { type MouseEvent, type ReactNode, useRef } from "react";
import { useReducedMotion } from "./useReducedMotion";

export interface MagneticProps {
  children: ReactNode;
  strength?: number;
  className?: string;
}

/**
 * M-15: Magnetic pull toward cursor within hover zone, max 10px, spring back.
 */
export function Magnetic({ children, strength = 10, className }: MagneticProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 260, damping: 24, mass: 0.5 });
  const springY = useSpring(y, { stiffness: 260, damping: 24, mass: 0.5 });

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    if (reduced || !ref.current) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const rect = ref.current.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / rect.width - 0.5;
    const relY = (event.clientY - rect.top) / rect.height - 0.5;
    x.set(Math.max(-strength, Math.min(strength, relX * strength * 2)));
    y.set(Math.max(-strength, Math.min(strength, relY * strength * 2)));
  };

  const handleLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      ref={ref}
      style={reduced ? undefined : { x: springX, y: springY }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={className ? `inline-block ${className}` : "inline-block"}
    >
      {children}
    </motion.div>
  );
}
