"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from "motion/react";
import { useEffect, useRef } from "react";
import type { ArtManifest } from "../../lib/art-catalog";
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

export interface ConnectModalProps {
  manifest: ArtManifest;
}

/**
 * Wallet-Neutral Connect Modal (LD-15):
 * - All Stellar wallets are equal (every owner action is an ordinary signTransaction of owner_call).
 * - Preserves kit-reported wallet names and order (no CAP-71 gating or brand bias).
 * - Keeps wrong-network detection (Stellar Testnet), connecting, rejected, locked, not-installed, connected.
 * - Focus trap, Escape dismissal, and trigger focus restoration.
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
              <m.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={closeModal}
                aria-hidden="true"
                className="fixed inset-0 bg-basalt/55"
              />

              <m.div
                ref={dialogRef}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 w-full sm:max-w-[740px] max-h-[90dvh] overflow-y-auto oriel-scroll"
                style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
              >
                <RegistrationFrame
                  surface="vellum"
                  padded={false}
                  className="grid grid-cols-1 sm:grid-cols-12 overflow-hidden shadow-[var(--shadow-overlay)]"
                >
                  {/* Left pane (desktop/tablet) */}
                  <div className="hidden sm:flex sm:col-span-5 relative flex-col justify-between overflow-hidden border-r border-hairline bg-paper p-7">
                    <GuillocheRosette
                      size={320}
                      tone="ink"
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.075]"
                    />

                    <div className="relative z-10">
                      <span className="font-mono-label text-muted">Self-custody signing</span>
                    </div>

                    <div className="relative z-10 my-6 flex items-center justify-center">
                      <div className="w-[172px]">
                        <Art id="A10" manifest={manifest} sizes="172px" />
                      </div>
                    </div>

                    <div className="relative z-10 space-y-1.5 border-t border-hairline pt-4">
                      <p className="font-display text-[28px] leading-[1.06] text-ink">
                        Your keys. Your account.
                      </p>
                      <p className="text-[13px] leading-relaxed text-ink-2">
                        Standard Stellar transaction signing. Private keys stay in your wallet.
                      </p>
                    </div>
                  </div>

                  {/* Right pane */}
                  <div className="sm:col-span-7 flex flex-col justify-between p-5 sm:p-7">
                    <div>
                      <div className="flex items-start justify-between gap-4 pb-4 border-b border-hairline">
                        <div>
                          <span className="font-mono-label text-muted">Stellar wallet</span>
                          <h2
                            id="oriel-connect-title"
                            className="mt-1 font-display text-[26px] sm:text-[30px] leading-tight text-ink"
                          >
                            Connect to Oriel
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={closeModal}
                          aria-label="Close wallet dialog"
                          className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--r-xs)] border border-hairline text-ink hover:border-ink cursor-pointer"
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>

                      <div aria-live="polite" className="sr-only">
                        {modalState === "connecting"
                          ? "Waiting for wallet approval."
                          : modalState === "wrong-network"
                            ? "Wrong network detected. Switch to Stellar Testnet."
                            : modalState === "connected"
                              ? "Wallet connected."
                              : errorMessage ?? ""}
                      </div>

                      {/* Wrong network state (one of the three permitted places for "Testnet") */}
                      {modalState === "wrong-network" && (
                        <div className="mt-5 border border-oxblood/45 bg-danger-fill/55 p-4 space-y-3">
                          <WaxSeal label="Wrong network" tone="oxblood" size="sm" />
                          <p className="text-[13.5px] leading-relaxed text-ink">
                            Oriel runs on <strong>Stellar Testnet</strong>. Switch your wallet
                            network to Testnet, then re-check.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button variant="primary" size="sm" onClick={() => void recheckNetwork()}>
                              Re-check network
                            </Button>
                            <Button variant="secondary" size="sm" onClick={connectFixtureDemo}>
                              Demo session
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
                        <div className="mt-5 border border-ochre-text/40 bg-warn-fill/55 p-4 space-y-2.5">
                          <WaxSeal
                            label={
                              modalState === "locked"
                                ? "Wallet locked"
                                : modalState === "not-installed"
                                  ? "Wallet not found"
                                  : "Request cancelled"
                            }
                            tone="ochre"
                            size="sm"
                          />
                          <p className="text-[13.5px] leading-relaxed text-ink">
                            {errorMessage ??
                              (modalState === "locked"
                                ? "Unlock your Stellar wallet extension, then try again."
                                : modalState === "not-installed"
                                  ? "Install a Stellar wallet extension to connect."
                                  : "Connection was declined in the wallet. Nothing was signed.")}
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            {wallets[0] && modalState !== "not-installed" && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => void connectWallet(wallets[0].id)}
                              >
                                Try again
                              </Button>
                            )}
                            <Button variant="secondary" size="sm" onClick={connectFixtureDemo}>
                              Demo session
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Wallet list: all wallets equal, kit-reported names & order */}
                      {modalState !== "connected" && (
                        <div className="mt-5 divide-y divide-hairline border-y border-hairline">
                          {wallets.map((w) => {
                            const isBusy = modalState === "connecting" && connectingId === w.id;
                            const installHref = INSTALL_URLS[w.id.toLowerCase()];

                            return (
                              <div
                                key={w.id}
                                className="flex items-center justify-between gap-4 py-3.5"
                              >
                                <div className="min-w-0">
                                  <span className="block font-serif text-[19px] leading-tight text-ink">
                                    {w.name}
                                  </span>
                                  <span className="mt-0.5 block font-mono text-[10.5px] uppercase tracking-[0.07em] text-muted">
                                    {w.installed ? "Detected" : "Browser wallet"}
                                  </span>
                                </div>

                                <div className="shrink-0">
                                  {w.installed || isBusy ? (
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      loading={isBusy}
                                      onClick={() => void connectWallet(w.id)}
                                    >
                                      Connect
                                    </Button>
                                  ) : installHref ? (
                                    <div className="flex items-center gap-2">
                                      <Button
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => void connectWallet(w.id)}
                                      >
                                        Connect
                                      </Button>
                                      <a
                                        href={installHref}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                        aria-label={`Install ${w.name}`}
                                        className="inline-flex size-8 items-center justify-center rounded-[var(--r-xs)] border border-hairline text-muted hover:border-ink hover:text-ink"
                                      >
                                        <ArrowUpRightIcon size={13} />
                                      </a>
                                    </div>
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

                    {modalState !== "connected" && (
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-hairline">
                        <span className="text-[12.5px] text-muted">No wallet installed?</span>
                        <Button
                          variant="tertiary"
                          size="sm"
                          onClick={() => {
                            connectFixtureDemo();
                            closeModal();
                          }}
                        >
                          Open demo session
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
