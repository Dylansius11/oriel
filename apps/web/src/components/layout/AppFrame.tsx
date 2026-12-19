"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import type { ArtId, ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { DATA_PROVENANCE } from "../../lib/data/client";
import { ConnectSheet } from "../app/ConnectSheet";
import { WalletPill } from "../app/WalletPill";
import { Logo } from "../brand/Logo";
import { OrielMark } from "../brand/OrielMark";
import { Art } from "../ui/Art";
import { TestnetChip } from "../ui/Chip";
import {
  ActivityIcon,
  CoinsIcon,
  FileCheckIcon,
  LandmarkIcon,
  LockIcon,
  MoreGridIcon,
  ShieldIcon,
  SlidersIcon,
  TerminalIcon,
  WalletIcon,
} from "../ui/Icons";
import { Sheet } from "../ui/Sheet";
import { SimulatedBadge } from "../ui/SimulatedBadge";

export interface AppNavLink {
  href: string;
  label: string;
  shortLabel: string;
  icon: (props: { size?: number }) => ReactNode;
  primaryMobile?: boolean;
}

export const APP_NAV_LINKS: ReadonlyArray<AppNavLink> = [
  { href: "/app", label: "Account", shortLabel: "Account", icon: WalletIcon, primaryMobile: true },
  { href: "/app/borrow", label: "Borrow", shortLabel: "Borrow", icon: CoinsIcon, primaryMobile: true },
  { href: "/app/loan", label: "Loan", shortLabel: "Loan", icon: LockIcon, primaryMobile: true },
  { href: "/app/earn", label: "Earn", shortLabel: "Earn", icon: LandmarkIcon, primaryMobile: true },
  { href: "/app/autopilot", label: "Autopilot", shortLabel: "Autopilot", icon: ShieldIcon },
  { href: "/app/keeper", label: "Keeper", shortLabel: "Keeper", icon: ActivityIcon },
  { href: "/app/issuer", label: "Issuer", shortLabel: "Issuer", icon: SlidersIcon },
  { href: "/app/proof", label: "Proof", shortLabel: "Proof", icon: FileCheckIcon },
];

const ROUTE_TITLES: Record<string, { title: string; eyebrow: string; plate: ArtId }> = {
  "/app": { title: "Account", eyebrow: "SC-01 · Self-custody vault", plate: "A17" },
  "/app/borrow": { title: "Borrow", eyebrow: "SC-02 · Draw USDC", plate: "A07" },
  "/app/loan": { title: "Loan detail", eyebrow: "SC-03 · Health & lock proofs", plate: "A06" },
  "/app/autopilot": { title: "Autopilot", eyebrow: "SC-04 · Tier 1 rescue & carry", plate: "A17" },
  "/app/earn": { title: "Earn", eyebrow: "SC-05 · Lending pool", plate: "A07" },
  "/app/keeper": { title: "Keeper", eyebrow: "SC-06 · Atomic foreclosure", plate: "A06" },
  "/app/issuer": { title: "Issuer console", eyebrow: "SC-07 · Simulated issuer", plate: "A17" },
  "/app/proof": { title: "Proof", eyebrow: "SC-08 · On-chain receipts", plate: "A07" },
};

export interface AppFrameProps {
  manifest: ArtManifest;
  children: ReactNode;
}

