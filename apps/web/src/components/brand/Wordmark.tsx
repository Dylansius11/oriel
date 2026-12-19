import { BRAND_NAME } from "../../lib/brand";
import { cn } from "../../lib/cn";

export type WordmarkTone = "ink" | "bone" | "current";

export interface WordmarkProps {
  tone?: WordmarkTone;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const TONE_CLASS: Record<WordmarkTone, string> = {
  ink: "text-ink",
  bone: "text-bone",
  current: "text-current",
};

const SIZE_CLASS: Record<NonNullable<WordmarkProps["size"]>, string> = {
  sm: "text-[18px]",
  md: "text-[21px]",
  lg: "text-[26px]",
};

export function Wordmark({ tone = "ink", size = "md", className }: WordmarkProps) {
  return (
    <span
      className={cn(
        "font-serif font-medium tracking-[-0.025em] leading-none select-none",
        TONE_CLASS[tone],
        SIZE_CLASS[size],
        className,
      )}
    >
      {BRAND_NAME}
    </span>
  );
}
