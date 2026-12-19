"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useRef } from "react";
import { BRAND_NAME } from "../../lib/brand";
import { OrielMark } from "../brand/OrielMark";
import { useReducedMotion } from "../motion/useReducedMotion";
import { TestnetChip } from "../ui/Chip";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const COLUMNS = [
  {
    heading: "Protocol",
    links: [
      { label: "Borrow", href: "/app/borrow" },
      { label: "Earn", href: "/app/earn" },
      { label: "Keeper", href: "/app/keeper" },
      { label: "Issuer console", href: "/app/issuer" },
    ],
  },
  {
    heading: "Proof",
    links: [
      { label: "Contracts", href: "/app/proof#contracts" },
      { label: "Receipts", href: "/app/proof#receipts" },
      { label: "Real vs simulated", href: "/app/proof#boundaries" },
    ],
  },
  {
    heading: "Build",
    links: [
      { label: "Account", href: "/app" },
      { label: "Loan detail", href: "/app/loan" },
      { label: "Autopilot", href: "/app/autopilot" },
    ],
  },
  {
    heading: "Legal",
    links: [{ label: "Testnet notice", href: "/app/proof#boundaries" }],
  },
] as const;

/**
 * S10 Footer (M-19): Basalt curtain reveal. Giant Cinzel "ORIEL" spans edge to edge at bottom.
 */
export function Footer() {
  const footerRef = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      if (!footerRef.current || reduced) return;
      const letters = footerRef.current.querySelectorAll<HTMLElement>("[data-footer-letter]");
      if (!letters.length) return;

      gsap.fromTo(
        letters,
        { yPercent: 60, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.9,
          stagger: 0.055,
          ease: "power3.out",
          scrollTrigger: {
            trigger: footerRef.current,
            start: "top 85%",
            once: true,
          },
        },
      );
    },
    { scope: footerRef, dependencies: [reduced] },
  );

  const letterItems = BRAND_NAME.toUpperCase()
    .split("")
    .map((char, pos) => ({ id: `footer-char-${pos}-${char}`, char }));

  return (
    <footer
      ref={footerRef}
      data-surface="basalt"
      className="relative z-0 overflow-hidden bg-basalt text-bone pt-20 md:pt-28"
    >
      <div className="pad-x">
        {/* Top row: mark + editorial tagline + link columns */}
        <div className="grid grid-cols-1 gap-12 border-b border-bone/12 pb-16 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-5 flex flex-col justify-between gap-8">
            <div>
              <div className="flex items-center gap-3">
                <OrielMark size={34} tone="bone" animate="hover-ripple" />
                <TestnetChip surface="basalt" />
              </div>
              <p className="mt-6 font-display text-[36px] md:text-[48px] font-light leading-[1.02] text-bone max-w-[14ch]">
                A quieter way to borrow.
              </p>
            </div>
            <p className="max-w-[44ch] text-[13px] leading-relaxed text-bone/60">
              Testnet only. Simulated issuer, NAV and USDC are labelled. Not an offer of credit.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 gap-8 sm:grid-cols-4">
            {COLUMNS.map((col) => (
              <div key={col.heading}>
                <h2 className="font-roman text-[11px] tracking-[0.2em] text-gilt-200/80">
                  {col.heading}
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {col.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        href={link.href}
                        className="text-[14px] text-bone/75 transition-colors hover:text-bone"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Meta strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 py-6 text-[12px] text-bone/50 font-ledger">
          <span>Stellar Testnet Protocol 30</span>
          <span>Self-custody credit for tokenized fund shares</span>
        </div>
      </div>

      {/* Giant edge-to-edge Cinzel wordmark, slightly clipped at viewport bottom */}
      <div
        aria-hidden="true"
        className="w-full overflow-hidden select-none pt-2 -mb-[0.14em]"
      >
        <div className="flex w-full items-end justify-between px-[1vw] font-roman text-[22vw] leading-[0.8] tracking-[0.06em] text-bone/[0.09]">
          {letterItems.map((item) => (
            <span key={item.id} data-footer-letter className="inline-block will-change-transform">
              {item.char}
            </span>
          ))}
        </div>
      </div>
    </footer>
  );
}
