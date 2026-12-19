"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { DATA_PROVENANCE } from "../../lib/data/client";
import { useWallet } from "../../lib/data/wallet-context";
import { AccountCapsule } from "../app/AccountCapsule";
import { Logo } from "../brand/Logo";
import { Tooltip } from "../ui/Tooltip";

const ConnectModal = dynamic(
  () => import("../app/ConnectModal").then((m) => m.ConnectModal),
  { ssr: false },
);
const CommandPalette = dynamic(
  () => import("../app/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false },
);
const DemoConsole = dynamic(
  () => import("../app/DemoConsole").then((m) => m.DemoConsole),
  { ssr: false },
);

interface AppDestination {
  href: string;
  label: string;
  match: (pathname: string) => boolean;
  icon: ReactNode;
}

const APP_DESTINATIONS: ReadonlyArray<AppDestination> = [
  {
    href: "/app",
    label: "Vault",
    match: (p) => p === "/app",
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4">
        <rect x="2.5" y="3" width="13" height="12" rx="1.5" />
        <circle cx="9" cy="9" r="2.6" />
      </svg>
    ),
  },
  {
    href: "/app/borrow",
    label: "Borrow",
    match: (p) => p.startsWith("/app/borrow"),
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M3 12.5L13.5 4.5M13.5 4.5H7M13.5 4.5V11" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3 15H15" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: "/app/earn",
    label: "Earn",
    match: (p) => p.startsWith("/app/earn"),
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M3 13.5L7.2 9.5L10.4 11.8L15 5.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="15" cy="5.5" r="1.4" fill="currentColor" />
      </svg>
    ),
  },
  {
    href: "/app/proof",
    label: "Proof",
    match: (p) => p.startsWith("/app/proof"),
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M4 3H14V15H4V3Z" />
        <path d="M6.5 7H11.5M6.5 10H11.5M6.5 12.6H9.5" strokeLinecap="round" />
      </svg>
    ),
  },
];

export interface AppFrameProps {
  manifest: ArtManifest;
  children: ReactNode;
}

/**
 * Vault App Shell (revamp-v2 section 7.2):
 * - No sidebar, no top ribbons, no header plates, no standalone Testnet badge.
 * - Desktop & tablet: floating top capsule (same family as landing nav) with compact mark,
 *   4 destinations + sliding ink highlight, honest "Demo data" chip with tooltip,
 *   Cmd+K palette button, and Account capsule.
 * - Mobile (<768px): slim top bar + floating bottom 4-destination capsule (56px, safe-area aware).
 * - Desktop floating "Demo console" operator trigger bottom-right.
 */
