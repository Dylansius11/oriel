"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "../brand/Logo";
import { OrielMark } from "../brand/OrielMark";
import { useReducedMotion } from "../motion/useReducedMotion";
import { Button } from "../ui/Button";
import { TestnetChip } from "../ui/Chip";
import { ArrowUpRightIcon, CloseIcon } from "../ui/Icons";

export interface NavItem {
  label: string;
  href: string;
}

export interface MobileMenuProps {
  open: boolean;
  onClose: () => void;
  items: ReadonlyArray<NavItem>;
}

/**
 * M-16: Full-screen basalt sheet clipping open from the menu button,
 * large Newsreader links staggered in, slowly rotating mark at 8% opacity behind.
 */
export function MobileMenu({ open, onClose, items }: MobileMenuProps) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          data-surface="basalt"
          initial={
            reduced
              ? { opacity: 0 }
              : { clipPath: "circle(0% at calc(100% - 34px) 30px)", opacity: 0.96 }
          }
          animate={
            reduced
              ? { opacity: 1 }
              : { clipPath: "circle(150% at calc(100% - 34px) 30px)", opacity: 1 }
          }
          exit={
            reduced
              ? { opacity: 0 }
              : { clipPath: "circle(0% at calc(100% - 34px) 30px)", opacity: 0.96 }
          }
          transition={
            reduced
              ? { duration: 0.2 }
              : { duration: 0.56, ease: [0.22, 1, 0.36, 1] }
          }
          className="fixed inset-0 z-50 flex flex-col justify-between bg-basalt text-bone pad-x py-5 overflow-hidden"
        >
          {/* Ambient rotating mark at 8% opacity */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 top-1/2 -translate-y-1/2 opacity-[0.08]"
          >
            <OrielMark size={420} tone="bone" animate="spin" />
          </div>

          <div className="relative z-10 flex items-center justify-between">
            <Logo tone="bone" markSize={28} animate="none" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation menu"
              className="flex size-11 items-center justify-center rounded-[var(--r-pill)] border border-bone/20 text-bone hover:border-gilt-200 cursor-pointer"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          <nav aria-label="Mobile primary" className="relative z-10 my-auto flex flex-col gap-3">
            {items.map((item, idx) => (
              <motion.div
                key={item.href}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  delay: reduced ? 0 : 0.14 + idx * 0.05,
                  duration: reduced ? 0.18 : 0.45,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <Link
                  href={item.href}
                  onClick={onClose}
                  className="font-display inline-flex items-baseline gap-3 text-[40px] font-light text-bone hover:text-gilt-200 transition-colors"
                >
                  <span className="font-roman text-[11px] tracking-[0.2em] text-gilt-400">
                    0{idx + 1}
                  </span>
                  <span>{item.label}</span>
                </Link>
              </motion.div>
            ))}

            <motion.div
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reduced ? 0 : 0.42, duration: 0.4 }}
              className="mt-6"
            >
              <Button variant="gilt" size="lg" href="/app" onClick={onClose} className="w-full">
                Launch app <ArrowUpRightIcon size={16} />
              </Button>
            </motion.div>
          </nav>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-t border-bone/12 pt-5">
            <TestnetChip surface="basalt" />
            <div className="flex items-center gap-5 text-[13px] text-bone/70">
              <Link href="/app/proof" onClick={onClose} className="hover:text-bone">
                Proof
              </Link>
              <a
                href="https://github.com"
                target="_blank"
                rel="noreferrer noopener"
                className="hover:text-bone"
              >
                GitHub
              </a>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
