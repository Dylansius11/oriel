"use client";

import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { cn } from "../../lib/cn";
import { RegistrationFrame, WaxSeal } from "../engraving";
import { ArrowUpRightIcon, CloseIcon } from "./Icons";

export type ToastTone = "ok" | "warn" | "danger" | "info";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  serial?: string;
  href?: string;
  hrefLabel?: string;
}

interface ToastContextValue {
  push: (toast: Omit<ToastItem, "id">) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/**
 * Receipt-slip toast (revamp-v2 section 7.9):
 * Prints smoothly downward from beneath the floating top capsule using a clip-path reveal,
 * styled with registration ticks, serial stamp, wax seal and explorer link.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 6000);
  }, []);

  return (
    <ToastContext.Provider value={{ push, dismiss }}>
      {children}
      <section
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 top-[82px] z-[65] flex flex-col items-center gap-2.5 px-4"
      >
        {items.map((item) => {
          const sealTone =
            item.tone === "danger"
              ? "oxblood"
              : item.tone === "warn"
                ? "ochre"
                : item.tone === "ok"
                  ? "ok"
                  : "ink";
          const sealLabel =
            item.tone === "danger"
              ? "Refused"
              : item.tone === "warn"
                ? "Notice"
                : item.tone === "ok"
                  ? "Confirmed"
                  : "Receipt";

          return (
            <div
              key={item.id}
              className="pointer-events-auto w-full max-w-[420px] animate-receipt-print"
            >
              <RegistrationFrame
                surface="vellum"
                padded={false}
                className={cn(
                  "px-4 py-3.5 shadow-[var(--shadow-overlay)]",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <WaxSeal label={sealLabel} tone={sealTone} size="sm" />
                      {item.serial && (
                        <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted tabular-nums">
                          {item.serial}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 font-serif text-[18px] leading-snug text-ink">
                      {item.title}
                    </p>
                    {item.description && (
                      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                        {item.description}
                      </p>
                    )}
                    {item.href && (
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink underline underline-offset-4 hover:text-gilt-600"
                      >
                        <span>{item.hrefLabel ?? "View on explorer"}</span>
                        <ArrowUpRightIcon size={12} />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismiss(item.id)}
                    aria-label="Dismiss notification"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--r-pill)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
                  >
                    <CloseIcon size={14} />
                  </button>
                </div>
              </RegistrationFrame>
            </div>
          );
        })}
      </section>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside ToastProvider");
  }
  return ctx;
}
