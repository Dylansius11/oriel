import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  surface?: "vellum" | "paper" | "basalt";
  padded?: "none" | "sm" | "md" | "lg";
  children: ReactNode;
}

const PADDING = {
  none: "",
  sm: "p-4",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
};

export function Card({
  surface = "vellum",
  padded = "md",
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      data-surface={surface === "basalt" ? "basalt" : undefined}
      className={cn(
        "rounded-[var(--r-md)] border",
        surface === "vellum" && "paper-card text-ink",
        surface === "paper" && "bg-paper border-hairline text-ink",
        surface === "basalt" && "basalt-card text-bone",
        PADDING[padded],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