export function AppFrame({ manifest, children }: AppFrameProps) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const meta = ROUTE_TITLES[pathname] ?? {
    title: "Account",
    eyebrow: "SC-01 · Self-custody vault",
    plate: "A17" as ArtId,
  };
  const secondaryLinks = APP_NAV_LINKS.filter((item) => !item.primaryMobile);
  const mobilePrimary = APP_NAV_LINKS.filter((item) => item.primaryMobile);

  return (
    <div className="min-h-[100dvh] w-full bg-paper text-ink flex flex-col md:flex-row">
      {/* Desktop (1024px+): 248px left rail. Tablet (768px-1023px): 72px icon rail */}
      <aside
        aria-label="Application navigation"
        className="hidden md:flex md:w-[72px] lg:w-[248px] shrink-0 flex-col justify-between border-r border-hairline bg-vellum sticky top-0 h-[100dvh] z-30"
      >
        <div className="flex flex-col">
          {/* Brand top */}
          <div className="flex h-[72px] items-center justify-center lg:justify-start border-b border-hairline px-3 lg:px-6">
            <div className="hidden lg:block">
              <Logo href="/" markSize={26} tone="ink" animate="hover-ripple" />
            </div>
            <Link
              href="/"
              aria-label="Oriel home"
              className="flex lg:hidden items-center justify-center rounded-[var(--r-xs)]"
            >
              <OrielMark size={28} tone="ink" animate="hover-ripple" />
            </Link>
          </div>

          {/* Nav items */}
          <nav className="flex flex-col gap-1 p-2.5 lg:p-4">
            {APP_NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 items-center justify-center lg:justify-start gap-3 rounded-[var(--r-sm)] px-2.5 lg:px-3.5 text-[14px] transition-colors",
                    active
                      ? "bg-ink text-bone font-medium"
                      : "text-ink-2 hover:bg-paper-2/80 hover:text-ink",
                  )}
                >
                  <Icon size={17} />
                  <span className="hidden lg:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Rail footer: network chip + wallet pill */}
        <div className="border-t border-hairline p-2.5 lg:p-4 space-y-3">
          <div className="hidden lg:flex items-center justify-between gap-2">
            <TestnetChip />
            <span className="font-ledger text-[10px] text-muted">Proto 30</span>
          </div>
          <div className="hidden lg:block">
            <WalletPill />
          </div>
          <div className="flex lg:hidden justify-center">
            <WalletPill compact />
          </div>
        </div>
      </aside>

      {/* Main fluid area to right edge (no boxed container) */}
      <div className="flex min-w-0 flex-1 flex-col pb-[76px] md:pb-0">
        {/* Mandatory fixture ribbon (UX rule 4 & 5) */}
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-sim/25 bg-sim-fill/65 px-4 py-1.5 text-[12px] text-sim lg:px-8"
        >
          <div className="flex items-center gap-2 font-medium">
            <SimulatedBadge label={DATA_PROVENANCE.ribbonLabel} />
            <span className="hidden sm:inline text-ink-2 font-normal">
              {DATA_PROVENANCE.sourceNote}
            </span>
          </div>
          <Link
            href="/app/proof"
            className="font-ledger text-[11px] text-cobalt hover:underline inline-flex items-center gap-1"
          >
            <TerminalIcon size={12} /> Inspect testnet receipts
          </Link>
        </div>

        {/* Mobile top bar (<768px) */}
        <header className="sticky top-0 z-30 flex h-[60px] items-center justify-between gap-3 border-b border-hairline bg-paper/90 px-4 backdrop-blur-md md:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/" aria-label="Oriel home" className="shrink-0">
              <OrielMark size={24} tone="ink" />
            </Link>
            <span className="truncate font-editorial text-[20px] font-light text-ink">
              {meta.title}
            </span>
          </div>
          <WalletPill compact />
        </header>

        {/* Quiet painted header plate (120px tall desktop, hidden under 768px per app.md) */}
        <div className="hidden md:block relative h-[120px] w-full overflow-hidden border-b border-hairline">
          <Art
            id={meta.plate}
            manifest={manifest}
            fill
            sizes="100vw"
            imageClassName="object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-paper/95 via-paper/78 to-paper/35"
          />
          <div className="relative z-10 flex h-full items-center justify-between px-6 lg:px-10">
            <div>
              <p className="font-roman text-[10px] tracking-[0.22em] text-gilt-600">
                {meta.eyebrow}
              </p>
              <h1 className="mt-1 font-display text-[36px] font-light text-ink leading-none">
                {meta.title}
              </h1>
            </div>
            <div className="hidden xl:flex items-center gap-2 rounded-[var(--r-pill)] border border-hairline bg-vellum/88 px-3.5 py-1.5 font-ledger text-[11px] text-ink-2 backdrop-blur-sm">
              <span>Stellar Testnet</span>
              <span aria-hidden="true">·</span>
              <span>ORSH / USDC</span>
            </div>
          </div>
        </div>

        {/* Route content: fluid to right edge */}
        <main id="main-content" className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>

      {/* Mobile bottom tab bar (<768px): 5 items, 64px tall, safe-area aware */}
      <nav
        aria-label="Mobile app navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-[64px] items-stretch border-t border-hairline bg-vellum/96 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {mobilePrimary.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                active ? "text-ink" : "text-muted",
              )}
            >
              <Icon size={18} />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="More app routes"
          className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted cursor-pointer"
        >
          <MoreGridIcon size={18} />
          <span>More</span>
        </button>
      </nav>

      {/* Secondary mobile routes sheet */}
      <Sheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More surfaces"
        subtitle="Operator, autopilot and verification views"
      >
        <div className="space-y-2">
          {secondaryLinks.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex min-h-12 items-center gap-3 rounded-[var(--r-sm)] border px-4 py-3 text-[15px]",
                  active
                    ? "border-ink bg-ink text-bone font-medium"
                    : "border-hairline bg-paper text-ink",
                )}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </Sheet>

      <ConnectSheet />
    </div>
  );
}
