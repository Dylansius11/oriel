import { cn } from "../../lib/cn";

export interface InstrumentGlyphProps {
  active?: boolean;
  className?: string;
}

/**
 * Shared 20x20 geometric grid for Oriel's four engraved instrument glyphs.
 * Hairline 1.15px strokes, crisp mitered geometry, zero icon-kit cliches.
 */
function GlyphCanvas({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={cn("shrink-0", className)}
    >
      {children}
    </svg>
  );
}

/**
 * Vault: concentric astrolabe ring with cardinal registration ticks and central point.
 * Symbolizes collateral held inside the owner's own smart account ring.
 */
export function VaultGlyph({ active, className }: InstrumentGlyphProps) {
  return (
    <GlyphCanvas className={className}>
      <circle cx="10" cy="10" r="7.25" />
      <circle cx="10" cy="10" r="3.4" strokeOpacity={active ? 1 : 0.72} />
      <path d="M10 1.5V4M10 16V18.5M1.5 10H4M16 10H18.5" />
      <circle
        cx="10"
        cy="10"
        r="1.15"
        fill={active ? "var(--gilt-600)" : "currentColor"}
        stroke="none"
      />
    </GlyphCanvas>
  );
}

/**
 * Borrow: calibrated vernier scale with graduated threshold ticks and 85% boundary index.
 */
export function BorrowGlyph({ active, className }: InstrumentGlyphProps) {
  return (
    <GlyphCanvas className={className}>
      <path d="M2 14H18" />
      <path d="M3.5 14V11M7 14V11.8M10.5 14V11M14 14V9.5M17 14V11.8" />
      <path
        d="M14 4.2L16.2 7H11.8L14 4.2Z"
        fill={active ? "var(--gilt-600)" : "none"}
        stroke={active ? "var(--gilt-600)" : "currentColor"}
      />
    </GlyphCanvas>
  );
}

/**
 * Earn: orthogonal rate axes with piecewise 80% kink curve and vertex registration point.
 */
export function EarnGlyph({ active, className }: InstrumentGlyphProps) {
  return (
    <GlyphCanvas className={className}>
      <path d="M3 2.5V16.5H17.5" strokeOpacity="0.55" />
      <path d="M13 11.5V16.5" strokeDasharray="1.5 2" strokeOpacity="0.65" />
      <path d="M3 14.2L13 11.4L17 4" />
      <circle
        cx="13"
        cy="11.4"
        r="1.5"
        fill={active ? "var(--gilt-600)" : "var(--vellum)"}
        stroke={active ? "var(--gilt-600)" : "currentColor"}
      />
    </GlyphCanvas>
  );
}

/**
 * Pay: a folded note leaving the hand, for money in and money out.
 */
export function PayGlyph({ active, className }: InstrumentGlyphProps) {
  return (
    <GlyphCanvas className={className}>
      <path d="M17.75 2.25L2.5 8.4L8.6 11.4L11.6 17.5L17.75 2.25Z" />
      <path d="M8.6 11.4L17.75 2.25" strokeOpacity={active ? 1 : 0.72} />
    </GlyphCanvas>
  );
}

/**
 * Protect: faceted escutcheon with a plumb rule and a registration point.
 */
export function ProtectGlyph({ active, className }: InstrumentGlyphProps) {
  return (
    <GlyphCanvas className={className}>
      <path d="M10 2.25L16.5 4.75V10.1C16.5 14 13.7 16.55 10 17.85C6.3 16.55 3.5 14 3.5 10.1V4.75L10 2.25Z" />
      <path d="M10 6.25V10.5" strokeOpacity={active ? 1 : 0.72} />
      <circle
        cx="10"
        cy="12.9"
        r="1.25"
        fill={active ? "var(--gilt-600)" : "currentColor"}
        stroke="none"
      />
    </GlyphCanvas>
  );
}

/**
 * Proof: corner-ticked security ledger plate with interior verification rule and seal point.
 */
export function ProofGlyph({ active, className }: InstrumentGlyphProps) {
  return (
    <GlyphCanvas className={className}>
      <path d="M3 6.5V3H6.5M13.5 3H17V6.5M17 13.5V17H13.5M6.5 17H3V13.5" />
      <path d="M6.25 8H13.75M6.25 11.5H10.75" />
      <circle
        cx="13.5"
        cy="12.5"
        r="1.35"
        fill={active ? "var(--gilt-600)" : "currentColor"}
        stroke="none"
      />
    </GlyphCanvas>
  );
}

/**
 * Hairline architectural sidebar rail toggle mark.
 */
export function RailToggleGlyph({
  collapsed,
  className,
}: {
  collapsed: boolean;
  className?: string;
}) {
  return (
    <GlyphCanvas className={className}>
      <rect x="2.5" y="3.5" width="15" height="13" />
      <path d="M7 3.5V16.5" />
      {collapsed ? (
        <path d="M10.5 7.5L13 10L10.5 12.5" />
      ) : (
        <path d="M13 7.5L10.5 10L13 12.5" />
      )}
    </GlyphCanvas>
  );
}

/**
 * Minimal operator console instrument dial mark for collapsed rail footer.
 */
export function ConsoleGlyph({ className }: { className?: string }) {
  return (
    <GlyphCanvas className={className}>
      <path d="M3 6.5H17M3 13.5H17" />
      <rect x="6" y="4.5" width="3" height="4" fill="var(--vellum)" />
      <rect x="11.5" y="11.5" width="3" height="4" fill="var(--vellum)" />
    </GlyphCanvas>
  );
}
