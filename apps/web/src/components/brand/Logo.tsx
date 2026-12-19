import Link from "next/link";
import { BRAND_NAME } from "../../lib/brand";
import { cn } from "../../lib/cn";
import { OrielMark, type OrielMarkOptical, type OrielMarkTone } from "./OrielMark";
import { Wordmark, type WordmarkProps } from "./Wordmark";

export interface LogoProps {
  href?: string;
  size?: number;
  optical?: OrielMarkOptical;
  tone?: OrielMarkTone;
  wordmarkSize?: WordmarkProps["size"];
  showWordmark?: boolean;
  className?: string;
}

export function Logo({
  href = "/",
  size = 24,
  optical = "auto",
  tone = "ink",
  wordmarkSize = "md",
  showWordmark = true,
  className,
}: LogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <OrielMark size={size} optical={optical} tone={tone} decorative={showWordmark} />
      {showWordmark && <Wordmark tone={tone} size={wordmarkSize} />}
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={`${BRAND_NAME} home`}
      className="inline-flex items-center rounded-[var(--r-xs)] focus-visible:outline-2"
    >
      {content}
    </Link>
  );
}
