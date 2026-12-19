"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export type ButtonVariant = "primary" | "ghost" | "quiet" | "danger" | "gilt" | "basalt-ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  href?: string;
  external?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-ink text-bone border border-ink hover:bg-basalt-2 shadow-[var(--shadow-card)]",
  ghost:
    "bg-transparent text-ink border border-hairline hover:border-ink hover:bg-vellum/70",
  quiet:
    "bg-transparent text-ink-2 border border-transparent hover:text-ink hover:bg-paper-2/70",
  danger:
    "bg-oxblood text-bone border border-oxblood hover:bg-[#49181b]",
  gilt:
    "gilt-surface text-basalt border border-gilt-400/60 font-medium hover:brightness-105",
  "basalt-ghost":
    "bg-transparent text-bone border border-bone/25 hover:border-gilt-200 hover:text-gilt-200",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-9 px-4 py-1.5 text-[13px] gap-1.5",
  md: "min-h-11 px-5 py-2.5 text-[14px] gap-2",
  lg: "min-h-12 px-7 py-3 text-[15px] gap-2.5",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  href,
  external,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = cn(
    "inline-flex items-center justify-center rounded-[var(--r-pill)] font-medium tracking-[-0.01em] select-none cursor-pointer",
    "transition-[transform,background-color,border-color,color,box-shadow,filter] duration-[var(--d-fast)] ease-[var(--ease-out)]",
    "active:scale-[0.97] disabled:opacity-45 disabled:pointer-events-none",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  );

  const inner = (
    <>
      {loading && (
        <span
          aria-hidden="true"
          className="inline-block size-3.5 shrink-0 rounded-full border-2 border-current border-t-transparent animate-spin"
        />
      )}
      <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
        {children}
      </span>
    </>
  );

  if (href) {
    if (external) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className={classes}
        >
          {inner}
        </a>
      );
    }
    return (
      <Link href={href} className={classes}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {inner}
    </button>
  );
}
