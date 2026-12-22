import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export type RegistrationSurface = "vellum" | "paper" | "paper-2" | "basalt" | "transparent";

export interface RegistrationFrameProps extends HTMLAttributes<HTMLDivElement> {
  surface?: RegistrationSurface;
  tickTone?: "ink" | "bone" | "gilt";
  padded?: boolean;
  children: ReactNode;
}

const SURFACE_CLASS: Record<RegistrationSurface, string> = {
  vellum: "bg-vellum border-hairline",
  paper: "bg-paper border-hairline",
  "paper-2": "bg-paper-2 border-hairline",
  basalt: "bg-basalt-2 border-bone/14 text-bone",
  transparent: "bg-transparent border-hairline",
};

const TICK_CLASS: Record<NonNullable<RegistrationFrameProps["tickTone"]>, string> = {
  ink: "border-ink/45",
  bone: "border-bone/45",
  gilt: "border-gilt-600/75",
};

/**
 * Security-document frame: 1px hairline with 6px engraved corner registration ticks.
 * Replaces generic rounded drop-shadow cards across both landing and Vault app.
 */
export function RegistrationFrame({
  surface = "vellum",
  tickTone = "ink",
  padded = true,
  className,
  children,
  ...rest
}: RegistrationFrameProps) {
  const tick = TICK_CLASS[tickTone];

  return (
    <div
      className={cn(
        "relative border",
        SURFACE_CLASS[surface],
        padded && "p-5 sm:p-7",
        className,
      )}
      data-frame=""
      {...rest}
    >
      {/* Four 6px corner registration ticks */}
      <span data-tick="" aria-hidden="true" className={cn("pointer-events-none absolute -top-px -left-px h-1.5 w-1.5 border-t border-l", tick)} />
      <span data-tick="" aria-hidden="true" className={cn("pointer-events-none absolute -top-px -right-px h-1.5 w-1.5 border-t border-r", tick)} />
      <span data-tick="" aria-hidden="true" className={cn("pointer-events-none absolute -bottom-px -left-px h-1.5 w-1.5 border-b border-l", tick)} />
      <span data-tick="" aria-hidden="true" className={cn("pointer-events-none absolute -bottom-px -right-px h-1.5 w-1.5 border-b border-r", tick)} />
      {children}
    </div>
  );
}
