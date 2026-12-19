"use client";

import { useState } from "react";
import { cn } from "../../lib/cn";
import { shortenAddress } from "../../lib/format";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "./Icons";
import { useToast } from "./Toast";

export interface AddressPillProps {
  address: string;
  label?: string;
  explorerHref?: string;
  head?: number;
  tail?: number;
  className?: string;
}

export function AddressPill({
  address,
  label,
  explorerHref,
  head = 6,
  tail = 4,
  className,
}: AddressPillProps) {
  const [copied, setCopied] = useState(false);
  const { push } = useToast();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      push({ title: "Copied to clipboard", description: shortenAddress(address, 8, 6), tone: "ok" });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      push({ title: "Copy unavailable", tone: "warn" });
    }
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--r-xs)] border border-hairline bg-paper px-2.5 py-1 font-ledger text-[12px] text-ink-2",
        className,
      )}
    >
      {label && <span className="text-muted mr-0.5">{label}</span>}
      <span title={address} className="text-ink">
        {shortenAddress(address, head, tail)}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${label ?? "address"}`}
        className="ml-0.5 inline-flex size-6 items-center justify-center rounded-[4px] text-muted hover:bg-paper-2 hover:text-ink cursor-pointer"
      >
        {copied ? <CheckIcon size={13} className="text-ok" /> : <CopyIcon size={13} />}
      </button>
      {explorerHref && (
        <a
          href={explorerHref}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={`Open ${label ?? "address"} on Stellar Expert`}
          className="inline-flex size-6 items-center justify-center rounded-[4px] text-muted hover:bg-paper-2 hover:text-cobalt"
        >
          <ExternalLinkIcon size={13} />
        </a>
      )}
    </span>
  );
}
