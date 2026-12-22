"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "danger"
  | "inverted"
  | "inverted-secondary"
  | "ghost"
  | "quiet";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  success?: boolean;
  disabledReason?: string;
  href?: string;
  external?: boolean;
  prefetch?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-ink text-bone border border-ink [@media(hover:hover)]:hover:bg-basalt-2 [@media(hover:hover)]:hover:border-gilt-400/70 shadow-[var(--shadow-layer)]",
  secondary:
    "bg-transparent text-ink border border-hairline [@media(hover:hover)]:hover:border-ink [@media(hover:hover)]:hover:bg-paper-2/65",
  ghost:
    "bg-transparent text-ink border border-hairline [@media(hover:hover)]:hover:border-ink [@media(hover:hover)]:hover:bg-paper-2/65",
  quiet:
    "bg-transparent text-ink-2 border border-transparent [@media(hover:hover)]:hover:text-ink [@media(hover:hover)]:hover:bg-paper-2/60",
  tertiary:
    "bg-transparent text-ink border border-transparent px-0 [@media(hover:hover)]:hover:text-gilt-600",
  danger:
    "bg-oxblood text-bone border border-oxblood [@media(hover:hover)]:hover:bg-oxblood-deep",
  inverted:
    "bg-bone text-basalt border border-bone [@media(hover:hover)]:hover:bg-paper [@media(hover:hover)]:hover:border-gilt-200",
  "inverted-secondary":
    "bg-transparent text-bone border border-bone/28 [@media(hover:hover)]:hover:border-bone [@media(hover:hover)]:hover:bg-bone/10",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3.5 py-1.5 text-[11px]",
  md: "min-h-11 px-5 py-2.5 text-[11.5px]",
  lg: "min-h-12 px-6 py-3 text-[12px]",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  success = false,
  disabled,
  disabledReason,
  href,
  external,
  prefetch,
  className,
  children,
  type = "button",
  title,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const resolvedTitle = isDisabled && disabledReason ? disabledReason : title;

  const classes = cn(
    "group relative inline-flex items-center justify-center rounded-[var(--btn-radius,var(--r-pill))] font-mono font-medium uppercase tracking-[0.08em] leading-none select-none cursor-pointer",
    "transition-[transform,background-color,border-color,color] duration-[var(--d-press)] ease-[var(--ease-out)]",
    "active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none",
    VARIANT_CLASSES[variant],
    variant !== "tertiary" && SIZE_CLASSES[size],
    variant === "tertiary" && "min-h-10 py-2 text-[11px] rounded-[var(--r-xs)]",
    loading && "pointer-events-none",
    className,
  );

  const inner = (
    <>
      <span
        className={cn(
          "inline-flex items-center justify-center gap-2 whitespace-nowrap transition-opacity duration-[var(--d-fast)]",
          (loading || success) && "opacity-0",
        )}
      >
        {children}
      </span>

      {loading && (
        <span
          aria-hidden="true"
          className="absolute inset-0 inline-flex items-center justify-center gap-1"
        >
          <span className="size-1 rounded-full bg-current animate-loading-dot" />
          <span
            className="size-1 rounded-full bg-current animate-loading-dot"
            style={{ animationDelay: "150ms" }}
          />
          <span
            className="size-1 rounded-full bg-current animate-loading-dot"
            style={{ animationDelay: "300ms" }}
          />
        </span>
      )}

      {!loading && success && (
        <span
          aria-hidden="true"
          className="absolute inset-0 inline-flex items-center justify-center gap-1.5"
        >
          <svg
            aria-hidden="true"
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path d="M3.2 8.4L6.4 11.6L12.8 4.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Done</span>
        </span>
      )}
    </>
  );

  if (href) {
    if (external) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          data-variant={variant}
          className={classes}
          title={resolvedTitle}
        >
          {inner}
        </a>
      );
    }
    return (
      <Link href={href} prefetch={prefetch ?? false} data-variant={variant} className={classes} title={resolvedTitle}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      title={resolvedTitle}
      data-variant={variant}
      className={classes}
      {...rest}
    >
      {inner}
    </button>
  );
}
