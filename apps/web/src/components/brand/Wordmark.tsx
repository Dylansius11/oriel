import { BRAND_NAME } from "../../lib/brand";
import { cn } from "../../lib/cn";

export interface WordmarkProps {
  sizePx?: number;
  tone?: "ink" | "bone";
  className?: string;
}

const TONE_CLASS = {
  ink: "text-ink",
  bone: "text-bone",
};

export function Wordmark({ sizePx = 14, tone = "ink", className }: WordmarkProps) {
  return (
    <span
      style={{ fontSize: `${sizePx}px` }}
      className={cn(
        "font-roman leading-none tracking-[0.24em] select-none",
        TONE_CLASS[tone],
        className,
      )}
    >
      {BRAND_NAME.toUpperCase()}
    </span>
  );
}
