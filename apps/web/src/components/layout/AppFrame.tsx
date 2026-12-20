"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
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

const BEAT_SHORT_TITLES: Record<FixtureBeatId, string> = {
  B01: "LP seeds lending pool",
  B02a: "Pre-deploy issuer auth",
  B02b: "Deploy Oriel account",
  B02c: "Move in 1.2M ORSH",
  B03: "Refuse lookalike #300",
  B04: "Open Loan #1 (83.54%)",
  B05: "Refuse pledged move #100",
  B06: "NAV marks to $0.9550",
  B07: "Refuse 5.76% jump #401",
  B08: "Override NAV to $0.9000",
  B09: "Atomic foreclosure",
  B10: "Withdraw residual ORSH",
};

interface AppDestination {
  id: "vault" | "borrow" | "earn" | "proof";
  href: string;
  label: string;
  match: (pathname: string) => boolean;
  icon: ReactNode;
}

const APP_DESTINATIONS: ReadonlyArray<AppDestination> = [
  {
    id: "vault",
    href: "/app",
    label: "Vault",
    match: (p) => p === "/app",
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.45">
        <rect x="2.5" y="3" width="13" height="12" rx="1.5" />
        <circle cx="9" cy="9" r="2.7" />
        <path d="M9 6.3V4.5M9 13.5V11.7M6.3 9H4.5M13.5 9H11.7" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "borrow",
    href: "/app/borrow",
    label: "Borrow",
    match: (p) => p.startsWith("/app/borrow"),
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.45">
        <path d="M3.5 12.5L13.5 4.5M13.5 4.5H7.2M13.5 4.5V10.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3 15H15" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "earn",
    href: "/app/earn",
    label: "Earn",
    match: (p) => p.startsWith("/app/earn"),
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.45">
        <path d="M2.8 13.6L7.2 9.8L10.8 11.4L15.2 5.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="15.2" cy="5.2" r="1.4" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: "proof",
    href: "/app/proof",
    label: "Proof",
    match: (p) => p.startsWith("/app/proof"),
    icon: (
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.45">
        <path d="M4 2.8H14V15.2H4V2.8Z" />
        <path d="M6.5 6.8H11.5M6.5 9.8H11.5M6.5 12.6H9.6" strokeLinecap="round" />
      </svg>
    ),
  },
];

export interface AppFrameProps {
  manifest: ArtManifest;
  children: ReactNode;
}

