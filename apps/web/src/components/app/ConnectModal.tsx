"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react";
import { useEffect, useRef } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
import { cn } from "../../lib/cn";
import { useWallet } from "../../lib/data/wallet-context";
import { shortenAddress } from "../../lib/format";
import { GuillocheRosette, RegistrationFrame, WaxSeal } from "../engraving";
import { Art } from "../ui/Art";
import { Button } from "../ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon, CloseIcon } from "../ui/Icons";

const INSTALL_URLS: Record<string, string> = {
  varial: "https://www.freighter.app/",
  freighter: "https://www.freighter.app/",
  xbull: "https://xbull.app/",
  albedo: "https://albedo.link/",
  lobstr: "https://lobstr.co/",
};

function walletDisplayName(id: string, rawName: string): string {
  if (id === "varial") return "Freighter";
  return rawName;
}

export interface ConnectModalProps {
  manifest: ArtManifest;
}

/**
 * Connect Modal (revamp-v2 section 7.8):
 * - Desktop & tablet (>=640px): centered 760px two-pane modal (left: gilded Roman key A10
 *   in guilloche frame + "Your keys. Your account."; right: D-15 wallet list & all states).
 * - Mobile (<640px): same content rendered as a thumb-reachable bottom sheet.
 * - Supports ?connect=idle|connecting|rejected|locked|not-installed|wrong-network|connected
 */
