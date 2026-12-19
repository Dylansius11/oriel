"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { Logo } from "../brand/Logo";
import { Magnetic } from "../motion/Magnetic";
import { useReducedMotion } from "../motion/useReducedMotion";
import { Button } from "../ui/Button";
import { TestnetChip } from "../ui/Chip";
import { MobileMenu, type NavItem } from "./MobileMenu";

const LANDING_NAV: ReadonlyArray<NavItem> = [
  { label: "Protocol", href: "#perspective" },
  { label: "How it works", href: "#lien-story" },
  { label: "Security", href: "#pillars" },
  { label: "Proof", href: "#proof" },
  { label: "Docs", href: "/app/proof" },
];

/**
 * M-14: Fixed full-width navbar. Transparent over hero, becomes frosted paper after 80px.
 * Hides on scroll down, returns on scroll up. Always visible on reduced motion.
 */
export function Navbar() {
  const reduced = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const lastYRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 80);

      if (!reduced && !menuOpen) {
        const delta = y - lastYRef.current;
        if (y > 140 && delta > 8) {
          setHidden(true);
        } else if (delta < -6 || y <= 80) {
          setHidden(false);
        }
      } else {
        setHidden(false);
      }

      lastYRef.current = y;
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [reduced, menuOpen]);

  return (
    <>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-40 h-[var(--nav-h)] transition-[transform,background-color,border-color,backdrop-filter] duration-300 ease-[var(--ease-out)]",
          scrolled
            ? "bg-paper/75 border-b border-hairline/90 backdrop-blur-[14px] backdrop-saturate-[1.2]"
            : "bg-transparent border-b border-transparent",
          hidden && !reduced ? "-translate-y-full" : "translate-y-0",
        )}
      >
        <div className="pad-x flex h-full w-full items-center justify-between gap-4">
          <Logo href="/" markSize={30} tone="ink" animate="hover-ripple" />

          <nav aria-label="Primary" className="hidden lg:flex items-center gap-8">
            {LANDING_NAV.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="text-[14px] text-ink-2 transition-colors duration-[var(--d-fast)] hover:text-ink"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:flex">
              <TestnetChip />
            </div>

            <div className="hidden sm:block">
              <Magnetic strength={8}>
                <Button href="/app" variant="primary" size="md">
                  Launch app
                </Button>
              </Magnetic>
            </div>

            <Button href="/app" variant="primary" size="sm" className="sm:hidden">
              Launch app
            </Button>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="flex size-11 flex-col items-center justify-center gap-1.5 rounded-[var(--r-pill)] border border-hairline bg-vellum/80 text-ink lg:hidden cursor-pointer"
            >
              <span
                className={cn(
                  "block h-[1.5px] w-4.5 bg-current transition-transform duration-200",
                  menuOpen && "translate-y-[3.75px] rotate-45",
                )}
              />
              <span
                className={cn(
                  "block h-[1.5px] w-4.5 bg-current transition-transform duration-200",
                  menuOpen && "-translate-y-[3.75px] -rotate-45",
                )}
              />
            </button>
          </div>
        </div>
      </header>

      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} items={LANDING_NAV} />
    </>
  );
}