/**
 * Engraved Left-Rail Private-Bank Workstation Shell:
 * - Desktop (lg+): 252px persistent architectural left rail with live micro-telemetry inside
 *   every route link, gliding vertical highlight, interactive 12-beat Story Filmstrip stepper,
 *   and quick Command / Editorial footer.
 * - Tablet (md..lg): 72px compact engraved icon rail leaving full workspace canvas.
 * - Top Context Bar (md+): ultra-clean 56px slim strip with only 3 clear clusters (Desk breadcrumb,
 *   Live NAV pulse button, Demo data chip + AccountCapsule). Zero duplicate action clutter.
 * - Mobile (<768px): slim sticky top bar + safe-area 56px floating bottom navigation capsule.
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

  const railNavRef = useRef<HTMLDivElement | null>(null);
  const railPillRef = useRef<HTMLSpanElement | null>(null);
  const railLinkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeIdx = Math.max(
    0,
    APP_DESTINATIONS.findIndex((d) => d.match(pathname)),
  );
  const activeDest = APP_DESTINATIONS[activeIdx] ?? APP_DESTINATIONS[0];
  const targetIdx = hoveredIdx ?? activeIdx;

  const syncRailPill = useCallback((idx: number) => {
    const nav = railNavRef.current;
    const pill = railPillRef.current;
    const target = railLinkRefs.current[idx];
    if (!nav || !pill || !target) return;
    const navRect = nav.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const y = targetRect.top - navRect.top;
    pill.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    pill.style.height = `${targetRect.height.toFixed(1)}px`;
    pill.style.opacity = "1";
  }, []);

  useEffect(() => {
    syncRailPill(targetIdx);
    const onResize = () => syncRailPill(targetIdx);
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, [targetIdx, syncRailPill]);

  // Live micro-telemetry for every workspace destination
  const navPrice = navData?.price ?? 10_000_000n;
  const navText = `$${formatNav(navPrice)}`;
  const aprText = poolData ? formatBps(poolData.aprBps) : "5.00%";
  const utilText = poolData ? `${(poolData.utilizationBps / 100).toFixed(0)}% util` : "50% util";

  const isForeclosed =
    posData?.closeReason === "Foreclosed" ||
    posData?.closeReason === "ForeclosedBadDebt" ||
    activeBeat === "B09" ||
    activeBeat === "B10";
  const hasOpenLoan = Boolean(posData && posData.closeReason === null && !isForeclosed);
  const ltvNum = hasOpenLoan ? (posData?.ltvBps ?? 8354) / 100 : 0;

  const sharesRaw = hasOpenLoan
    ? (posData?.pledgedShares ?? 12_000_000_000_000n)
    : 12_000_000_000_000n;
  const collateralUsd = (sharesRaw * navPrice) / 10_000_000n;
  const maxLineUsd = (collateralUsd * 8500n) / 10_000n;
  const debtRaw = hasOpenLoan ? (posData?.debt ?? 10_025_000_000_000n) : 0n;
  const headroomUsd = maxLineUsd > debtRaw ? maxLineUsd - debtRaw : 0n;
  const headroomK = Number(headroomUsd / 10_000_000n) / 1000;

  const vaultDotClass = !hasOpenLoan
    ? isForeclosed
      ? "bg-ok"
      : "bg-muted"
    : ltvNum >= 90
      ? "bg-oxblood"
      : ltvNum >= 87
        ? "bg-ochre-text"
        : "bg-ok";

  const destSubtitles: Record<AppDestination["id"], string> = {
    vault: isForeclosed
      ? "Settled . 0.00% LTV"
      : hasOpenLoan
        ? `${ltvNum >= 90 ? "Breach" : ltvNum >= 87 ? "At risk" : "Active"} . ${ltvNum.toFixed(2)}% LTV`
        : "Ready . No loan",
    borrow:
      headroomK >= 100
        ? `Up to $${(headroomK / 1000).toFixed(2)}M max`
        : headroomK > 0
          ? `$${headroomK.toFixed(1)}k headroom`
          : "At 85% ceiling",
    earn: `${utilText} . ${aprText} APR`,
    proof: "12 beats . 3 guards",
  };

  // Story filmstrip state
  const steps = scenario.steps;
  const beatIdx = Math.max(
    0,
    steps.findIndex((s) => s.id === activeBeat),
  );
  const currentStep = steps[beatIdx];
  const currentLedger = posData?.asOfLedger ?? currentStep?.recordedLedger ?? 6316889;

  const navPulseTone =
    navData?.stale || ltvNum >= 90
      ? "border-oxblood/45 bg-danger-fill/60 text-oxblood"
      : ltvNum >= 87
        ? "border-ochre-text/45 bg-ochre/45 text-ochre-ink"
        : "border-hairline bg-vellum text-ink";

  return (
    <div className="min-h-[100dvh] w-full bg-paper text-ink flex flex-col md:flex-row">
      <a
        href="#vault-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-[65] focus:rounded-[var(--r-pill)] focus:bg-ink focus:px-4 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-[0.08em] focus:text-bone"
      >
        Skip to content
      </a>

      {/* PERSISTENT ENGRAVED LEFT ARCHITECTURAL RAIL (md: 72px icon rail, lg+: 252px full rail) */}
      <aside
        aria-label="Oriel workspace sidebar"
        className="hidden md:flex sticky top-0 h-[100dvh] w-[72px] lg:w-[252px] shrink-0 flex-col justify-between border-r border-hairline bg-vellum z-30"
      >
        {/* Top Brand Lockup */}
        <div className="h-14 shrink-0 border-b border-hairline px-3 lg:px-5 flex items-center justify-center lg:justify-between">
          <div className="hidden lg:flex items-center gap-2.5">
            <Logo href="/" size={23} optical="compact" tone="ink" wordmarkSize="md" />
          </div>
          <div className="lg:hidden">
            <Logo href="/" size={24} optical="compact" tone="ink" showWordmark={false} />
          </div>
          <span className="hidden lg:inline font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted border border-hairline bg-paper px-1.5 py-0.5">
            DESK
          </span>
        </div>

        {/* Navigation + Live Story Filmstrip */}
        <div className="flex-1 overflow-y-auto px-2 lg:px-3.5 py-4 flex flex-col justify-between gap-6 oriel-scroll">
          {/* Primary Workspaces */}
          <div className="space-y-2">
            <span className="hidden lg:block px-2.5 font-mono text-[9.5px] uppercase tracking-[0.11em] text-muted">
              Workspaces
            </span>

            <nav
              ref={railNavRef}
              aria-label="Vault navigation"
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex flex-col gap-1"
            >
              {/* Smooth vertical sliding highlight */}
              <span
                ref={railPillRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 rounded-[var(--r-xs)] bg-paper-2 border border-hairline/90 transition-[transform,height,opacity] duration-250 ease-[var(--ease-out)]"
                style={{ opacity: 0, height: 0 }}
              />

              {APP_DESTINATIONS.map((dest, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <Link
                    key={dest.href}
                    ref={(el) => {
                      railLinkRefs.current[idx] = el;
                    }}
                    href={dest.href}
                    aria-current={isActive ? "page" : undefined}
                    title={`${dest.label}: ${destSubtitles[dest.id]}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onFocus={() => setHoveredIdx(idx)}
                    className={cn(
                      "relative z-10 flex items-center justify-center lg:justify-start gap-3 rounded-[var(--r-xs)] px-2 lg:px-3 py-2.5 transition-colors duration-150",
                      isActive ? "text-ink" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {/* Crisp active left gilt accent bar */}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-full bg-gilt-600"
                      />
                    )}

                    <span
                      className={cn(
                        "shrink-0 transition-colors",
                        isActive ? "text-gilt-600" : "text-muted",
                      )}
                    >
                      {dest.icon}
                    </span>

                    <div className="hidden lg:flex flex-col min-w-0 flex-1">
                      <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] leading-tight">
                        {dest.label}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted truncate tabular-nums">
                        {dest.id === "vault" && (
                          <span
                            aria-hidden="true"
                            className={cn("size-1.5 shrink-0 rounded-full", vaultDotClass)}
                          />
                        )}
                        <span className="truncate">{destSubtitles[dest.id]}</span>
                      </span>
                    </div>
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* LIVE SCENARIO STORY FILMSTRIP (lg+) */}
          <div className="hidden lg:block border border-hairline bg-paper p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.1em] text-muted">
                LIVE SCENARIO
              </span>
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink tabular-nums">
                {String(beatIdx + 1).padStart(2, "0")}/{steps.length} . {activeBeat}
              </span>
            </div>

            {/* Interactive 12-beat mini filmstrip ticks */}
            <fieldset className="grid grid-cols-12 gap-1 items-end h-5 border-0 p-0 m-0">
              <legend className="sr-only">12 demo beats quick selector</legend>
              {steps.map((s) => {
                const isCur = s.id === activeBeat;
                const isRefused = s.outcome === "refused";
                return (
                  <button
                    key={s.id}
                    type="button"
                    title={`${s.id}: ${BEAT_SHORT_TITLES[s.id]}`}
                    aria-label={`Jump to beat ${s.id}: ${BEAT_SHORT_TITLES[s.id]}`}
                    onClick={() => setActiveBeat(s.id)}
                    className={cn(
                      "w-full rounded-[1px] transition-all duration-200 cursor-pointer",
                      isCur
                        ? isRefused
                          ? "h-5 bg-oxblood"
                          : "h-5 bg-gilt-600"
                        : isRefused
                          ? "h-2.5 bg-oxblood/40 hover:bg-oxblood/80"
                          : "h-2.5 bg-ink/20 hover:bg-ink/55",
                    )}
                  />
                );
              })}
            </fieldset>

            <p className="font-serif text-[15px] leading-snug text-ink truncate">
              {BEAT_SHORT_TITLES[activeBeat]}
            </p>

            {/* Tactile Prev / Next Step Controls */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={beatIdx <= 0}
                onClick={() => {
                  const prev = steps[beatIdx - 1];
                  if (prev) setActiveBeat(prev.id);
                }}
                className="h-8 border border-hairline bg-vellum font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink transition-colors hover:border-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                &lt;- Prev
              </button>
              <button
                type="button"
                disabled={beatIdx >= steps.length - 1}
                onClick={() => {
                  const next = steps[beatIdx + 1];
                  if (next) setActiveBeat(next.id);
                }}
                className="h-8 border border-ink bg-ink font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-bone transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next -&gt;
              </button>
            </div>

            <button
              type="button"
              onClick={() => openConsole("story")}
              aria-label="Open Demo console"
              className="w-full pt-2.5 border-t border-hairline flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.07em] text-ink-2 hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Demo console</span>
              <span aria-hidden="true" className="text-muted">Operators -&gt;</span>
            </button>
          </div>

          {/* Compact Story trigger for md (72px rail) */}
          <div className="lg:hidden flex justify-center">
            <button
              type="button"
              onClick={() => openConsole("story")}
              title={`Demo Console (${activeBeat})`}
              aria-label="Open Demo console"
              className="flex flex-col items-center justify-center size-11 border border-hairline bg-paper font-mono text-[9.5px] font-medium text-ink hover:border-ink cursor-pointer"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-gilt-600 mb-0.5" />
              <span>{activeBeat}</span>
            </button>
          </div>
        </div>

        {/* Bottom Utility Footer */}
        <div className="shrink-0 border-t border-hairline p-2.5 lg:p-3.5 space-y-1.5 bg-paper/45">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Open command palette"
            className="flex w-full h-9 items-center justify-center lg:justify-between gap-2 border border-hairline bg-vellum px-2.5 font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted transition-colors hover:border-ink/50 hover:text-ink active:scale-[0.98] cursor-pointer"
          >
            <span className="hidden lg:inline">Quick Command</span>
            <kbd className="font-mono text-[10px] text-ink">⌘K</kbd>
          </button>

          <Link
            href="/"
            prefetch={false}
            className="hidden lg:flex items-center justify-between px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted hover:text-ink transition-colors"
          >
            <span>&lt;- Editorial landing</span>
            <span className="opacity-60">/</span>
          </Link>
        </div>
      </aside>

      {/* RIGHT CONTENT COLUMN: Slim Context Bar + Edge-to-Edge Workspace */}
      <div className="flex-1 min-w-0 flex flex-col min-h-[100dvh]">
        {/* Desktop & Tablet Slim Top Context Bar (Strictly 3 visual clusters, zero clutter) */}
        <header className="hidden md:flex sticky top-0 z-30 h-14 w-full items-center justify-between gap-4 border-b border-hairline bg-paper/94 px-5 lg:px-7 backdrop-blur-[10px] capsule-surface">
          {/* Cluster 1: Clear Desk Breadcrumb + Serial Stamp */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.09em]">
              <span className="text-muted">ORIEL DESK</span>
              <span aria-hidden="true" className="text-hairline">/</span>
              <span className="font-medium text-ink">{activeDest.label}</span>
            </div>
            <span aria-hidden="true" className="hidden xl:inline h-3.5 w-px bg-hairline" />
            <span className="hidden xl:inline font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted tabular-nums">
              {activeBeat} . LEDGER {currentLedger}
            </span>
          </div>

          {/* Cluster 2 & 3: Live NAV Pulse, Honest Demo Data Chip, AccountCapsule */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openConsole("issuer")}
              title="Open Issuer NAV Simulator in Demo Console"
              className={cn(
                "inline-flex h-9 items-center gap-2 border px-3 font-mono text-[10.5px] uppercase tracking-[0.07em] transition-colors hover:border-ink tabular-nums cursor-pointer",
                navPulseTone,
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  ltvNum >= 90 ? "bg-oxblood" : ltvNum >= 87 ? "bg-ochre-text" : "bg-ok",
                )}
              />
              <span className="font-medium">NAV {navText}</span>
              <span aria-hidden="true" className="hidden sm:inline opacity-35">|</span>
              <span className="hidden sm:inline opacity-80">
                {navData?.stale ? "STALE #402" : "FRESH"}
              </span>
            </button>

            {DATA_PROVENANCE.mode === "fixture" && (
              <Tooltip content={DATA_PROVENANCE.tooltipText} side="bottom">
                <span className="inline-flex h-9 items-center gap-1.5 border border-sim/30 bg-sim-fill/75 px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-sim select-none">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full border border-dashed border-sim"
                  />
                  <span>{DATA_PROVENANCE.chipLabel}</span>
                </span>
              </Tooltip>
            )}

            <AccountCapsule />
          </div>
        </header>

        {/* Mobile slim sticky top bar */}
        <header
          className="md:hidden sticky top-0 z-40 flex items-center justify-between gap-2 border-b border-hairline bg-paper/94 px-4 backdrop-blur-[10px] capsule-surface"
          style={{
            paddingTop: "max(10px, env(safe-area-inset-top))",
            paddingBottom: "10px",
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo href="/" size={22} optical="compact" tone="ink" wordmarkSize="sm" />
            {DATA_PROVENANCE.mode === "fixture" && (
              <span className="border border-sim/30 bg-sim-fill/80 px-2 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.07em] text-sim">
                Demo
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openConsole("story")}
              aria-label="Open Demo console"
              className="inline-flex h-9 items-center gap-1.5 border border-hairline bg-vellum px-2.5 font-mono text-[10px] uppercase tracking-[0.06em] text-ink active:scale-[0.97]"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-gilt-600" />
              <span>{activeBeat}</span>
            </button>
            <button
              type="button"
              onClick={openPalette}
              aria-label="Open command palette"
              className="inline-flex size-9 items-center justify-center border border-hairline bg-vellum font-mono text-[10px] text-ink active:scale-[0.97]"
            >
              ⌘K
            </button>
            <AccountCapsule compact />
          </div>
        </header>

        {/* Full-bleed workstation main canvas */}
        <main id="vault-main" className="flex-1 w-full bg-paper pb-28 md:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile floating 4-destination bottom capsule (56px, safe-area aware) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 z-40 flex justify-center px-3 pointer-events-none"
        style={{ bottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto relative grid h-14 w-full max-w-[380px] grid-cols-4 items-center rounded-[var(--r-pill)] border border-hairline bg-paper/94 p-1 backdrop-blur-[10px] shadow-[var(--shadow-capsule)] capsule-surface">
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

      {modalOpen && <ConnectModal manifest={manifest} />}
      {paletteOpen && <CommandPalette />}
      {consoleOpen && <DemoConsole />}
    </div>
  );
}
