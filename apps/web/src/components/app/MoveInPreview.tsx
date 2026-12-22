"use client";

import type { OwnerCallState } from "../../lib/data/owner-call-machine";
import { V03_RECEIPTS } from "../../lib/data/v03-proofs";
import {
  formatGrantAmount,
  type MoveInDisplayPhase,
  type OnboardStep,
  onboardGrant,
} from "../../lib/data/wave1-logic";
import { parseUnits } from "../../lib/format";
import { type MoveInPreviewMode, MoveInScreen } from "./MoveInScreen";
import { buildPreviewOwnerCallState, type OwnerCallPreviewMode } from "./OwnerCallSheet";

export const MOVEIN_PREVIEW_MODES: ReadonlyArray<MoveInPreviewMode> = [
  "checking",
  "fund",
  "funding",
  "sign-trustlines",
  "move-in",
  "landed",
  "rejected",
  "rate-limited",
  "disabled",
  "wrong-network",
  "resumed",
];

const SHEET_PREVIEW_MODES: ReadonlyArray<OwnerCallPreviewMode> = [
  "ready",
  "refused",
  "signing",
  "submitting",
  "landed",
  "timeout",
];

const PREVIEW_OWNER = "GPREVIEWOWNER7777777777777777777777777777777777777777777";
const PREVIEW_ACCOUNT = "CPREVIEWORIELACCOUNT777777777777777777777777777777777777";

export function parseMoveInPreviewMode(value: string | null): MoveInPreviewMode | null {
  if (!value) return null;
  return MOVEIN_PREVIEW_MODES.includes(value as MoveInPreviewMode)
    ? (value as MoveInPreviewMode)
    : null;
}

export function resolveSheetPreviewState(sheetParam: string | null): OwnerCallState | null {
  if (!sheetParam || !SHEET_PREVIEW_MODES.includes(sheetParam as OwnerCallPreviewMode)) {
    return null;
  }
  return buildPreviewOwnerCallState(sheetParam as OwnerCallPreviewMode);
}

export interface VaultPreviewSnapshot {
  account: string;
  hasOpenLoan: boolean;
  loanId: string | null;
  sharesRaw: bigint;
  navRaw: bigint;
  debtRaw: bigint;
  accountUsdcRaw: bigint | null;
  protectedBufferRaw: bigint;
  initialActionPanel?: "repay" | "borrow_more";
  initialFullRepay?: boolean;
  initialBorrowMore?: string;
  enforceRepayBalanceCheck?: boolean;
}

/**
 * Preview snapshots for ?state=with-loan|empty|buffer-shortfall|borrow-more.
 * Only called when process.env.NEXT_PUBLIC_ORIEL_PREVIEW === "1".
 */
export function resolveVaultPreviewSnapshot(devState: string | null): VaultPreviewSnapshot | null {
  if (
    devState !== "with-loan" &&
    devState !== "empty" &&
    devState !== "buffer-shortfall" &&
    devState !== "borrow-more"
  ) {
    return null;
  }
  const hasOpenLoan = devState !== "empty";
  const debtRaw = hasOpenLoan ? 902_250_000_000n : 0n;
  return {
    account: PREVIEW_ACCOUNT,
    hasOpenLoan,
    loanId: hasOpenLoan ? "4" : null,
    sharesRaw: parseUnits(onboardGrant.shares, 7) ?? 1_200_000_000_000n,
    navRaw: 10_000_000n,
    debtRaw,
    accountUsdcRaw:
      devState === "buffer-shortfall"
        ? 920_000_000_000n
        : devState === "with-loan" || devState === "borrow-more"
          ? 300_000_000_000n
          : 60_000_000_000n,
    protectedBufferRaw: devState === "buffer-shortfall" ? 40_000_000_000n : 0n,
    initialActionPanel: devState === "borrow-more" ? "borrow_more" : "repay",
    initialFullRepay: devState === "buffer-shortfall",
    initialBorrowMore: devState === "borrow-more" ? "8000" : "",
    enforceRepayBalanceCheck: devState === "buffer-shortfall" || devState === "with-loan",
  };
}

export interface MoveInPreviewProps {
  mode: MoveInPreviewMode;
}

/**
 * Read-only preview renderer for ?movein=... states.
 * Rendered ONLY when process.env.NEXT_PUBLIC_ORIEL_PREVIEW === "1".
 */
export function MoveInPreview({ mode }: MoveInPreviewProps) {
  const grantSharesRaw = parseUnits(onboardGrant.shares, 7) ?? 0n;
  const grantWalletUsdcRaw = parseUnits(onboardGrant.walletUsdc, 7) ?? 0n;
  const grantAccountUsdcRaw = parseUnits(onboardGrant.accountUsdc, 7) ?? 0n;

  const previewPhase: MoveInDisplayPhase =
    mode === "disabled"
      ? "server-disabled"
      : mode === "rejected" || mode === "resumed"
        ? "sign-trustlines"
        : mode;

  const previewWalletShares =
    mode === "move-in" ? grantSharesRaw : mode === "landed" ? 0n : null;
  const previewAccountShares = mode === "landed" ? grantSharesRaw : 0n;
  const previewWalletUsdc = mode === "move-in" || mode === "landed" ? grantWalletUsdcRaw : null;
  const previewAccountUsdc = mode === "move-in" || mode === "landed" ? grantAccountUsdcRaw : 0n;
  const previewDeployed =
    mode === "sign-trustlines" ||
    mode === "rejected" ||
    mode === "resumed" ||
    mode === "move-in" ||
    mode === "landed";

  const previewSteps: OnboardStep[] =
    mode === "funding"
      ? [
          { id: "fund-wallet", skipped: true },
          { id: "deploy-account", hash: V03_RECEIPTS.founderSetup.deployTx, ledger: 6349320 },
        ]
      : mode === "sign-trustlines"
        ? [
            { id: "fund-wallet", skipped: true },
            { id: "deploy-account", hash: V03_RECEIPTS.founderSetup.deployTx, ledger: 6349320 },
            { id: "authorize-account", hash: V03_RECEIPTS.founderSetup.authTx, ledger: 6349321 },
          ]
        : [];

  return (
    <MoveInScreen
      phase={previewPhase}
      ownerAddress={PREVIEW_OWNER}
      orielAddress={PREVIEW_ACCOUNT}
      accountDeployed={previewDeployed}
      walletShares={previewWalletShares}
      walletUsdc={previewWalletUsdc}
      accountShares={previewAccountShares}
      accountUsdc={previewAccountUsdc}
      balancesLoading={mode === "checking"}
      balancesError={false}
      grant={onboardGrant}
      resumed={mode === "resumed"}
      skippedFundingBecauseWalletFunded={false}
      serverSteps={previewSteps}
      serverDisabledReason={
        mode === "disabled" ? "Testnet onboarding is disabled (ORIEL_DEMO_MODE is off)." : null
      }
      rateLimitSeconds={mode === "rate-limited" ? 42 : 0}
      walletRejectedNotice={
        mode === "rejected" ? "Wallet signature was declined. Nothing moved." : null
      }
      landedReceipt={
        mode === "landed"
          ? {
              amountDisplay: `+${formatGrantAmount(onboardGrant.shares)} test ORSH`,
              hash: V03_RECEIPTS.founderSetup.mintTx,
              ledger: 6349325,
            }
          : null
      }
      addingMoreMode={false}
      onGetTestFunds={() => {}}
      onSignTrustlines={() => {}}
      onMoveSharesIn={() => {}}
      onRecheckNetwork={() => {}}
      onRetryReads={() => {}}
      onContinueToVault={() => {}}
    />
  );
}
