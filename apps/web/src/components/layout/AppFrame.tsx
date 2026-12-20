"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { DATA_PROVENANCE, type FixtureBeatId } from "../../lib/data/client";
import {
  useOrielNav,
  useOrielPool,
  useOrielPosition,
  useOrielScenario,
} from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { formatBps, formatNav } from "../../lib/format";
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

const BEAT_HUMAN_TITLES: Record<FixtureBeatId, string> = {
  B01: "Pool funded with $2M",
  B02a: "Vault address approved",
  B02b: "Smart vault created",
  B02c: "1.2M shares deposited",
  B03: "Fake token blocked",
  B04: "$1M USDC loan opened",
  B05: "Locked transfer blocked",
  B06: "Price drops to $0.955",
  B07: "Big price jump blocked",
  B08: "Price hits $0.900",
  B09: "Auto-payoff completed",
  B10: "Leftover shares returned",
};

interface AppDestination {
  id: "vault" | "borrow" | "earn" | "proof";
  href: string;
  label: string;
  description: string;
  match: (pathname: string) => boolean;
  icon: ReactNode;
}

const APP_DESTINATIONS: ReadonlyArray<AppDestination> = [
  {
    id: "vault",
    href: "/app",
    label: "Vault",
    description: "Shares & loan",
    match: (p) => p === "/app",
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="2.75" y="3.5" width="14.5" height="13" rx="2.5" />
        <circle cx="10" cy="10" r="3" />
        <path d="M10 7V5.5M10 14.5V13M7 10H5.5M14.5 10H13" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "borrow",
    href: "/app/borrow",
    label: "Borrow",
    description: "Get USDC cash",
    match: (p) => p.startsWith("/app/borrow"),
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M4.5 13.5L14.5 5.5M14.5 5.5H8.5M14.5 5.5V11.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3.5 16.5H16.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "earn",
    href: "/app/earn",
    label: "Earn",
    description: "Lend & earn",
    match: (p) => p.startsWith("/app/earn"),
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M3.5 14.5L7.8 10.5L11.2 12.2L16.5 6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="16.5" cy="6" r="1.5" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: "proof",
    href: "/app/proof",
    label: "Proof",
    description: "Receipts & safety",
    match: (p) => p.startsWith("/app/proof"),
    icon: (
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M10 2.75L16.25 5.25V9.75C16.25 13.4 13.6 16.45 10 17.5C6.4 16.45 3.75 13.4 3.75 9.75V5.25L10 2.75Z" strokeLinejoin="round" />
        <path d="M7.5 10L9.25 11.75L12.75 8.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

export interface AppFrameProps {
  manifest: ArtManifest;
  children: ReactNode;
}

/**
 * High-Clarity Private-Bank App Shell:
 * - Sentence-case readable Geist typography (14px-15px nav, zero tiny 9px all-caps mono soup).
 * - Crisp 236px left sidebar on lg+, 72px icon rail on md, safe-area floating bottom nav on mobile.
 * - Bulletproof overflow-x-clip container ensuring zero right-edge clipping at 1280, 1366, 1440, 1536, and 1920px.
 * - Clean 60px top bar with strictly 3 clear clusters: Page title, Share price pulse, Demo data + Connect.
 */
export function AppFrame({ manifest, children }: AppFrameProps) {
  const pathname = usePathname() ?? "/app";
  const {
    activeBeat,
    setActiveBeat,
    openPalette,
    openConsole,
    consoleOpen,
    paletteOpen,
  } = useAppSession();
  const { modalOpen } = useWallet();
  const scenario = useOrielScenario();
  const { data: navData } = useOrielNav(activeBeat);
  const { data: poolData } = useOrielPool(activeBeat);
  const { data: posData } = useOrielPosition(activeBeat);
  const [sidebarNoteOpen, setSidebarNoteOpen] = useState(false);

  const activeIdx = Math.max(
    0,
    APP_DESTINATIONS.findIndex((d) => d.match(pathname)),
  );
  const activeDest = APP_DESTINATIONS[activeIdx] ?? APP_DESTINATIONS[0];

  const navPrice = navData?.price ?? 10_000_000n;
  const navText = `$${formatNav(navPrice)}`;
  const aprText = poolData ? formatBps(poolData.aprBps) : "5.00%";

  const isForeclosed =
    posData?.closeReason === "Foreclosed" ||
    posData?.closeReason === "ForeclosedBadDebt" ||
    activeBeat === "B09" ||
    activeBeat === "B10";
  const hasOpenLoan = Boolean(posData && posData.closeReason === null && !isForeclosed);
  const ltvNum = hasOpenLoan ? (posData?.ltvBps ?? 8354) / 100 : 0;

  const steps = scenario.steps;
  const beatIdx = Math.max(
    0,
    steps.findIndex((s) => s.id === activeBeat),
  );
  const progressPct = Math.round(((beatIdx + 1) / Math.max(1, steps.length)) * 100);

  const vaultStatusColor = !hasOpenLoan
    ? "bg-ok"
    : ltvNum >= 90
      ? "bg-danger"
      : ltvNum >= 87
        ? "bg-ochre-text"
        : "bg-ok";

  const liveBadges: Partial<Record<AppDestination["id"], string>> = {
    vault: isForeclosed ? "Settled" : hasOpenLoan ? `${ltvNum.toFixed(0)}%` : "Ready",
    earn: aprText,
    proof: "12",
  };

  return (
    <div className="min-h-[100dvh] w-full bg-paper text-ink flex flex-col md:flex-row overflow-x-clip">
      <a
        href="#vault-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-[65] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-[13px] focus:font-medium focus:text-bone"
      >
        Skip to content
      </a>

      {/* CLEAN LEFT SIDEBAR (md: 72px icon rail, lg+: 240px readable sidebar) */}
      <aside
        aria-label="Oriel workspace navigation"
        className="hidden md:flex sticky top-0 h-[100dvh] w-[72px] lg:w-[240px] shrink-0 flex-col justify-between border-r border-hairline/90 bg-vellum z-30"
      >
        {/* Top Brand Area */}
        <div className="h-[60px] shrink-0 px-4 lg:px-5 flex items-center justify-center lg:justify-between border-b border-hairline/70">
          <div className="hidden lg:block">
            <Logo href="/" size={24} optical="compact" tone="ink" wordmarkSize="md" />
          </div>
          <div className="lg:hidden">
            <Logo href="/" size={24} optical="compact" tone="ink" showWordmark={false} />
          </div>
          <span className="hidden lg:inline-flex items-center rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-medium text-ink-2">
            App
          </span>
        </div>

        {/* Navigation Links + Guided Demo Walkthrough */}
        <div className="flex-1 overflow-y-auto px-2.5 lg:px-3.5 py-5 flex flex-col justify-between gap-6 oriel-scroll">
          <nav aria-label="Vault navigation" className="flex flex-col gap-1.5">
            {APP_DESTINATIONS.map((dest, idx) => {
              const isActive = idx === activeIdx;
              const badge = liveBadges[dest.id];
              return (
                <Link
                  key={dest.href}
                  href={dest.href}
                  aria-current={isActive ? "page" : undefined}
                  title={`${dest.label}: ${dest.description}`}
                  className={cn(
                    "group relative flex items-center justify-center lg:justify-start gap-3 rounded-[12px] px-2.5 lg:px-3.5 py-2.5 transition-all duration-150",
                    isActive
                      ? "bg-ink text-bone shadow-sm"
                      : "text-ink-2 hover:bg-paper hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "shrink-0 transition-colors",
                      isActive ? "text-gilt-200" : "text-muted group-hover:text-ink",
                    )}
                  >
                    {dest.icon}
                  </span>

                  <div className="hidden lg:flex flex-col min-w-0 flex-1">
                    <span className="text-[14.5px] font-medium leading-tight">
                      {dest.label}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 text-[12px] leading-tight truncate",
                        isActive ? "text-bone/75" : "text-muted",
                      )}
                    >
                      {dest.description}
                    </span>
                  </div>

                  {badge && (
                    <span
                      className={cn(
                        "hidden lg:inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums shrink-0",
                        isActive
                          ? "bg-bone/14 text-bone"
                          : "bg-paper text-ink-2",
                      )}
                    >
                      {dest.id === "vault" && (
                        <span
                          aria-hidden="true"
                          className={cn("size-1.5 rounded-full", vaultStatusColor)}
                        />
                      )}
                      <span>{badge}</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* FRIENDLY INTERACTIVE DEMO WALKTHROUGH WIDGET (lg+) */}
          <div className="hidden lg:block rounded-[14px] border border-hairline bg-paper p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-ink">Demo Walkthrough</span>
              <span className="text-[12px] font-medium text-muted tabular-nums">
                {beatIdx + 1} / {steps.length}
              </span>
            </div>

            {/* Clean Smooth Progress Bar */}
            <div className="h-1.5 w-full rounded-full bg-hairline/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-gilt-600 transition-[width] duration-300 ease-[var(--ease-out)]"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div>
              <p className="text-[13.5px] font-medium text-ink leading-snug">
                {BEAT_HUMAN_TITLES[activeBeat]}
              </p>
              <button
                type="button"
                onClick={() => setSidebarNoteOpen((v) => !v)}
                className="mt-0.5 text-[11.5px] text-muted hover:text-ink cursor-pointer"
              >
                {sidebarNoteOpen ? "Hide beat code" : `Step ${activeBeat}`}
              </button>
              {sidebarNoteOpen && (
                <p className="mt-1 text-[11.5px] text-ink-2 leading-snug">
                  Use Back and Next to walk through borrowing, price drops, and automatic payoff.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={beatIdx <= 0}
                onClick={() => {
                  const prev = steps[beatIdx - 1];
                  if (prev) setActiveBeat(prev.id);
                }}
                className="h-8 rounded-[8px] border border-hairline bg-vellum text-[12.5px] font-medium text-ink transition-colors hover:border-ink/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={beatIdx >= steps.length - 1}
                onClick={() => {
                  const next = steps[beatIdx + 1];
                  if (next) setActiveBeat(next.id);
                }}
                className="h-8 rounded-[8px] bg-ink text-[12.5px] font-medium text-bone transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next
              </button>
            </div>

            <button
              type="button"
              onClick={() => openConsole("story")}
              aria-label="Open Demo console"
              className="w-full pt-2.5 border-t border-hairline flex items-center justify-between text-[12px] font-medium text-ink-2 hover:text-ink transition-colors cursor-pointer"
            >
              <span>Demo console</span>
              <span aria-hidden="true">-&gt;</span>
            </button>
          </div>

          {/* Compact Walkthrough trigger on tablet icon rail */}
          <div className="lg:hidden flex justify-center">
            <button
              type="button"
              onClick={() => openConsole("story")}
              aria-label="Open Demo console"
              title={`Demo Walkthrough (${activeBeat})`}
              className="flex flex-col items-center justify-center size-11 rounded-[10px] border border-hairline bg-paper text-[11px] font-medium text-ink hover:border-ink cursor-pointer"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-gilt-600 mb-0.5" />
              <span>{beatIdx + 1}/12</span>
            </button>
          </div>
        </div>

        {/* Clean Sidebar Footer */}
        <div className="shrink-0 border-t border-hairline/70 p-3 lg:p-3.5 space-y-1.5">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Open command palette"
            className="flex w-full h-9 items-center justify-center lg:justify-between gap-2 rounded-[10px] border border-hairline bg-paper px-3 text-[13px] font-medium text-ink-2 transition-colors hover:border-ink/40 hover:text-ink cursor-pointer"
          >
            <span className="hidden lg:inline">Quick search</span>
            <kbd className="rounded-[5px] bg-vellum border border-hairline px-1.5 py-0.5 font-mono text-[10.5px] text-ink">
              ⌘K
            </kbd>
          </button>

          <Link
            href="/"
            prefetch={false}
            className="hidden lg:flex items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12.5px] text-muted hover:text-ink transition-colors"
          >
            <span>&lt;- Back to homepage</span>
          </Link>
        </div>
      </aside>

      {/* MAIN WORKSPACE COLUMN */}
      <div className="flex-1 min-w-0 flex flex-col min-h-[100dvh]">
        {/* CLEAN SLIM TOP BAR (Desktop & Tablet: strictly 3 clusters, generous padding, zero clipping!) */}
        <header className="hidden md:flex sticky top-0 z-30 h-[60px] w-full items-center justify-between gap-4 border-b border-hairline/80 bg-paper/92 px-6 lg:px-8 backdrop-blur-[10px] capsule-surface">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[15px] font-semibold text-ink truncate">
              {activeDest.label}
            </span>
            <span className="hidden xl:inline text-[13.5px] text-muted truncate">
              {activeDest.description}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openConsole("issuer")}
              title="Adjust simulated share price in Demo Console"
              className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline bg-vellum px-3.5 text-[13px] font-medium text-ink transition-colors hover:border-ink/45 tabular-nums cursor-pointer"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  ltvNum >= 90 ? "bg-danger" : ltvNum >= 87 ? "bg-ochre-text" : "bg-ok",
                )}
              />
              <span>Share price {navText}</span>
            </button>

            {DATA_PROVENANCE.mode === "fixture" && (
              <Tooltip content={DATA_PROVENANCE.tooltipText} side="bottom">
                <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-sim/25 bg-sim-fill/75 px-3 text-[12px] font-medium text-sim select-none">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-sim"
                  />
                  <span>{DATA_PROVENANCE.chipLabel}</span>
                </span>
              </Tooltip>
            )}

            <AccountCapsule />
          </div>
        </header>

        {/* MOBILE TOP BAR */}
        <header
          className="md:hidden sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-hairline/80 bg-paper/94 px-4 backdrop-blur-[10px] capsule-surface"
          style={{
            paddingTop: "max(10px, env(safe-area-inset-top))",
            paddingBottom: "10px",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Logo href="/" size={22} optical="compact" tone="ink" wordmarkSize="sm" />
            {DATA_PROVENANCE.mode === "fixture" && (
              <span className="rounded-full border border-sim/25 bg-sim-fill/80 px-2 py-0.5 text-[11px] font-medium text-sim">
                Demo
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openConsole("story")}
              aria-label="Open Demo console"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline bg-vellum px-3 text-[12px] font-medium text-ink active:scale-[0.97]"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-gilt-600" />
              <span>{beatIdx + 1}/12</span>
            </button>
            <AccountCapsule compact />
          </div>
        </header>

        {/* BREATHABLE FLUID CONTENT CANVAS (zero overflow at 1280, 1366, 1440, 1536, 1920!) */}
        <main
          id="vault-main"
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-12"
        >
          {children}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION CAPSULE */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 z-40 flex justify-center px-3 pointer-events-none"
        style={{ bottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto relative grid h-[60px] w-full max-w-[384px] grid-cols-4 items-center rounded-full border border-hairline bg-vellum/96 p-1.5 backdrop-blur-[10px] shadow-[var(--shadow-capsule)] capsule-surface">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 w-[calc(25%-3px)] rounded-full bg-ink transition-transform duration-250 ease-[var(--ease-out)]"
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
                  "relative z-10 flex h-full flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors duration-200",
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

      {modalOpen && <ConnectModal manifest={manifest} />}
      {paletteOpen && <CommandPalette />}
      {consoleOpen && <DemoConsole />}
    </div>
  );
}