export function ConnectModal({ manifest }: ConnectModalProps) {
  const {
    wallets,
    modalOpen,
    modalState,
    connectingId,
    errorMessage,
    session,
    derivedOrielAddress,
    closeModal,
    connectWallet,
    connectFixtureDemo,
    recheckNetwork,
  } = useWallet();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Focus trap, body scroll lock, Escape dismissal, and trigger focus restoration
  useEffect(() => {
    if (!modalOpen) {
      if (prevFocusRef.current) {
        prevFocusRef.current.focus();
        prevFocusRef.current = null;
      }
      return;
    }

    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusFirst = () => {
      const first = dialogRef.current?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex="0"]',
      );
      first?.focus();
    };
    window.requestAnimationFrame(focusFirst);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]',
          ),
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [modalOpen, closeModal]);

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {modalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="oriel-connect-title"
              className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-5"
            >
          {/* Dimming scrim */}
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeModal}
            aria-hidden="true"
            className="fixed inset-0 bg-basalt/55"
          />

          {/* Centered 760px two-pane modal on desktop/tablet; bottom sheet on mobile (<640px) */}
          <m.div
            ref={dialogRef}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: "spring", duration: 0.34, bounce: 0 }}
            className="relative z-10 w-full sm:max-w-[760px] max-h-[90dvh] overflow-y-auto oriel-scroll"
            style={{
              paddingBottom: "env(safe-area-inset-bottom)",
            }}
          >
            <RegistrationFrame
              surface="vellum"
              padded={false}
              className="grid grid-cols-1 sm:grid-cols-12 overflow-hidden shadow-[var(--shadow-overlay)]"
            >
              {/* Mobile drag-handle indicator */}
              <div className="sm:hidden flex justify-center pt-3 pb-1 bg-vellum">
                <span aria-hidden="true" className="h-1 w-10 rounded-full bg-hairline" />
              </div>

              {/* Left pane (desktop/tablet): Gilded key A10 inside guilloche frame */}
              <div className="hidden sm:flex sm:col-span-5 relative flex-col justify-between overflow-hidden border-r border-hairline bg-paper p-7">
                <GuillocheRosette
                  size={340}
                  tone="ink"
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.09]"
                />

                <div className="relative z-10">
                  <span className="font-mono-label text-muted">CAP-71 DELEGATED AUTH</span>
                </div>

                <div className="relative z-10 my-6 flex items-center justify-center">
                  <div className="w-[180px]">
                    <Art id="A10" manifest={manifest} sizes="180px" />
                  </div>
                </div>

                <div className="relative z-10 space-y-2 border-t border-hairline pt-4">
                  <p className="font-display text-[30px] leading-[1.04] text-ink">
                    Your keys. Your account.
                  </p>
                  <p className="text-[14px] leading-relaxed text-ink-2">
                    Your wallet signs authorizations. Oriel never holds private keys or custody.
                  </p>
                </div>
              </div>

              {/* Right pane: Wallet list + full state machine */}
              <div className="sm:col-span-7 flex flex-col justify-between p-5 sm:p-7">
                <div>
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-hairline">
                    <div>
                      <span className="font-mono-label text-muted">STELLAR WALLET</span>
                      <h2
                        id="oriel-connect-title"
                        className="mt-1 font-display text-[28px] sm:text-[32px] leading-tight text-ink"
                      >
                        Connect to Oriel
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={closeModal}
                      aria-label="Close wallet dialog"
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-hairline text-ink hover:border-ink cursor-pointer"
                    >
                      <CloseIcon size={15} />
                    </button>
                  </div>

                  {/* State banners: wrong-network, connected, locked, rejected, not-installed */}
                  {modalState === "wrong-network" && (
                    <div className="mt-5 border border-oxblood/40 bg-danger-fill/60 p-4 space-y-3">
                      <WaxSeal label="Wrong network" tone="oxblood" size="sm" />
                      <p className="text-[14px] leading-relaxed text-ink">
                        Oriel runs exclusively on <strong>Stellar Testnet</strong>. Open Freighter
                        settings, switch the network selector to Testnet, then re-check below.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="primary" size="sm" onClick={() => void recheckNetwork()}>
                          Re-check network
                        </Button>
                        <Button variant="secondary" size="sm" onClick={connectFixtureDemo}>
                          Use demo session
                        </Button>
                      </div>
                    </div>
                  )}

                  {modalState === "connected" && session && (
                    <div className="mt-5 border border-ok/35 bg-ok-fill/45 p-4 space-y-4">
                      <WaxSeal label="Connected" tone="ok" size="sm" />
                      <div className="space-y-2 font-mono text-[12px] tabular-nums">
                        <div className="flex justify-between gap-3">
                          <span className="text-muted">Wallet</span>
                          <span className="text-ink font-medium">
                            {shortenAddress(session.owner, 7, 5)}
                          </span>
                        </div>
                        {derivedOrielAddress && (
                          <div className="flex justify-between gap-3">
                            <span className="text-muted">Oriel account</span>
                            <span className="text-ink font-medium">
                              {shortenAddress(derivedOrielAddress, 7, 5)}
                            </span>
                          </div>
                        )}
                      </div>
                      <Button variant="primary" size="md" onClick={closeModal} className="w-full">
                        Continue to Vault
                        <ArrowRightIcon size={13} />
                      </Button>
                    </div>
                  )}

                  {(modalState === "rejected" ||
                    modalState === "locked" ||
                    modalState === "not-installed") && (
                    <div className="mt-5 border border-ochre-text/35 bg-warn-fill/55 p-4 space-y-2.5">
                      <WaxSeal
                        label={
                          modalState === "locked"
                            ? "Wallet locked"
                            : modalState === "not-installed"
                              ? "Not installed"
                              : "Request cancelled"
                        }
                        tone="ochre"
                        size="sm"
                      />
                      <p className="text-[14px] leading-relaxed text-ink">
                        {errorMessage ??
                          (modalState === "locked"
                            ? "Unlock your wallet extension, then try connecting again."
                            : modalState === "not-installed"
                              ? "Install Freighter to authorize Oriel smart-account actions."
                              : "Connection was declined in the wallet popup. Nothing was signed.")}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {modalState === "not-installed" ? (
                          <Button
                            variant="primary"
                            size="sm"
                            href={INSTALL_URLS.varial}
                            external
                          >
                            Install Freighter
                            <ArrowUpRightIcon size={12} />
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void connectWallet("varial")}
                          >
                            Retry Freighter
                          </Button>
                        )}
                        <Button variant="secondary" size="sm" onClick={connectFixtureDemo}>
                          Preview demo session
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Wallet list (D-15 honest capability tags) */}
                  {modalState !== "connected" && (
                    <div className="mt-5 divide-y divide-hairline border-y border-hairline">
                      {wallets.map((w) => {
                        const displayName = walletDisplayName(w.id, w.name);
                        const isBusy = modalState === "connecting" && connectingId === w.id;
                        const installHref = INSTALL_URLS[w.id.toLowerCase()];

                        return (
                          <div
                            key={w.id}
                            className={cn(
                              "flex items-center justify-between gap-4 py-3.5",
                              w.canSignAuthEntry && "bg-paper/45 -mx-2 px-2",
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-serif text-[20px] leading-none text-ink">
                                  {displayName}
                                </span>
                                {w.canSignAuthEntry && (
                                  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ok">
                                    Signs Oriel actions
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-[13px] leading-snug text-ink-2">
                                {w.canSignAuthEntry
                                  ? "Recommended. Supports CAP-71 auth entries for loans and liens."
                                  : "Connect and view balances. Cannot sign Oriel authorizations yet."}
                              </p>
                            </div>

                            <div className="shrink-0">
                              {w.installed || isBusy ? (
                                <Button
                                  variant={w.canSignAuthEntry ? "primary" : "secondary"}
                                  size="sm"
                                  loading={isBusy}
                                  onClick={() => void connectWallet(w.id)}
                                >
                                  Connect
                                </Button>
                              ) : installHref ? (
                                <Button variant="secondary" size="sm" href={installHref} external>
                                  Install
                                  <ArrowUpRightIcon size={12} />
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void connectWallet(w.id)}
                                >
                                  Connect
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Footer: fixture demo bypass for judges without an extension */}
                {modalState !== "connected" && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-hairline">
                    <span className="text-[13px] text-muted">
                      Reviewing without Freighter?
                    </span>
                    <Button
                      variant="tertiary"
                      size="sm"
                      onClick={() => {
                        connectFixtureDemo();
                        closeModal();
                      }}
                    >
                      Open Alice&rsquo;s demo session
                      <ArrowRightIcon size={13} />
                    </Button>
                  </div>
                )}
              </div>
            </RegistrationFrame>
          </m.div>
        </div>
      )}
        </AnimatePresence>
      </MotionConfig>
    </LazyMotion>
  );
}
