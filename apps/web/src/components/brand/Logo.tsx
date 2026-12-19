"use client";

import Link from "next/link";
import { cn } from "../../lib/cn";
import { OrielMark, type OrielMarkAnimate, type OrielMarkTone } from "./OrielMark";
import { Wordmark } from "./Wordmark";

export interface LogoProps {
  href?: string;
  markSize?: number;
  tone?: Exclude<OrielMarkTone, "current">;
  animate?: OrielMarkAnimate;
  bloomKey?: string | number;
  className?: string;
}

export function Logo({
  href = "/",
  markSize = 30,
  tone = "ink",
  animate = "hover-ripple",
  bloomKey,
  className,
}: LogoProps) {
  const capHeight = Math.round(Math.max(12, markSize * 0.46));

  const content = (
    <span className={cn("inline-flex items-center gap-2.5 group", className)}>
      <OrielMark size={markSize} tone={tone} animate={animate} bloomKey={bloomKey} />
      <Wordmark sizePx={capHeight} tone={tone} />
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      aria-label="Oriel home"
      className="inline-flex items-center rounded-[var(--r-xs)] focus-visible:outline-2"
    >
      {content}
    </Link>
  );
}