export function AppFrame({ manifest, children }: AppFrameProps) {
  const pathname = usePathname() ?? "/app";
  const { openPalette, openConsole, consoleOpen, paletteOpen } = useAppSession();
  const { modalOpen } = useWallet();

  const navRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const linkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeIdx = Math.max(
    0,
    APP_DESTINATIONS.findIndex((d) => d.match(pathname)),
  );
  const targetIdx = hoveredIdx ?? activeIdx;

  const syncPill = useCallback((idx: number) => {
    const nav = navRef.current;
    const pill = pillRef.current;
    const target = linkRefs.current[idx];
    if (!nav || !pill || !target) return;
    const navRect = nav.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const x = targetRect.left - navRect.left;
    pill.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    pill.style.width = `${targetRect.width.toFixed(1)}px`;
    pill.style.opacity = "1";
  }, []);

  useEffect(() => {
    syncPill(targetIdx);
    const onResize = () => syncPill(targetIdx);
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, [targetIdx, syncPill]);

  return (
    <div className="min-h-[100dvh] w-full bg-paper text-ink flex flex-col">
      <a
        href="#vault-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-[65] focus:rounded-[var(--r-pill)] focus:bg-ink focus:px-4 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-[0.08em] focus:text-bone"
      >
        Skip to content
      </a>

      {/* Desktop & Tablet floating top capsule */}
      <header className="hidden md:flex pointer-events-none fixed inset-x-0 top-4 z-40 justify-center px-5">
        <div className="pointer-events-auto flex h-14 w-full max-w-[1160px] items-center justify-between gap-3 rounded-[var(--r-pill)] border border-hairline bg-paper/88 px-3.5 backdrop-blur-[10px] shadow-[var(--shadow-capsule)] capsule-surface">
          {/* Left: compact mark + Oriel -> home */}
          <div className="pl-1.5 shrink-0">
            <Logo href="/" size={24} optical="compact" tone="ink" wordmarkSize="md" />
          </div>

          {/* Center: 4 destinations with smooth sliding highlight */}
          <nav
            ref={navRef}
            aria-label="Vault navigation"
            onMouseLeave={() => setHoveredIdx(null)}
            className="relative flex items-center gap-0.5 py-0.5"
          >
            <span
              ref={pillRef}
              aria-hidden="true"
              className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[var(--r-pill)] bg-ink/[0.08] transition-[transform,width,opacity] duration-250 ease-[var(--ease-out)]"
              style={{ opacity: 0, width: 0 }}
            />

            {APP_DESTINATIONS.map((dest, idx) => {
              const isActive = idx === activeIdx;
              return (
                <Link
                  key={dest.href}
                  ref={(el) => {
                    linkRefs.current[idx] = el;
                  }}
                  href={dest.href}
                  aria-current={isActive ? "page" : undefined}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  className={cn(
                    "relative z-10 inline-flex h-9 items-center rounded-[var(--r-pill)] px-4 font-mono text-[11px] font-medium uppercase tracking-[0.08em] transition-colors duration-150",
                    isActive ? "text-ink" : "text-ink-2 hover:text-ink",
                  )}
                >
                  {dest.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Demo data chip (fixture mode only), Cmd+K button, Account capsule */}
          <div className="flex items-center gap-2 shrink-0">
            {DATA_PROVENANCE.mode === "fixture" && (
              <Tooltip content={DATA_PROVENANCE.tooltipText} side="bottom">
                <span className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-pill)] border border-sim/30 bg-sim-fill/75 px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-sim select-none">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full border border-dashed border-sim"
                  />
                  <span>{DATA_PROVENANCE.chipLabel}</span>
                </span>
              </Tooltip>
            )}

            <button
              type="button"
              onClick={openPalette}
              aria-label="Open command palette"
              className="inline-flex h-9 items-center gap-2 rounded-[var(--r-pill)] border border-hairline bg-vellum/80 px-3 font-mono text-[11px] uppercase tracking-[0.06em] text-muted transition-colors hover:border-ink/45 hover:text-ink active:scale-[0.97] cursor-pointer"
            >
              <span className="hidden lg:inline">Search</span>
              <kbd className="font-mono text-[10px] text-ink">⌘K</kbd>
            </button>

            <AccountCapsule />
          </div>
        </div>
      </header>

      {/* Mobile slim top bar */}
      <header
        className="md:hidden sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-hairline bg-paper/92 px-4 backdrop-blur-[10px] capsule-surface"
        style={{
          paddingTop: "max(10px, env(safe-area-inset-top))",
          paddingBottom: "10px",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Logo href="/" size={22} optical="compact" tone="ink" wordmarkSize="sm" />
          {DATA_PROVENANCE.mode === "fixture" && (
            <span className="rounded-[var(--r-pill)] border border-sim/30 bg-sim-fill/80 px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.07em] text-sim">
              Demo
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Open command palette"
            className="inline-flex size-9 items-center justify-center rounded-[var(--r-pill)] border border-hairline bg-vellum font-mono text-[10px] text-ink active:scale-[0.97]"
          >
            ⌘K
          </button>
          <AccountCapsule compact />
        </div>
      </header>

      {/* Edge-to-edge main workspace (fluid padding, never boxed with dead gutters) */}
      <main
        id="vault-main"
        className="flex-1 w-full pad-x pt-6 pb-28 md:pt-28 md:pb-24"
      >
        {children}
      </main>

      {/* Mobile floating 4-destination bottom capsule (56px, safe-area aware) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 z-40 flex justify-center px-3 pointer-events-none"
        style={{ bottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto relative grid h-14 w-full max-w-[380px] grid-cols-4 items-center rounded-[var(--r-pill)] border border-hairline bg-paper/92 p-1 backdrop-blur-[10px] shadow-[var(--shadow-capsule)] capsule-surface">
          {/* Smooth sliding ink active indicator */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(25%-2px)] rounded-[var(--r-pill)] bg-ink transition-transform duration-250 ease-[var(--ease-out)]"
            style={{
              transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
            }}
          />

          {APP_DESTINATIONS.map((dest, idx) => {
            const isActive = idx === activeIdx;
            return (
              <Link
                key={dest.href}
                href={dest.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative z-10 flex h-full flex-col items-center justify-center gap-0.5 rounded-[var(--r-pill)] font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] transition-colors duration-200",
                  isActive ? "text-bone" : "text-ink-2",
                )}
              >
                {dest.icon}
                <span>{dest.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Desktop floating Demo Console trigger (bottom-right, tucked cleanly clear of main grid) */}
      {!consoleOpen && (
        <button
          type="button"
          onClick={() => openConsole("story")}
          className="hidden md:inline-flex fixed right-5 bottom-4 z-30 min-h-10 items-center gap-2 rounded-[var(--r-pill)] border border-ink bg-ink px-3.5 py-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-bone shadow-[var(--shadow-capsule)] transition-[transform,background-color,border-color] duration-150 hover:bg-basalt-2 hover:border-gilt-400/70 active:scale-[0.97] cursor-pointer"
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-gilt-200" />
          <span>Demo console</span>
        </button>
      )}

      {modalOpen && <ConnectModal manifest={manifest} />}
      {paletteOpen && <CommandPalette />}
      {consoleOpen && <DemoConsole />}
    </div>
  );
}
