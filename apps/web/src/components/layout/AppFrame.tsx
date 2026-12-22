"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ComponentType, type ReactNode, useCallback, useEffect, useState } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { DATA_PROVENANCE } from "../../lib/data/client";
import {
  useOrielNav,
  useOrielPool,
  useOrielPosition,
} from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { formatBps, formatNav } from "../../lib/format";
import { AccountCapsule } from "../app/AccountCapsule";
import { Logo } from "../brand/Logo";
import { Tooltip } from "../ui/Tooltip";
import {
  BorrowGlyph,
  ConsoleGlyph,
  EarnGlyph,
  type InstrumentGlyphProps,
  ProofGlyph,
  RailToggleGlyph,
  SafeguardsGlyph,
  VaultGlyph,
} from "./InstrumentGlyphs";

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

const RAIL_STORAGE_KEY = "oriel_rail_collapsed";

interface AppDestination {
  id: "vault" | "borrow" | "earn" | "safeguards" | "proof";
  href: string;
  label: string;
  orienting: string;
  shortcut: string;
  match: (pathname: string) => boolean;
  Glyph: ComponentType<InstrumentGlyphProps>;
}

const APP_DESTINATIONS: ReadonlyArray<AppDestination> = [
  {
    id: "vault",
    href: "/app",
    label: "Vault",
    orienting: "Collateral stays in your account.",
    shortcut: "1",
    match: (p) => p === "/app",
    Glyph: VaultGlyph,
  },
  {
    id: "borrow",
    href: "/app/borrow",
    label: "Borrow",
    orienting: "Draw USDC against pledged shares.",
    shortcut: "2",
    match: (p) => p.startsWith("/app/borrow"),
    Glyph: BorrowGlyph,
  },
  {
    id: "earn",
    href: "/app/earn",
    label: "Earn",
    orienting: "Variable USDC lending pool.",
    shortcut: "3",
    match: (p) => p.startsWith("/app/earn"),
    Glyph: EarnGlyph,
  },
  {
    id: "safeguards",
    href: "/app/safeguards",
    label: "Safeguards",
    orienting: "On-chain rules and refusal checks.",
    shortcut: "4",
    match: (p) => p.startsWith("/app/safeguards"),
    Glyph: SafeguardsGlyph,
  },
  {
    id: "proof",
    href: "/app/proof",
    label: "Proof",
    orienting: "Verifiable receipts and contracts.",
    shortcut: "5",
    match: (p) => p.startsWith("/app/proof"),
    Glyph: ProofGlyph,
  },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

export interface AppFrameProps {
  manifest: ArtManifest;
  children: ReactNode;
}

/**
 * Engraved Instrument App Shell:
 * - Collapsible 228px / 64px architectural rail persisted in localStorage, toggled via `[`.
 * - Bespoke 1.15px hairline instrument glyphs (Vault astrolabe, Borrow vernier, Earn kink, Proof seal).
 * - Right-anchored tooltips with label + keyboard shortcut in collapsed mode.
 * - Clean hairline top bar (max 3 quiet clusters; no standalone Testnet chips).
 * - Flush, safe-area-aware mobile bottom bar (no floating pill collision).
 */
export function AppFrame({ manifest, children }: AppFrameProps) {
  const pathname = usePathname() ?? "/app";
  const router = useRouter();
  const {
    mode,
    activeBeat,
    openPalette,
    openConsole,
    consoleOpen,
    paletteOpen,
  } = useAppSession();
  const { session, isFixtureSession, modalOpen } = useWallet();
  const { data: navData, isLoading: navLoading } = useOrielNav(activeBeat);
  const { data: poolData, isLoading: poolLoading } = useOrielPool(activeBeat);
  const { data: posData, isLoading: posLoading } = useOrielPosition(activeBeat);
  const isLiveMode = mode === "testnet";
  const hasLiveWallet = isLiveMode && Boolean(session) && !isFixtureSession;

  const [collapsed, setCollapsed] = useState(false);

  // Hydrate persisted rail preference cleanly on client mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(RAIL_STORAGE_KEY);
      if (saved === "1") {
        setCollapsed(true);
      } else if (saved === "0") {
        setCollapsed(false);
      } else if (window.innerWidth < 1024) {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(RAIL_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }, []);

  // Global keyboard shortcuts: `[` collapses rail; `1`-`5` navigate destinations
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (modalOpen || paletteOpen || consoleOpen) return;

      if (e.key === "[") {
        e.preventDefault();
        toggleCollapsed();
        return;
      }

      const dest = APP_DESTINATIONS.find((d) => d.shortcut === e.key);
      if (dest && !dest.match(pathname)) {
        e.preventDefault();
        router.push(dest.href);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleCollapsed, pathname, router, modalOpen, paletteOpen, consoleOpen]);

  const activeIdx = Math.max(
    0,
    APP_DESTINATIONS.findIndex((d) => d.match(pathname)),
  );
  const activeDest = APP_DESTINATIONS[activeIdx] ?? APP_DESTINATIONS[0];

  const navPrice = navData?.price ?? (isLiveMode ? null : 10_000_000n);
  const navText =
    navPrice !== null ? `$${formatNav(navPrice)}` : navLoading ? "..." : "--";
  const aprText = poolData
    ? formatBps(poolData.aprBps)
    : isLiveMode
      ? poolLoading
        ? "..."
        : undefined
      : "5.00%";

  const isForeclosed =
    posData?.closeReason === "Foreclosed" ||
    posData?.closeReason === "ForeclosedBadDebt" ||
    (!isLiveMode && (activeBeat === "B09" || activeBeat === "B10"));
  const hasOpenLoan = Boolean(posData && posData.closeReason === null && !isForeclosed);
  const ltvNum = hasOpenLoan
    ? (posData?.ltvBps ?? (isLiveMode ? 0 : 8354)) / 100
    : 0;

  const healthDotClass = isLiveMode && !hasLiveWallet
    ? "bg-muted"
    : !hasOpenLoan
      ? "bg-ok"
      : ltvNum >= 90
        ? "bg-danger"
        : ltvNum >= 87
          ? "bg-ochre-text"
          : "bg-ok";

  const vaultReadout = isLiveMode
    ? !hasLiveWallet
      ? undefined
      : posLoading
        ? "..."
        : isForeclosed
          ? "Settled"
          : hasOpenLoan
            ? `${ltvNum.toFixed(1)}%`
            : "0%"
    : isForeclosed
      ? "Settled"
      : hasOpenLoan
        ? `${ltvNum.toFixed(1)}%`
        : "0%";

  const railReadouts: Partial<Record<AppDestination["id"], string>> = {
    vault: vaultReadout,
    earn: aprText,
    proof: "12",
  };

  return (
    <div
      data-app-shell
      className="min-h-[100dvh] w-full bg-paper text-ink flex flex-col md:flex-row overflow-x-clip"
    >
      <a
        href="#vault-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-[65] focus:rounded-[var(--r-xs)] focus:bg-ink focus:px-4 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-[0.08em] focus:text-bone"
      >
        Skip to content
      </a>

      {/* COLLAPSIBLE ENGRAVED INSTRUMENT RAIL (Desktop & Tablet: 228px expanded / 64px collapsed) */}
      <aside
        id="oriel-sidebar-rail"
        aria-label="Oriel workspace navigation"
        className={cn(
          "hidden md:flex sticky top-0 h-[100dvh] shrink-0 flex-col justify-between border-r border-hairline bg-vellum z-30",
          "transition-[width] duration-[var(--d-rail)] ease-[var(--ease-out)]",
          collapsed ? "w-[64px]" : "w-[228px]",
        )}
      >
        {/* Rail Header: Oriel mark (strictly zero hover effect) */}
        <div
          className={cn(
            "h-[56px] shrink-0 flex items-center border-b border-hairline",
            collapsed ? "justify-center px-2" : "justify-between px-4",
          )}
        >
          <Logo
            href="/"
            size={22}
            optical="compact"
            tone="ink"
            wordmarkSize="md"
            showWordmark={!collapsed}
          />
          {!collapsed && (
            <Tooltip
              side="right"
              content={
                <span className="inline-flex items-center gap-2 font-mono text-[11px]">
                  <span>Collapse rail</span>
                  <kbd className="border border-bone/25 px-1 text-[10px]">[</kbd>
                </span>
              }
            >
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-expanded={!collapsed}
                aria-controls="oriel-sidebar-rail"
                aria-label="Collapse navigation rail"
                className="inline-flex size-7 items-center justify-center rounded-[var(--r-xs)] text-muted transition-colors duration-[var(--d-press)] ease-[var(--ease-out)] hover:bg-paper hover:text-ink cursor-pointer"
              >
                <RailToggleGlyph collapsed={false} />
              </button>
            </Tooltip>
          )}
        </div>

        {/* Navigation Stack */}
        <div className="flex-1 flex flex-col justify-between py-4">
          <nav aria-label="Primary navigation" className="flex flex-col">
            {APP_DESTINATIONS.map((dest, idx) => {
              const isActive = idx === activeIdx;
              const readout = railReadouts[dest.id];
              const Glyph = dest.Glyph;

              const linkEl = (
                <Link
                  href={dest.href}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={collapsed ? `${dest.label} (${dest.shortcut})` : undefined}
                  className={cn(
                    "group relative flex h-11 w-full items-center transition-colors duration-[var(--d-press)] ease-[var(--ease-out)]",
                    collapsed ? "justify-center px-0" : "justify-between gap-3 px-4",
                    isActive
                      ? "bg-paper text-ink"
                      : "text-ink-2 hover:bg-paper/60 hover:text-ink",
                  )}
                >
                  {/* Single disciplined active indicator: 2px vertical gilt index bar */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute inset-y-2 left-0 w-[2px] transition-opacity duration-[var(--d-fast)] ease-[var(--ease-out)]",
                      isActive ? "bg-gilt-600 opacity-100" : "opacity-0",
                    )}
                  />

                  <span
                    className={cn(
                      "inline-flex items-center min-w-0",
                      collapsed ? "justify-center" : "gap-3",
                    )}
                  >
                    <Glyph
                      active={isActive}
                      className={cn(
                        "transition-colors duration-[var(--d-press)]",
                        isActive ? "text-ink" : "text-muted group-hover:text-ink",
                      )}
                    />
                    {!collapsed && (
                      <span
                        className={cn(
                          "text-[13.5px] leading-none truncate",
                          isActive ? "font-medium text-ink" : "font-normal",
                        )}
                      >
                        {dest.label}
                      </span>
                    )}
                  </span>

                  {!collapsed && readout && (
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums shrink-0",
                        isActive ? "text-ink font-medium" : "text-muted",
                      )}
                    >
                      {readout}
                    </span>
                  )}
                </Link>
              );

              return (
                <div key={dest.href} className="w-full">
                  <Tooltip
                    side="right"
                    disabled={!collapsed}
                    className="w-full"
                    content={
                      <span className="inline-flex items-center gap-2.5 font-mono text-[11px]">
                        <span>{dest.label}</span>
                        <kbd className="border border-bone/25 px-1 text-[10px]">
                          {dest.shortcut}
                        </kbd>
                      </span>
                    }
                  >
                    {linkEl}
                  </Tooltip>
                </div>
              );
            })}
          </nav>

          {/* Spacer */}
        </div>

        {/* Rail Footer: Command Palette + Demo Console + Expand Toggle (hairline, zero card bloat) */}
        <div className="shrink-0 border-t border-hairline py-2.5 px-2 space-y-1">
          {collapsed && (
            <Tooltip
              side="right"
              className="w-full"
              content={
                <span className="inline-flex items-center gap-2 font-mono text-[11px]">
                  <span>Expand rail</span>
                  <kbd className="border border-bone/25 px-1 text-[10px]">[</kbd>
                </span>
              }
            >
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-expanded={!collapsed}
                aria-controls="oriel-sidebar-rail"
                aria-label="Expand navigation rail"
                className="flex h-9 w-full items-center justify-center rounded-[var(--r-xs)] text-muted transition-colors duration-[var(--d-press)] ease-[var(--ease-out)] hover:bg-paper hover:text-ink cursor-pointer"
              >
                <RailToggleGlyph collapsed />
              </button>
            </Tooltip>
          )}
          <Tooltip
            side="right"
            disabled={!collapsed}
            className="w-full"
            content={
              <span className="inline-flex items-center gap-2 font-mono text-[11px]">
                <span>Command palette</span>
                <kbd className="border border-bone/25 px-1 text-[10px]">⌘K</kbd>
              </span>
            }
          >
            <button
              type="button"
              onClick={openPalette}
              aria-label="Open command palette"
              className={cn(
                "flex h-9 w-full items-center rounded-[var(--r-xs)] text-[12.5px] text-ink-2 transition-colors duration-[var(--d-press)] ease-[var(--ease-out)] hover:bg-paper hover:text-ink cursor-pointer",
                collapsed ? "justify-center px-0" : "justify-between px-2.5",
              )}
            >
              {collapsed ? (
                <kbd className="font-mono text-[11px] text-ink">⌘K</kbd>
              ) : (
                <>
                  <span>Command</span>
                  <kbd className="border border-hairline bg-paper px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    ⌘K
                  </kbd>
                </>
              )}
            </button>
          </Tooltip>

          <Tooltip
            side="right"
            disabled={!collapsed}
            className="w-full"
            content={
              <span className="inline-flex items-center gap-2 font-mono text-[11px]">
                <span>Demo console</span>
                {!isLiveMode && <span className="text-gilt-200">{activeBeat}</span>}
              </span>
            }
          >
            <button
              type="button"
              onClick={() => openConsole("story")}
              aria-label="Open Demo console"
              className={cn(
                "flex h-9 w-full items-center rounded-[var(--r-xs)] text-[12.5px] text-ink-2 transition-colors duration-[var(--d-press)] ease-[var(--ease-out)] hover:bg-paper hover:text-ink cursor-pointer",
                collapsed ? "justify-center px-0" : "justify-between px-2.5",
              )}
            >
              {collapsed ? (
                <ConsoleGlyph className="text-muted" />
              ) : (
                <>
                  <span>Demo console</span>
                  {!isLiveMode && (
                    <span className="font-mono text-[10.5px] text-muted tabular-nums">
                      {activeBeat}
                    </span>
                  )}
                </>
              )}
            </button>
          </Tooltip>
        </div>
      </aside>

      {/* MAIN WORKSPACE COLUMN (reflows edge to edge smoothly on collapse) */}
      <div className="flex-1 min-w-0 flex flex-col min-h-[100dvh]">
        {/* DESKTOP & TABLET TOP BAR (56px, hairline bottom border, 3 quiet clusters) */}
        <header className="hidden md:flex sticky top-0 z-20 h-[56px] w-full items-center justify-between gap-4 border-b border-hairline bg-paper/95 px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.09em] text-ink shrink-0">
              {activeDest.label}
            </span>
            <span aria-hidden="true" className="hidden lg:inline-block h-3.5 w-px bg-hairline shrink-0" />
            <span className="hidden lg:inline text-[13px] text-muted truncate">
              {activeDest.orienting}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openConsole("issuer")}
              title="Open simulated NAV feed in Demo Console"
              className="inline-flex h-8 items-center gap-2 rounded-[var(--r-xs)] border border-hairline bg-vellum px-3 font-mono text-[11.5px] text-ink tabular-nums transition-colors duration-[var(--d-press)] ease-[var(--ease-out)] hover:border-ink/50 cursor-pointer"
            >
              <span aria-hidden="true" className={cn("size-1.5 rounded-full", healthDotClass)} />
              <span className="text-muted">NAV</span>
              <span className="font-medium">{navText}</span>
            </button>

            {DATA_PROVENANCE.mode === "fixture" && (
              <Tooltip content={DATA_PROVENANCE.tooltipText} side="bottom">
                <span className="inline-flex h-8 items-center rounded-[var(--r-xs)] border border-hairline bg-sim-fill px-2.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-sim select-none">
                  {DATA_PROVENANCE.chipLabel}
                </span>
              </Tooltip>
            )}

            <AccountCapsule />
          </div>
        </header>

        {/* MOBILE TOP BAR (<768px) */}
        <header
          className="md:hidden sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-hairline bg-vellum px-4"
          style={{
            paddingTop: "max(10px, env(safe-area-inset-top))",
            paddingBottom: "10px",
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo href="/" size={20} optical="compact" tone="ink" wordmarkSize="sm" />
            {DATA_PROVENANCE.mode === "fixture" && (
              <span className="rounded-[var(--r-xs)] border border-hairline bg-sim-fill px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] text-sim">
                Demo data
              </span>
            )}
          </div>
          <AccountCapsule compact />
        </header>

        {/* WORKSPACE CANVAS */}
        <main
          id="vault-main"
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12"
        >
          {children}
        </main>
      </div>

      {/* MOBILE BOTTOM BAR (flush hairline architectural bar, safe-area aware, zero CTA collision) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-vellum"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid h-[56px] grid-cols-5">
          {APP_DESTINATIONS.map((dest, idx) => {
            const isActive = idx === activeIdx;
            const Glyph = dest.Glyph;
            return (
              <Link
                key={dest.href}
                href={dest.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-col items-center justify-center gap-1 px-0.5 font-mono text-[9px] uppercase tracking-[0.03em] transition-colors duration-[var(--d-press)]",
                  isActive ? "text-ink font-medium" : "text-muted",
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 inset-x-2.5 h-[2px] bg-gilt-600"
                  />
                )}
                <Glyph active={isActive} />
                <span className="max-w-full truncate">{dest.label}</span>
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
