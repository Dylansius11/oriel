"use client";

import { AnimatePresence, motion } from "motion/react";
import { createContext, type ReactNode, useCallback, useContext, useState } from "react";
import { cn } from "../../lib/cn";
import { CheckIcon, CloseIcon, OctagonAlertIcon, TriangleAlertIcon } from "./Icons";

export type ToastTone = "ok" | "warn" | "danger" | "info";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  push: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 4600);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-[min(380px,calc(100vw-32px))] flex-col gap-2.5"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
              className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-[var(--r-md)] border p-3.5 shadow-[var(--shadow-float)]",
                "bg-vellum border-hairline text-ink",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[var(--r-xs)]",
                  item.tone === "ok" && "bg-ok-fill text-ok",
                  item.tone === "warn" && "bg-warn-fill text-warn",
                  item.tone === "danger" && "bg-danger-fill text-danger",
                  item.tone === "info" && "bg-paper-2 text-ink-2",
                )}
              >
                {item.tone === "ok" && <CheckIcon size={14} />}
                {item.tone === "warn" && <TriangleAlertIcon size={14} />}
                {item.tone === "danger" && <OctagonAlertIcon size={14} />}
                {item.tone === "info" && <span className="size-1.5 rounded-full bg-current" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium leading-snug text-ink">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{item.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="flex size-7 shrink-0 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
              >
                <CloseIcon size={14} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      push: () => {},
    };
  }
  return ctx;
}
