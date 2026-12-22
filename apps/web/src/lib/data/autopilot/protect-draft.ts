"use client";

import { useEffect, useState } from "react";

const BORROW_DRAFT_KEY = "oriel_borrow_draft_v2";
const BORROW_DRAFT_EVENT = "oriel:borrow-draft-updated";

export interface BorrowDraftSnapshot {
  /** Oriel account the person typed this amount for. */
  account: string;
  /** Exact user-entered draw string (e.g. "89775" or "75000.50") */
  drawInput: string;
  /** Raw 7-decimal pledged share count at the time of entry */
  pledgeSharesRaw: string;
  /** Raw 7-decimal total debt including 0.25% origination fee */
  totalDebtRaw: string;
}

export type BorrowDraftWrite =
  | { action: "keep" }
  | { action: "clear" }
  | { action: "save"; draft: BorrowDraftSnapshot };

/**
 * Only an amount the person typed, for a live account, is ever stored. The 75% default is
 * never stored, so it keeps following collateral and pool cash.
 */
export function resolveDraftWrite(input: {
  account: string | null;
  typedInput: string | null;
  parsedDraw: bigint;
  sharesRaw: bigint;
  totalDebtRaw: bigint;
}): BorrowDraftWrite {
  const { account, typedInput, parsedDraw, sharesRaw, totalDebtRaw } = input;
  if (!account || typedInput === null) return { action: "keep" };
  if (parsedDraw <= 0n) return { action: "clear" };
  if (sharesRaw <= 0n) return { action: "keep" };
  return {
    action: "save",
    draft: {
      account,
      drawInput: typedInput,
      pledgeSharesRaw: sharesRaw.toString(),
      totalDebtRaw: totalDebtRaw.toString(),
    },
  };
}

/** A draft typed for another account (or with no live account) does not exist. */
export function draftForAccount(
  draft: BorrowDraftSnapshot | null,
  account: string | null,
): BorrowDraftSnapshot | null {
  return draft && account && draft.account === account ? draft : null;
}

/**
 * The amount to put back into Borrow for `account`, or null. Restores at most once per
 * account and never over what the person has typed for that account.
 */
export function resolveDraftRestore(input: {
  draft: BorrowDraftSnapshot | null;
  account: string | null;
  restored: ReadonlySet<string>;
  typedFor: string | null;
}): string | null {
  const { draft, account, restored, typedFor } = input;
  if (!account || restored.has(account) || typedFor === account) return null;
  return draftForAccount(draft, account)?.drawInput ?? null;
}

export function readBorrowDraft(): BorrowDraftSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(BORROW_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BorrowDraftSnapshot>;
    if (
      typeof parsed.account !== "string" ||
      typeof parsed.drawInput !== "string" ||
      typeof parsed.pledgeSharesRaw !== "string" ||
      typeof parsed.totalDebtRaw !== "string"
    ) {
      return null;
    }
    return {
      account: parsed.account,
      drawInput: parsed.drawInput,
      pledgeSharesRaw: parsed.pledgeSharesRaw,
      totalDebtRaw: parsed.totalDebtRaw,
    };
  } catch {
    return null;
  }
}

export function writeBorrowDraft(draft: BorrowDraftSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(BORROW_DRAFT_KEY, JSON.stringify(draft));
    window.dispatchEvent(new Event(BORROW_DRAFT_EVENT));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function clearBorrowDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(BORROW_DRAFT_KEY);
    window.dispatchEvent(new Event(BORROW_DRAFT_EVENT));
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Subscribes to the Borrow draft of one account so Vault's Protect simulator can project
 * from the amount being entered in Borrow when no loan is open yet.
 */
export function useBorrowDraft(account: string | null): BorrowDraftSnapshot | null {
  const [draft, setDraft] = useState<BorrowDraftSnapshot | null>(null);

  useEffect(() => {
    const sync = () => setDraft(readBorrowDraft());
    sync();
    window.addEventListener(BORROW_DRAFT_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(BORROW_DRAFT_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return draftForAccount(draft, account);
}
