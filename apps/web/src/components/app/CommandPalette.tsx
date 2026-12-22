"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { useAppSession } from "../../lib/data/app-state";
import type { FixtureBeatId } from "../../lib/data/client";
import { useWallet } from "../../lib/data/wallet-context";
import { txExplorerUrl } from "../../lib/explorer";
import { shortenAddress } from "../../lib/format";
import { RegistrationFrame } from "../engraving";
import { ArrowRightIcon, ArrowUpRightIcon, CloseIcon } from "../ui/Icons";
import { useToast } from "../ui/Toast";

interface PaletteItem {
  id: string;
  group: "Navigate" | "Actions" | "Demo Beats" | "Receipts";
  label: string;
  hint?: string;
  keywords: string;
  external?: boolean;
  run: () => void;
}

function fuzzyMatch(query: string, target: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const t = target.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

/**
 * In-house Command Palette (Cmd+K / Ctrl+K, revamp-v2 section 7.1).
 * Zero open/close delay (keyboard-triggered high-frequency tool), fuzzy match,
 * recent items, full arrow/Enter/Escape keyboard path and focus restoration.
 */
export function CommandPalette() {
  const router = useRouter();
  const {
    paletteOpen,
    closePalette,
    setActiveBeat,
    openConsole,
    recentCommands,
    recordCommand,
  } = useAppSession();
  const { session, derivedOrielAddress, openModal, disconnectWallet } = useWallet();
  const { push } = useToast();

  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const items = useMemo<ReadonlyArray<PaletteItem>>(() => {
    const jumpBeat = (beat: FixtureBeatId, title: string) => {
      setActiveBeat(beat);
      router.push("/app");
      push({ title: `Demo snapshot: ${beat}`, description: title, tone: "info" });
    };

    const list: PaletteItem[] = [
      {
        id: "nav-vault",
        group: "Navigate",
        label: "Go to Vault",
        hint: "/app",
        keywords: "vault account loan position home",
        run: () => router.push("/app"),
      },
      {
        id: "nav-borrow",
        group: "Navigate",
        label: "Borrow USDC",
        hint: "/app/borrow",
        keywords: "borrow credit draw loan usdc",
        run: () => router.push("/app/borrow"),
      },
      {
        id: "nav-earn",
        group: "Navigate",
        label: "Earn (Lending pool)",
        hint: "/app/earn",
        keywords: "earn lend pool supply usdc apr kink",
        run: () => router.push("/app/earn"),
      },
      {
        id: "nav-pay",
        group: "Navigate",
        label: "Pay (your Route)",
        hint: "/app/pay",
        keywords: "pay route auto-repay payee limit sweep",
        run: () => router.push("/app/pay"),
      },
      {
        id: "nav-protect",
        group: "Navigate",
        label: "Protect (auto repay and Guardian)",
        hint: "/app/protect",
        keywords: "protect autopilot rescue guardian delay safety",
        run: () => router.push("/app/protect"),
      },
      {
        id: "nav-proof",
        group: "Navigate",
        label: "Proof ledger & receipts",
        hint: "/app/proof",
        keywords: "proof receipts contracts audit verify stellar touchstone clawback refusals zenex",
        run: () => router.push("/app/proof"),
      },
      {
        id: "nav-landing",
        group: "Navigate",
        label: "Return to Oriel exhibition",
        hint: "/",
        keywords: "landing home marketing story",
        run: () => router.push("/"),
      },
      {
        id: "act-wallet",
        group: "Actions",
        label: session ? "Disconnect wallet" : "Connect Stellar wallet",
        hint: session ? shortenAddress(session.owner, 5, 4) : "Stellar wallet",
        keywords: "connect disconnect wallet varial freighter xbull albedo lobstr keys",
        run: () => {
          if (session) void disconnectWallet();
          else openModal();
        },
      },
      {
        id: "act-console-story",
        group: "Actions",
        label: "Open Demo Console (Story stepper)",
        hint: "12 beats",
        keywords: "demo console operator story beats stepper",
        run: () => openConsole("story"),
      },
      {
        id: "act-console-issuer",
        group: "Actions",
        label: "Open Demo Console (Issuer NAV)",
        hint: "Simulated",
        keywords: "issuer nav mark down override 401 steptoolarge",
        run: () => openConsole("issuer"),
      },
      {
        id: "act-console-keeper",
        group: "Actions",
        label: "Open Demo Console (Keeper watchlist)",
        hint: "Simulated",
        keywords: "keeper liquidator foreclose watchlist",
        run: () => openConsole("keeper"),
      },
      {
        id: "act-repay",
        group: "Actions",
        label: "Repay open loan",
        hint: "Vault",
        keywords: "repay close debt release lien",
        run: () => router.push("/app?action=repay"),
      },
    ];

    if (derivedOrielAddress) {
      list.push({
        id: "act-copy-oriel",
        group: "Actions",
        label: "Copy Oriel account address",
        hint: shortenAddress(derivedOrielAddress, 6, 4),
        keywords: "copy address account oriel contract",
        run: () => {
          void navigator.clipboard.writeText(derivedOrielAddress);
          push({
            title: "Oriel account copied",
            description: shortenAddress(derivedOrielAddress, 8, 6),
            tone: "info",
          });
        },
      });
    }

    list.push(
      {
        id: "beat-b04",
        group: "Demo Beats",
        label: "Beat B04: Borrowed 1,000,000 USDC (LTV 83.54%)",
        hint: "Active",
        keywords: "beat b04 active borrowed 83.54",
        run: () => jumpBeat("B04", "Loan #1 active at 83.54% LTV"),
      },
      {
        id: "beat-b06",
        group: "Demo Beats",
        label: "Beat B06: NAV marked to 0.9550 (LTV 87.47%)",
        hint: "At risk",
        keywords: "beat b06 at risk warning 87.47 0.9550",
        run: () => jumpBeat("B06", "NAV 0.9550, health crossed 87% warning"),
      },
      {
        id: "beat-b08",
        group: "Demo Beats",
        label: "Beat B08: NAV override to 0.9000 (LTV 92.82%)",
        hint: "Foreclosable",
        keywords: "beat b08 foreclosable 92.82 override 0.9000",
        run: () => jumpBeat("B08", "NAV 0.9000 override, LTV 92.82% foreclosable"),
      },
      {
        id: "beat-b09",
        group: "Demo Beats",
        label: "Beat B09: Atomic foreclosure (40,177.45 ORSH returned)",
        hint: "Settled",
        keywords: "beat b09 foreclosed settled bad debt 0 returned",
        run: () => jumpBeat("B09", "Debt settled with 0 bad debt; surplus returned"),
      },
      {
        id: "rcpt-b05",
        group: "Receipts",
        label: "Receipt B05: LienActive #100 refusal on Stellar Expert",
        hint: "Ledger 6316891",
        keywords: "receipt b05 lienactive 100 refused explorer",
        external: true,
        run: () =>
          window.open(
            txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"),
            "_blank",
            "noopener,noreferrer",
          ),
      },
      {
        id: "rcpt-b09",
        group: "Receipts",
        label: "Receipt B09: v0.3 Foreclosure settlement on Stellar Expert",
        hint: "Ledger 6349333",
        keywords: "receipt b09 foreclosure explorer 6349333 v0.3",
        external: true,
        run: () =>
          window.open(
            txExplorerUrl("3508016194ec37b24138d544f24975d918ae1e86d9f5a1382b2bd3f17813f736"),
            "_blank",
            "noopener,noreferrer",
          ),
      },
    );

    return list;
  }, [
    derivedOrielAddress,
    disconnectWallet,
    openConsole,
    openModal,
    push,
    router,
    session,
    setActiveBeat,
  ]);

  const filtered = useMemo(() => {
    const matching = items.filter((item) =>
      fuzzyMatch(query, `${item.label} ${item.hint ?? ""} ${item.keywords}`),
    );
    if (query.trim() === "" && recentCommands.length > 0) {
      const recentItems = recentCommands
        .map((id) => matching.find((m) => m.id === id))
        .filter((x): x is PaletteItem => Boolean(x));
      const rest = matching.filter((m) => !recentCommands.includes(m.id));
      return [...recentItems, ...rest];
    }
    return matching;
  }, [items, query, recentCommands]);

  useEffect(() => {
    if (paletteOpen) {
      prevFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setSelectedIdx(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
      const onWindowKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closePalette();
        }
      };
      window.addEventListener("keydown", onWindowKey);
      return () => window.removeEventListener("keydown", onWindowKey);
    }
    if (prevFocusRef.current) {
      prevFocusRef.current.focus();
      prevFocusRef.current = null;
    }
  }, [paletteOpen, closePalette]);

  if (!paletteOpen) return null;

  const execute = (item: PaletteItem) => {
    recordCommand(item.id);
    closePalette();
    item.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter" && filtered[selectedIdx]) {
      e.preventDefault();
      execute(filtered[selectedIdx]);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]"
    >
      {/* Dimming scrim */}
      <button
        type="button"
        aria-label="Close command palette"
        tabIndex={-1}
        onClick={closePalette}
        className="fixed inset-0 bg-basalt/45 cursor-default"
      />

      {/* Palette frame */}
      <div className="relative z-10 w-full max-w-[580px]">
        <RegistrationFrame
          surface="vellum"
          padded={false}
          className="overflow-hidden shadow-[var(--shadow-overlay)]"
        >
          {/* Search line */}
          <div className="flex items-center gap-3 border-b border-hairline px-4 py-3.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.09em] text-gilt-600">
              CMD
            </span>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIdx(0);
              }}
              placeholder="Jump to Vault, Borrow, a demo beat, or receipt..."
              aria-label="Search commands"
              className="w-full bg-transparent text-[15px] text-ink placeholder:text-muted/75 focus:outline-none"
            />
            <button
              type="button"
              onClick={closePalette}
              aria-label="Close palette"
              className="inline-flex size-8 items-center justify-center rounded-[var(--r-xs)] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
            >
              <CloseIcon size={14} />
            </button>
          </div>

          {/* Results list */}
          <div
            role="listbox"
            aria-label="Available commands"
            className="max-h-[52vh] overflow-y-auto py-2 oriel-scroll"
          >
            {filtered.length === 0 ? (
              <p className="px-4 py-8 text-center font-mono text-[12px] text-muted">
                No commands match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = idx === selectedIdx;
                const isRecent = query.trim() === "" && recentCommands.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => execute(item)}
                    className={cn(
                      "flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors cursor-pointer",
                      isSelected ? "bg-ink text-bone" : "text-ink hover:bg-paper-2/70",
                    )}
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">
                        {item.label}
                      </span>
                      <span
                        className={cn(
                          "block font-mono text-[10px] uppercase tracking-[0.08em]",
                          isSelected ? "text-bone/65" : "text-muted",
                        )}
                      >
                        {isRecent ? `Recent . ${item.group}` : item.group}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.hint && (
                        <span
                          className={cn(
                            "font-mono text-[11px] tabular-nums",
                            isSelected ? "text-gilt-200" : "text-muted",
                          )}
                        >
                          {item.hint}
                        </span>
                      )}
                      {item.external ? (
                        <ArrowUpRightIcon size={13} />
                      ) : (
                        <ArrowRightIcon size={13} />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer keyboard guide */}
          <div className="flex items-center justify-between border-t border-hairline bg-paper/75 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
            <span>Arrows navigate . Enter runs</span>
            <span>Esc closes</span>
          </div>
        </RegistrationFrame>
      </div>
    </div>
  );
}
