"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { ArtId, ArtManifest } from "../../lib/art-catalog";
import { DOCS_URL } from "../../lib/brand";
import { cn } from "../../lib/cn";
import { Logo } from "../brand/Logo";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ChevronDownIcon } from "../ui/Icons";
import { MobileMenu } from "./MobileMenu";

interface MegaRow {
  title: string;
  description: string;
  href: string;
  artId: ArtId;
  code: string;
}

const PROTOCOL_MEGA_ROWS: ReadonlyArray<MegaRow> = [
  {
    title: "Pledge in place",
    description: "Fund shares stay inside your own Oriel account; a lien refuses transfers until repaid.",
    href: "#perspective",
    artId: "A10",
    code: "LIENACTIVE #100",
  },
  {
    title: "Price by NAV",
    description: "Issuer-signed NAV with a 5% step limit and 72-hour staleness pause, never thin pools.",
    href: "#painted-cards",
    artId: "A11",
    code: "STEPTOOLARGE #401",
  },
  {
    title: "Atomic foreclosure",
    description: "One transaction clears debt to an allowlisted liquidator and returns unsold shares.",
    href: "#lien-story",
    artId: "A12",
    code: "BAD DEBT 0",
  },
  {
    title: "Autopilot",
    description: "Scoped rescue buffer armed at 87% LTV so overnight drops repay before foreclosure.",
    href: "/app?tab=autopilot",
    artId: "A09",
    code: "TIER 1 PREVIEW",
  },
];

interface NavItem {
  id: string;
  label: string;
  href?: string;
  external?: boolean;
  isMega?: boolean;
}

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { id: "protocol", label: "Protocol", isMega: true },
  { id: "proof", label: "Proof", href: "#proof" },
  { id: "issuers", label: "Issuers", href: "#pillars" },
  { id: "docs", label: "Docs", href: DOCS_URL, external: true },
];

/**
 * Subtle spring magnetic pull exclusively for the two navbar CTAs.
 * Compositor-only transform, fine-pointer only, zero Motion bundle weight,
 * stops its rAF loop the instant velocity settles.
 */
