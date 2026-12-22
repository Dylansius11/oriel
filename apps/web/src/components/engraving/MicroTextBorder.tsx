import { cn } from "../../lib/cn";

const PROTOCOL_MICRO_STRING =
  "CCSF5EYLASUU2INWLPHEH2JGTZXTBKTOELX5D6KJTPTQPIUO6IO7ZFCO . LEDGER 6316900 . LIENACTIVE #100 . UNKNOWNISSUER #300 . STEPTOOLARGE #401 . CBICM4PIPOJPU6L74YJWVYANG74LWH3UWCARFVNO7OIQDIEDRF53PS75 . SCHEMA 1.0.0 . ";

export interface MicroTextBorderProps {
  text?: string;
  tone?: "ink" | "bone";
  className?: string;
}

export function MicroTextBorder({
  text = PROTOCOL_MICRO_STRING,
  tone = "ink",
  className,
}: MicroTextBorderProps) {
  const repeated = `${text}${text}${text}`;

  return (
    <div
      aria-hidden="true"
      data-microtext=""
      className={cn(
        "w-full overflow-hidden whitespace-nowrap border-y py-1 font-mono text-[7px] uppercase tracking-[0.16em] select-none",
        tone === "ink"
          ? "border-hairline/80 text-muted/65"
          : "border-bone/12 text-bone/35",
        className,
      )}
    >
      {repeated}
    </div>
  );
}
