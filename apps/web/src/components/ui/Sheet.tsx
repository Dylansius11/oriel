"use client";

import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { type ReactNode, useEffect } from "react";
import { cn } from "../../lib/cn";
import { useReducedMotion } from "../motion/useReducedMotion";
import { CloseIcon } from "./Icons";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerExtra?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Accessible Sheet: right-side 440px drawer on desktop, 88% height drag-to-close bottom sheet on mobile.
 * Uses Motion spring (stiffness 260, damping 30) and Escape dismissal.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  children,
  className,
}: SheetProps) {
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

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 420) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch"
        >
          {/* Scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.12 : 0.22 }}
            onClick={onClose}
            className="fixed inset-0 bg-basalt/45 backdrop-blur-[3px]"
          />

          {/* Desktop right drawer */}
          <motion.div
            initial={reduced ? { opacity: 0 } : { x: "100%" }}
            animate={reduced ? { opacity: 1 } : { x: 0 }}
            exit={reduced ? { opacity: 0 } : { x: "100%" }}
            transition={
              reduced ? { duration: 0.15 } : { type: "spring", stiffness: 260, damping: 30 }
            }
            className={cn(
              "relative z-10 hidden sm:flex h-full w-full max-w-[440px] flex-col border-l border-hairline bg-vellum text-ink shadow-[var(--shadow-float)]",
              className,
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-hairline px-6 py-5">
              <div>
                {headerExtra}
                <h2 className="font-editorial text-[26px] font-light leading-tight text-ink">
                  {title}
                </h2>
                {subtitle && <p className="mt-1 text-[14px] text-ink-2">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-hairline text-ink hover:border-ink cursor-pointer"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
          </motion.div>

          {/* Mobile bottom sheet (88% height, drag handle) */}
          <motion.div
            drag={reduced ? false : "y"}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={handleDragEnd}
            initial={reduced ? { opacity: 0 } : { y: "100%" }}
            animate={reduced ? { opacity: 1 } : { y: 0 }}
            exit={reduced ? { opacity: 0 } : { y: "100%" }}
            transition={
              reduced ? { duration: 0.15 } : { type: "spring", stiffness: 260, damping: 30 }
            }
            className={cn(
              "relative z-10 flex sm:hidden h-[88dvh] w-full flex-col rounded-t-[24px] border-t border-hairline bg-vellum text-ink shadow-[var(--shadow-float)]",
              className,
            )}
          >
            <div className="flex justify-center pt-3 pb-1">
              <span aria-hidden="true" className="h-1 w-10 rounded-full bg-hairline" />
            </div>

            <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
              <div>
                {headerExtra}
                <h2 className="font-editorial text-[24px] font-light leading-tight text-ink">
                  {title}
                </h2>
                {subtitle && <p className="mt-1 text-[13px] text-ink-2">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-hairline text-ink cursor-pointer"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 pb-8">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
