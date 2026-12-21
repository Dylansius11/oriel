"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import { useWallet } from "../../lib/data/wallet-context";
import { accountExplorerUrl, contractExplorerUrl } from "../../lib/explorer";
import { shortenAddress } from "../../lib/format";
import { RegistrationFrame } from "../engraving";
import { Button } from "../ui/Button";
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, CopyIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

/**
 * Deterministic engraved geometric identicon derived from a Stellar address.
 */
function AddressIdenticon({ address, size = 20 }: { address: string; size?: number }) {
  let hash = 2166136261;
  for (let i = 0; i < address.length; i++) {
    hash ^= address.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: Array<{ x: number; y: number; gilt: boolean }> = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 2; col++) {
      const bit = (hash >>> (row * 2 + col)) & 1;
      if (bit === 1) {
        const gilt = ((hash >>> (row + col + 8)) & 3) === 0;
        cells.push({ x: col, y: row, gilt });
        if (col === 0) {
          cells.push({ x: 2, y: row, gilt });
        }
      }
    }
  }

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="shrink-0 rounded-[var(--r-xs)] border border-hairline bg-paper-2"
    >
      {cells.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={5 + c.x * 5}
          y={5 + c.y * 5}
          width="4"
          height="4"
          fill={c.gilt ? "var(--gilt-600)" : "var(--ink)"}
        />
      ))}
    </svg>
  );
}

export interface AccountCapsuleProps {
  compact?: boolean;
}

export function AccountCapsule({ compact = false }: AccountCapsuleProps) {
  const { session, derivedOrielAddress, networkGuard, openModal, disconnectWallet } = useWallet();
  const { openConsole } = useAppSession();
  const { push } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedField, setCopiedField] = useState<"wallet" | "oriel" | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [menuOpen]);

  const copyAddr = async (addr: string, kind: "wallet" | "oriel") => {
    try {
      await navigator.clipboard.writeText(addr);
      setCopiedField(kind);
      push({
        title: kind === "wallet" ? "Wallet address copied" : "Oriel account copied",
        description: shortenAddress(addr, 8, 6),
        tone: "info",
      });
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  if (!session) {
    return (
      <Button
        variant="primary"
        size="sm"
        onClick={openModal}
        className={cn(compact ? "min-h-8 px-3" : "min-h-8 px-3.5")}
      >
        Connect
      </Button>
    );
  }

  const wrongNet = networkGuard.kind === "mismatch";

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        onClick={() => setMenuOpen((o) => !o)}
        className={cn(
          "inline-flex min-h-8 items-center gap-2 rounded-[var(--r-xs)] border px-2 py-1 font-mono text-[11px] font-medium tracking-[0.04em] text-ink transition-colors duration-[var(--d-press)] ease-[var(--ease-out)] cursor-pointer active:scale-[0.98]",
          wrongNet
            ? "border-oxblood/50 bg-danger-fill text-oxblood"
            : "border-hairline bg-vellum hover:border-ink/50",
        )}
      >
        <AddressIdenticon address={session.owner} size={20} />
        <span className="tabular-nums">
          {shortenAddress(session.owner, compact ? 4 : 5, 4)}
        </span>
        <ChevronDownIcon
          size={12}
          className={cn("text-muted transition-transform duration-150", menuOpen && "rotate-180")}
        />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 top-[calc(100%+10px)] z-50 w-[280px] origin-top-right"
        >
          <RegistrationFrame
            surface="vellum"
            padded={false}
            className="overflow-hidden shadow-[var(--shadow-overlay)]"
          >
            {/* Network status (one of the three permitted places per revamp-v2 section 8) */}
            <div className="flex items-center justify-between gap-2 border-b border-hairline bg-paper/70 px-4 py-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                Network
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em]",
                  wrongNet ? "text-oxblood" : "text-ok",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("size-1.5 rounded-full", wrongNet ? "bg-oxblood" : "bg-ok")}
                />
                <span>{wrongNet ? "Wrong network" : "Stellar Testnet"}</span>
              </span>
            </div>

            {/* Addresses */}
            <div className="divide-y divide-hairline">
              <button
                type="button"
                role="menuitem"
                onClick={() => void copyAddr(session.owner, "wallet")}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-paper-2/65 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                    Signer wallet
                  </span>
                  <span className="mt-0.5 block font-mono text-[12px] text-ink tabular-nums">
                    {shortenAddress(session.owner, 7, 5)}
                  </span>
                </div>
                {copiedField === "wallet" ? (
                  <CheckIcon size={14} className="text-ok shrink-0" />
                ) : (
                  <CopyIcon size={14} className="text-muted shrink-0" />
                )}
              </button>

              {derivedOrielAddress && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void copyAddr(derivedOrielAddress, "oriel")}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-paper-2/65 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.09em] text-muted">
                      Oriel account
                    </span>
                    <span className="mt-0.5 block font-mono text-[12px] text-ink tabular-nums">
                      {shortenAddress(derivedOrielAddress, 7, 5)}
                    </span>
                  </div>
                  {copiedField === "oriel" ? (
                    <CheckIcon size={14} className="text-ok shrink-0" />
                  ) : (
                    <CopyIcon size={14} className="text-muted shrink-0" />
                  )}
                </button>
              )}
            </div>

            {/* Actions */}
            <div className="border-t border-hairline p-1.5 space-y-0.5">
              <a
                role="menuitem"
                href={
                  derivedOrielAddress
                    ? contractExplorerUrl(derivedOrielAddress)
                    : accountExplorerUrl(session.owner)
                }
                target="_blank"
                rel="noreferrer noopener"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center justify-between px-3 py-2 text-[13px] text-ink-2 transition-colors hover:bg-paper-2/70 hover:text-ink"
              >
                <span>View on Stellar Expert</span>
                <ArrowUpRightIcon size={13} />
              </a>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  openConsole("story");
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] text-ink-2 transition-colors hover:bg-paper-2/70 hover:text-ink cursor-pointer"
              >
                <span>Open Demo Console</span>
                <span className="font-mono text-[10px] uppercase text-muted">Operators</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void disconnectWallet();
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] text-oxblood transition-colors hover:bg-danger-fill/60 cursor-pointer"
              >
                <span>Disconnect wallet</span>
              </button>
            </div>
          </RegistrationFrame>
        </div>
      )}
    </div>
  );
}
