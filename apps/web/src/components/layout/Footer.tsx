"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { DOCS_URL, GITHUB_URL } from "../../lib/brand";
import { ledgerExplorerUrl } from "../../lib/explorer";
import type { VideoManifest } from "../../lib/video-resolve";
import { OrielMark } from "../brand/OrielMark";
import { GuillocheBand } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowRightIcon } from "../ui/Icons";

interface FooterColumn {
  heading: string;
  links: ReadonlyArray<{ label: string; href: string; external?: boolean }>;
}

const FOOTER_COLUMNS: ReadonlyArray<FooterColumn> = [
  {
    heading: "Protocol",
    links: [
      { label: "Vault", href: "/app" },
      { label: "Borrow", href: "/app/borrow" },
      { label: "Earn", href: "/app/earn" },
      { label: "Proof", href: "/app/proof" },
    ],
  },
  {
    heading: "Verification",
    links: [
      { label: "Contract registry", href: "/app/proof#contracts" },
      { label: "Demo receipts", href: "/app/proof#receipts" },
      { label: "Real vs simulated", href: "/app/proof#honesty" },
      { label: "The lien, live", href: "/#lien-story" },
    ],
  },
  {
    heading: "Documentation",
    links: [
      { label: "README & setup", href: DOCS_URL, external: true },
      { label: "GitHub repository", href: GITHUB_URL, external: true },
      { label: "Stellar Expert", href: ledgerExplorerUrl(6316900), external: true },
    ],
  },
  {
    heading: "Boundary",
    links: [
      { label: "Self-custody model", href: "/#statement" },
      { label: "Issuer NAV rules", href: "/#pillars" },
      { label: "Market evidence", href: "/#numbers" },
    ],
  },
];

export interface FooterProps {
  videoManifest?: VideoManifest;
}

export function Footer({ videoManifest }: FooterProps) {
  const wordmarkRef = useRef<HTMLDivElement | null>(null);
  const v03 = videoManifest?.V03;

  // Subtle background-position drift on scroll for the plate-vault filled wordmark
  useEffect(() => {
    const el = wordmarkRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const progress = Math.min(1, Math.max(0, (vh - rect.top) / (vh + rect.height)));
      const posY = 24 + progress * 46;
      el.style.backgroundPosition = `50% ${posY.toFixed(1)}%`;
    };

    const onScroll = () => {
      if (rafId === 0) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <footer
      data-surface="basalt"
      data-nav-theme="dark"
      className="surface-basalt relative z-0 md:sticky md:bottom-0 w-full bg-basalt text-bone overflow-hidden"
    >
      {/* Tier 1: Closing statement + primary actions */}
      <div className="pad-x pt-24 md:pt-20 pb-6 sm:pb-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <h2
            className="font-display text-bone max-w-[16ch]"
            style={{ fontSize: "clamp(38px, 4.6vw, 84px)" }}
          >
            Borrow without letting go.
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="inverted" size="lg" href="/app">
              Launch app
              <ArrowRightIcon size={14} />
            </Button>
            <Button variant="inverted-secondary" size="lg" href="/app/proof">
              Read the proof
            </Button>
          </div>
        </div>
      </div>

      {/* Tier 2: Giant edge-to-edge ORIEL filled with plate-vault via background-clip: text (optional V03 light sweep) */}
      <div
        data-video-slot="V03"
        className="relative w-full overflow-hidden border-y border-bone/10 py-2 sm:py-3 select-none"
      >
        {v03 && (v03.webm || v03.mp4) && (
          <video
            muted
            playsInline
            loop
            autoPlay
            preload="none"
            tabIndex={-1}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-screen"
          >
            {v03.webm && <source src={v03.webm} type="video/webm" />}
            {v03.mp4 && <source src={v03.mp4} type="video/mp4" />}
          </video>
        )}
        <div
          ref={wordmarkRef}
          aria-hidden="true"
          className="w-full text-center font-serif font-medium uppercase leading-[0.82] tracking-[-0.03em] text-transparent bg-clip-text"
          style={{
            fontSize: "clamp(84px, 20vw, 275px)",
            backgroundImage:
              "linear-gradient(180deg, rgba(243,238,227,0.22) 0%, rgba(192,154,69,0.14) 55%, rgba(243,238,227,0.08) 100%), url('/art/plate-vault.webp')",
            backgroundSize: "cover",
            backgroundPosition: "50% 42%",
            WebkitBackgroundClip: "text",
            WebkitTextStroke: "1px rgba(243, 238, 227, 0.14)",
          }}
        >
          ORIEL
        </div>
      </div>

      {/* Tier 3: Guilloche band, four short link columns, and proven ledger serial */}
      <div className="pt-2">
        <GuillocheBand tone="bone" />
      </div>

      <div className="pad-x pt-6 pb-7">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pb-6 border-b border-bone/12">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.heading} className="space-y-3.5">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-bone/50">
                {col.heading}
              </p>
              <ul className="space-y-2.5">
                {col.links.map((item) => (
                  <li key={item.label}>
                    {item.external ? (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-[14px] text-bone/80 transition-colors duration-150 hover:text-bone"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        prefetch={false}
                        className="text-[14px] text-bone/80 transition-colors duration-150 hover:text-bone"
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Serial line */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4 border-b border-bone/12">
          <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-bone/75 tabular-nums">
            LAST PROVEN LEDGER{" "}
            <a
              href={ledgerExplorerUrl(6316900)}
              target="_blank"
              rel="noreferrer noopener"
              className="text-bone underline underline-offset-4 hover:text-gilt-200"
            >
              6316900
            </a>{" "}
            <span aria-hidden="true" className="opacity-45">
              .
            </span>{" "}
            STELLAR TESTNET{" "}
            <span aria-hidden="true" className="opacity-45">
              .
            </span>{" "}
            SCHEMA 1.0.0
          </p>
          <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-bone/45">
            MARKET CCSF5EYL...ZFCO
          </p>
        </div>

        {/* Tier 4: Legal line + full 28-dot mark (no hover) */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4 pt-5">
          <p className="max-w-[60ch] text-[13px] leading-relaxed text-bone/55">
            Testnet only. Simulated issuer, fund token, NAV feed and USDC are labelled. No audits. Not an offer of credit.
          </p>
          <OrielMark size={44} optical="full" tone="bone" decorative={false} />
        </div>
      </div>
    </footer>
  );
}