function MagneticCta({ children }: { children: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduced) return;

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let vx = 0;
    let vy = 0;
    let rafId = 0;
    let lastT = 0;

    const step = (now: number) => {
      const dt = Math.min(0.032, (now - lastT) / 1000);
      lastT = now;
      const k = 280;
      const d = 22;
      const ax = (tx - cx) * k - vx * d;
      const ay = (ty - cy) * k - vy * d;
      vx += ax * dt;
      vy += ay * dt;
      cx += vx * dt;
      cy += vy * dt;

      el.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;

      const settled =
        Math.abs(tx - cx) < 0.04 &&
        Math.abs(ty - cy) < 0.04 &&
        Math.abs(vx) < 0.04 &&
        Math.abs(vy) < 0.04;

      if (settled) {
        cx = tx;
        cy = ty;
        el.style.transform =
          tx === 0 && ty === 0 ? "" : `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
        rafId = 0;
      } else {
        rafId = window.requestAnimationFrame(step);
      }
    };

    const kick = () => {
      if (!rafId) {
        lastT = performance.now();
        rafId = window.requestAnimationFrame(step);
      }
    };

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const rx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const ry = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      tx = Math.max(-1, Math.min(1, rx)) * 5.5;
      ty = Math.max(-1, Math.min(1, ry)) * 3.5;
      kick();
    };

    const onLeave = () => {
      tx = 0;
      ty = 0;
      kick();
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={wrapRef} className="inline-flex will-change-transform">
      {children}
    </div>
  );
}

export interface NavbarProps {
  manifest?: ArtManifest;
}

export function Navbar({ manifest = {} }: NavbarProps) {
  const [compact, setCompact] = useState(false);
  const [hoveredCapsule, setHoveredCapsule] = useState(false);
  const [darkTheme, setDarkTheme] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const capsuleRef = useRef<HTMLDivElement | null>(null);
  const navListRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const protocolBtnRef = useRef<HTMLButtonElement | null>(null);
  const megaPanelRef = useRef<HTMLElement | null>(null);
  const lastYRef = useRef(0);

  // Real damped harmonic spring state for the shared sliding nav highlight
  const springRef = useRef({
    hasPos: false,
    x: 0,
    w: 0,
    o: 0,
    tx: 0,
    tw: 0,
    to: 0,
    vx: 0,
    vw: 0,
    vo: 0,
    rafId: 0,
    lastT: 0,
  });

  const isExpanded = !compact || hoveredCapsule || megaOpen;

  const runSpring = useCallback(() => {
    const s = springRef.current;
    if (s.rafId) return;
    s.lastT = performance.now();

    const step = (now: number) => {
      const pill = pillRef.current;
      if (!pill) {
        s.rafId = 0;
        return;
      }

      const dt = Math.min(0.032, Math.max(0.004, (now - s.lastT) / 1000));
      s.lastT = now;

      // Critically damped tactile spring: fast, fluid, zero overshoot flicker, 100% interruptible
      const kPos = 390;
      const dPos = 35;
      const kOp = 260;
      const dOp = 28;

      s.vx += ((s.tx - s.x) * kPos - s.vx * dPos) * dt;
      s.x += s.vx * dt;

      s.vw += ((s.tw - s.w) * kPos - s.vw * dPos) * dt;
      s.w += s.vw * dt;

      s.vo += ((s.to - s.o) * kOp - s.vo * dOp) * dt;
      s.o = Math.max(0, Math.min(1, s.o + s.vo * dt));

      pill.style.transform = `translate3d(${s.x.toFixed(2)}px, 0, 0) scaleX(${Math.max(0.01, s.w / 100).toFixed(4)})`;
      pill.style.opacity = s.o.toFixed(3);

      const settled =
        Math.abs(s.tx - s.x) < 0.08 &&
        Math.abs(s.tw - s.w) < 0.08 &&
        Math.abs(s.to - s.o) < 0.005 &&
        Math.abs(s.vx) < 0.08 &&
        Math.abs(s.vw) < 0.08;

      if (settled) {
        s.x = s.tx;
        s.w = s.tw;
        s.o = s.to;
        pill.style.transform = `translate3d(${s.x.toFixed(2)}px, 0, 0) scaleX(${Math.max(0.01, s.w / 100).toFixed(4)})`;
        pill.style.opacity = s.o.toFixed(3);
        s.rafId = 0;
      } else {
        s.rafId = window.requestAnimationFrame(step);
      }
    };

    s.rafId = window.requestAnimationFrame(step);
  }, []);

  const moveHighlightTo = useCallback(
    (target: HTMLElement | null) => {
      const list = navListRef.current;
      const s = springRef.current;
      if (!list || !target) {
        s.to = 0;
        runSpring();
        return;
      }

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const listRect = list.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const nextX = targetRect.left - listRect.left;
      const nextW = targetRect.width;

      // On very first hover entry, snap position so pill fades cleanly into place without flying from 0
      if (!s.hasPos || s.o < 0.04 || reduced) {
        s.hasPos = true;
        s.x = nextX;
        s.w = nextW;
        s.vx = 0;
        s.vw = 0;
      }
      s.tx = nextX;
      s.tw = nextW;
      s.to = 1;

      if (reduced && pillRef.current) {
        s.o = 1;
        pillRef.current.style.transform = `translate3d(${nextX.toFixed(2)}px, 0, 0) scaleX(${(nextW / 100).toFixed(4)})`;
        pillRef.current.style.opacity = "1";
        return;
      }
      runSpring();
    },
    [runSpring],
  );

  // Clean up spring rAF on unmount
  useEffect(() => {
    return () => {
      if (springRef.current.rafId) {
        window.cancelAnimationFrame(springRef.current.rafId);
      }
    };
  }, []);

  // Expand compacted capsule smoothly on hover or keyboard focus inside
  useEffect(() => {
    const el = capsuleRef.current;
    if (!el) return;
    const onEnter = () => setHoveredCapsule(true);
    const onLeave = () => setHoveredCapsule(false);
    const onFocusIn = () => setHoveredCapsule(true);
    const onFocusOut = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node)) setHoveredCapsule(false);
    };
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    return () => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Scroll direction compacting + dark-section inversion probe
  useEffect(() => {
    let rafId = 0;

    const evaluate = () => {
      rafId = 0;
      const y = window.scrollY;
      const pastHero = y > window.innerHeight * 0.72;
      const delta = y - lastYRef.current;

      if (!pastHero) {
        setCompact(false);
      } else if (delta > 6) {
        setCompact(true);
        setMegaOpen(false);
      } else if (delta < -6) {
        setCompact(false);
      }
      lastYRef.current = y;

      const mainEl = document.getElementById("main-content");
      const mainCoversTop = mainEl ? mainEl.getBoundingClientRect().bottom > 48 : false;
      const darkEls = document.querySelectorAll<HTMLElement>('[data-nav-theme="dark"]');
      let overDark = false;
      for (const el of darkEls) {
        if (el.tagName === "FOOTER" && mainCoversTop) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 48 && rect.bottom >= 24) {
          overDark = true;
          break;
        }
      }
      setDarkTheme(overDark);
    };

    const onScroll = () => {
      if (rafId === 0) rafId = window.requestAnimationFrame(evaluate);
    };

    evaluate();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    // Re-evaluate immediately when pinned sections (e.g. S3 oxblood beat) toggle data-nav-theme
    const observer = new MutationObserver(onScroll);
    const mainEl = document.getElementById("main-content");
    if (mainEl) {
      observer.observe(mainEl, { attributes: true, subtree: true, attributeFilter: ["data-nav-theme"] });
    }

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Escape & outside click close for Mega Panel
  useEffect(() => {
    if (!megaOpen) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMegaOpen(false);
        protocolBtnRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        megaPanelRef.current?.contains(target) ||
        protocolBtnRef.current?.contains(target)
      ) {
        return;
      }
      setMegaOpen(false);
    };

    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [megaOpen]);

  const handleMegaKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const links = Array.from(
      megaPanelRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [],
    );
    if (!links.length) return;
    e.preventDefault();
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next =
      e.key === "ArrowDown"
        ? (current + 1) % links.length
        : (current - 1 + links.length) % links.length;
    links[next]?.focus();
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-[65] focus:rounded-[var(--r-pill)] focus:bg-ink focus:px-4 focus:py-2 focus:font-mono focus:text-[11px] focus:uppercase focus:tracking-[0.08em] focus:text-bone"
      >
        Skip to content
      </a>

      <header
        data-surface={darkTheme ? "basalt" : undefined}
        className="pointer-events-none fixed inset-x-0 top-4 z-40 flex flex-col items-center px-3 sm:px-5"
      >
        {/* Floating centered capsule: continuous smooth morph between expanded and compact */}
        <div
          ref={capsuleRef}
          className={cn(
            "pointer-events-auto relative flex h-14 items-center justify-between rounded-[var(--r-pill)] border px-2.5 sm:px-3.5",
            "transition-[background-color,border-color,color,box-shadow,gap] duration-350 ease-[var(--ease-out-expo)]",
            darkTheme
              ? "capsule-surface-dark bg-basalt/88 border-bone/16 text-bone shadow-[var(--shadow-basalt)]"
              : "capsule-surface bg-paper/88 border-hairline text-ink shadow-[var(--shadow-capsule)]",
            "backdrop-blur-[10px]",
            isExpanded ? "w-full max-w-[920px] gap-2 sm:gap-3" : "w-full max-w-[920px] lg:w-auto lg:gap-4",
          )}
        >
          {/* Left: compact 12-dot mark + Oriel in Gambetta 500 */}
          <div className="pl-1.5 pr-1 shrink-0">
            <Logo
              href="/"
              size={24}
              optical="compact"
              tone={darkTheme ? "bone" : "ink"}
              wordmarkSize="md"
            />
          </div>

          {/* Desktop center links: continuous grid-template-columns morph + real spring sliding highlight */}
          <div
            aria-hidden={!isExpanded}
            className="hidden lg:grid transition-[grid-template-columns,opacity] duration-350 ease-[var(--ease-out-expo)]"
            style={{
              gridTemplateColumns: isExpanded ? "1fr" : "0fr",
              opacity: isExpanded ? 1 : 0,
              pointerEvents: isExpanded ? "auto" : "none",
            }}
          >
            <div className="overflow-hidden">
              <nav
                ref={navListRef}
                aria-label="Primary"
                onMouseLeave={() => moveHighlightTo(null)}
                className="relative flex items-center gap-0.5 py-0.5"
              >
                {/* Single shared GPU-composited spring highlight pill (base width 100px scaled via scaleX) */}
                <span
                  ref={pillRef}
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute top-0.5 bottom-0.5 left-0 w-[100px] origin-left rounded-[var(--r-pill)] will-change-transform",
                    darkTheme ? "bg-bone/14" : "bg-ink/[0.08]",
                  )}
                  style={{ opacity: 0, transform: "translate3d(0,0,0) scaleX(0.01)" }}
                />

                {NAV_ITEMS.map((item) => {
                  const linkClass = cn(
                    "relative z-10 inline-flex h-9 items-center gap-1 rounded-[var(--r-pill)] px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] whitespace-nowrap transition-colors duration-150",
                    darkTheme ? "text-bone/84 hover:text-bone" : "text-ink-2 hover:text-ink",
                  );

                  if (item.isMega) {
                    return (
                      <button
                        key={item.id}
                        ref={protocolBtnRef}
                        type="button"
                        tabIndex={isExpanded ? 0 : -1}
                        aria-expanded={megaOpen}
                        aria-controls="oriel-protocol-mega"
                        onClick={() => setMegaOpen((o) => !o)}
                        onMouseEnter={(e) => moveHighlightTo(e.currentTarget)}
                        onFocus={(e) => moveHighlightTo(e.currentTarget)}
                        className={cn(
                          linkClass,
                          "cursor-pointer",
                          megaOpen && (darkTheme ? "text-bone" : "text-ink"),
                        )}
                      >
                        <span>{item.label}</span>
                        <ChevronDownIcon
                          size={12}
                          className={cn(
                            "transition-transform duration-250 ease-[var(--ease-out)]",
                            megaOpen && "rotate-180",
                          )}
                        />
                      </button>
                    );
                  }

                  if (item.external && item.href) {
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        tabIndex={isExpanded ? 0 : -1}
                        target="_blank"
                        rel="noreferrer noopener"
                        onMouseEnter={(e) => moveHighlightTo(e.currentTarget)}
                        onFocus={(e) => moveHighlightTo(e.currentTarget)}
                        className={linkClass}
                      >
                        {item.label}
                      </a>
                    );
                  }

                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      tabIndex={isExpanded ? 0 : -1}
                      onMouseEnter={(e) => moveHighlightTo(e.currentTarget)}
                      onFocus={(e) => moveHighlightTo(e.currentTarget)}
                      className={linkClass}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>
            </div>
          </div>

          {/* Right actions (desktop): magnetic feel strictly on the two CTAs */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <div
              className="grid transition-[grid-template-columns,opacity] duration-350 ease-[var(--ease-out-expo)]"
              style={{
                gridTemplateColumns: isExpanded ? "1fr" : "0fr",
                opacity: isExpanded ? 1 : 0,
                pointerEvents: isExpanded ? "auto" : "none",
              }}
            >
              <div className="overflow-hidden p-0.5 -m-0.5">
                <MagneticCta>
                  <Button
                    variant={darkTheme ? "inverted-secondary" : "secondary"}
                    size="sm"
                    href="/app/proof"
                    tabIndex={isExpanded ? 0 : -1}
                  >
                    Read the proof
                  </Button>
                </MagneticCta>
              </div>
            </div>
            <MagneticCta>
              <Button
                variant={darkTheme ? "inverted" : "primary"}
                size="sm"
                href="/app"
              >
                Launch app
              </Button>
            </MagneticCta>
          </div>

          {/* Mobile & tablet actions: compact mark + Menu + Launch */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-label="Open navigation menu"
              className={cn(
                "inline-flex min-h-10 items-center justify-center rounded-[var(--r-pill)] border px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] active:scale-[0.97] cursor-pointer transition-colors duration-150",
                darkTheme
                  ? "border-bone/25 text-bone hover:border-bone"
                  : "border-hairline text-ink hover:border-ink",
              )}
            >
              Menu
            </button>
            <Button
              variant={darkTheme ? "inverted" : "primary"}
              size="sm"
              href="/app"
              className="min-h-10 px-3.5"
            >
              Launch
            </Button>
          </div>
        </div>

        {/* Protocol Mega Panel: smooth height (0fr <-> 1fr) + opacity + slight y + staggered rows */}
        <div
          className="grid w-full max-w-[780px] transition-[grid-template-rows,opacity,transform] duration-280 ease-[var(--ease-out-expo)] will-change-transform"
          style={{
            gridTemplateRows: megaOpen ? "1fr" : "0fr",
            opacity: megaOpen ? 1 : 0,
            transform: megaOpen ? "translate3d(0, 0, 0)" : "translate3d(0, -8px, 0)",
            pointerEvents: megaOpen ? "auto" : "none",
          }}
        >
          <div className="overflow-hidden">
            <section
              ref={megaPanelRef}
              id="oriel-protocol-mega"
              aria-label="Protocol mechanisms"
              aria-hidden={!megaOpen}
              onKeyDown={handleMegaKeyDown}
              className={cn(
                "mt-2.5 w-full border p-3 shadow-[var(--shadow-overlay)]",
                darkTheme
                  ? "bg-basalt border-bone/16 text-bone"
                  : "bg-vellum border-hairline text-ink",
              )}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {PROTOCOL_MEGA_ROWS.map((row, idx) => {
                  const isInternalRoute = row.href.startsWith("/");
                  const staggerStyle = {
                    opacity: megaOpen ? 1 : 0,
                    transform: megaOpen ? "translate3d(0, 0, 0)" : "translate3d(0, 8px, 0)",
                    transition: `opacity 240ms var(--ease-out) ${megaOpen ? idx * 42 : 0}ms, transform 280ms var(--ease-out) ${megaOpen ? idx * 42 : 0}ms, background-color 150ms ease`,
                  };

                  const content = (
                    <>
                      <div
                        className={cn(
                          "relative size-14 shrink-0 overflow-hidden border",
                          darkTheme ? "bg-basalt-2 border-bone/14" : "bg-paper-2 border-hairline",
                        )}
                      >
                        <Art
                          id={row.artId}
                          manifest={manifest}
                          fill
                          sizes="64px"
                          imageClassName="object-contain p-1.5 transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-105"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-serif text-[19px] font-normal leading-tight">
                            {row.title}
                          </span>
                          <ArrowRightIcon
                            size={14}
                            className="shrink-0 opacity-50 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-100"
                          />
                        </div>
                        <p
                          className={cn(
                            "mt-1 text-[13px] leading-[1.4]",
                            darkTheme ? "text-bone/70" : "text-ink-2",
                          )}
                        >
                          {row.description}
                        </p>
                        <span
                          className={cn(
                            "mt-1.5 inline-block font-mono text-[10px] uppercase tracking-[0.09em]",
                            darkTheme ? "text-gilt-200" : "text-muted",
                          )}
                        >
                          {row.code}
                        </span>
                      </div>
                    </>
                  );

                  const itemClass = cn(
                    "group flex items-start gap-3.5 p-3 focus-visible:outline-2",
                    darkTheme ? "hover:bg-bone/[0.06]" : "hover:bg-paper-2/70",
                  );

                  if (isInternalRoute) {
                    return (
                      <Link
                        key={row.title}
                        href={row.href}
                        prefetch={false}
                        tabIndex={megaOpen ? 0 : -1}
                        onClick={() => setMegaOpen(false)}
                        className={itemClass}
                        style={staggerStyle}
                      >
                        {content}
                      </Link>
                    );
                  }

                  return (
                    <a
                      key={row.title}
                      href={row.href}
                      tabIndex={megaOpen ? 0 : -1}
                      onClick={() => setMegaOpen(false)}
                      className={itemClass}
                      style={staggerStyle}
                    >
                      {content}
                    </a>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </header>

      <MobileMenu
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        manifest={manifest}
      />
    </>
  );
}
