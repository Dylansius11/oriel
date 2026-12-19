"use client";

import { useWallet } from "../../lib/data/wallet-context";
import { shortenAddress } from "../../lib/format";
import { Button } from "../ui/Button";
import { WalletIcon } from "../ui/Icons";

export function WalletPill({ compact = false }: { compact?: boolean }) {
  const { session, networkGuard, openSheet } = useWallet();

  if (!session) {
    return (
      <Button
        variant="primary"
        size={compact ? "sm" : "md"}
        onClick={openSheet}
        className={compact ? "shrink-0" : "w-full justify-center"}
      >
        <WalletIcon size={15} />
        <span>{compact ? "Connect" : "Connect wallet"}</span>
      </Button>
    );
  }

  const wrongNet = networkGuard.kind === "mismatch";

  return (
    <button
      type="button"
      onClick={openSheet}
      className="inline-flex min-h-10 items-center gap-2 rounded-[var(--r-pill)] border border-hairline bg-vellum px-3.5 py-1.5 text-[12px] font-ledger text-ink transition-colors hover:border-ink cursor-pointer"
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${wrongNet ? "bg-warn" : "bg-ok"}`}
      />
      <span>{shortenAddress(session.owner, 5, 4)}</span>
    </button>
  );
}
