"use client";

import { useEffect, useRef } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { DOCS_URL } from "../../lib/brand";
import { cn } from "../../lib/cn";
import { txExplorerUrl } from "../../lib/explorer";
import { Logo } from "../brand/Logo";
import { MicroTextBorder } from "../engraving";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, CloseIcon } from "../ui/Icons";

const MOBILE_LINKS = [
  { label: "Protocol", href: "#perspective", note: "Self-custody credit" },
  { label: "The lien, live", href: "#lien-story", note: "Four-beat walkthrough" },
  { label: "Guarantees", href: "#pillars", note: "Four on-chain rules" },
  { label: "Proof", href: "#proof", note: "Testnet receipts" },
  { label: "Docs", href: DOCS_URL, note: "GitHub README", external: true },
];

const TICKER_ITEMS = [
  {
    text: "LIENACTIVE #100 REFUSED . LEDGER 6316891",
    href: txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"),
  },
  {
    text: "FORECLOSED . LEDGER 6316900",
    href: txExplorerUrl("62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d"),
  },
  {
    text: "NAV 0.9550 . STEP LIMIT 5%",
    href: txExplorerUrl("d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413"),
  },
  {
    text: "BAD DEBT 0 . 40,177.45 ORSH RETURNED",
    href: txExplorerUrl("0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492"),
  },
];

export interface MobileMenuProps {
  open: boolean;
  onClose: () => void;
  manifest: ArtManifest;
}

export function MobileMenu({ open, onClose, manifest }: MobileMenuProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Site navigation"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-paper text-ink overflow-y-auto oriel-scroll"
      style={{
        paddingTop: "max(16px, env(safe-area-inset-top))",
        paddingBottom: "max(16px, env(safe-area-inset-bottom))",
      }}
    >
      {/* Top bar matching the floating capsule alignment */}
      <div className="flex items-center justify-between px-5 py-2 border-b border-hairline">
        <Logo href="/" size={24} optical="compact" tone="ink" wordmarkSize="sm" />
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--r-pill)] border border-hairline px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink active:scale-[0.97]"
        >
          <span>Close</span>
          <CloseIcon size={14} />
        </button>
      </div>

      {/* Large Gambetta staggered links + framed painting crop */}
      <div className="flex flex-1 flex-col justify-between gap-8 px-5 py-7">
        <nav aria-label="Mobile sections" className="flex flex-col divide-y divide-hairline border-y border-hairline">
          {MOBILE_LINKS.map((item, idx) => {
            const inner = (
              <span
                className={cn(
                  "flex items-baseline justify-between gap-4 py-4 transition-transform duration-300 ease-[var(--ease-out)]",
                )}
                style={{ transitionDelay: `${idx * 40}ms` }}
              >
                <span className="font-display text-[36px] leading-[1.02] text-ink">
                  {item.label}
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  {item.note}
                </span>
              </span>
            );

            if (item.external) {
              return (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer noopener"
                  onClick={onClose}
                  className="block focus-visible:outline-2"
                >
                  {inner}
                </a>
              );
            }

            return (
              <a
                key={item.label}
                href={item.href}
                onClick={onClose}
                className="block focus-visible:outline-2"
              >
                {inner}
              </a>
            );
          })}
        </nav>

        {/* Painting crop + primary actions */}
        <div className="grid grid-cols-1 gap-5">
          <div className="relative h-28 w-full overflow-hidden border border-hairline bg-paper-2">
            <Art
              id="A17"
              manifest={manifest}
              fill
              sizes="100vw"
              className="object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-basalt/65 via-transparent to-transparent" />
            <span className="absolute bottom-2.5 left-3 font-mono text-[10px] uppercase tracking-[0.09em] text-bone/90">
              SELF-CUSTODY CREDIT . STELLAR
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" size="md" href="/app/proof" onClick={onClose} className="w-full">
              Read proof
            </Button>
            <Button variant="primary" size="md" href="/app" onClick={onClose} className="w-full">
              Launch app
              <ArrowRightIcon size={13} />
            </Button>
          </div>
        </div>
      </div>

      {/* Bottom real receipt ticker */}
      <div className="pt-2">
        <MicroTextBorder />
        <div className="overflow-hidden py-3">
          <div className="flex w-max items-center gap-8 animate-oriel-ticker">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
              <a
                key={`${item.text}-${idx.toString()}`}
                href={item.href}
                target="_blank"
                rel="noreferrer noopener"
                className="whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.08em] text-ink-2"
              >
                {item.text}
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
