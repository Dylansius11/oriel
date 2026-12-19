import { cn } from "../../lib/cn";

export interface SerialStampProps {
  serial: string;
  ledger?: number | string | null;
  href?: string | null;
  tone?: "ink" | "bone";
  className?: string;
}

export function SerialStamp({
  serial,
  ledger,
  href,
  tone = "ink",
  className,
}: SerialStampProps) {
  const content = (
    <>
      <span>{serial}</span>
      {ledger !== undefined && ledger !== null && (
        <>
          <span aria-hidden="true" className="opacity-45">
            .
          </span>
          <span>LEDGER {ledger}</span>
        </>
      )}
    </>
  );

  const classes = cn(
    "inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.09em] tabular-nums",
    tone === "ink" ? "text-muted" : "text-bone/65",
    href && (tone === "ink" ? "hover:text-ink underline-offset-4 hover:underline" : "hover:text-bone underline-offset-4 hover:underline"),
    className,
  );

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener" className={classes}>
        {content}
      </a>
    );
  }

  return <span className={classes}>{content}</span>;
}
