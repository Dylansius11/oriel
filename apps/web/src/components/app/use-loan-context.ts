"use client";

import { useAppSession } from "../../lib/data/app-state";
import { PROTECT_HELPER_ADDRESS } from "../../lib/data/autopilot/protect-logic";
import {
  useDevStateParam,
  useOrielAccount,
  useOrielAutopilot,
  useOrielBalances,
  useOrielNav,
  useOrielPosition,
} from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { ORIEL_PREVIEW_ENABLED } from "../../lib/data/wave1-logic";
import { resolveVaultPreviewSnapshot } from "./MoveInPreview";

/** Account, loan and Protect policy reads shared by the screens outside the Vault. */
export function useLoanContext() {
  const devState = useDevStateParam();
  const { mode, activeBeat } = useAppSession();
  const { session, isFixtureSession, derivedOrielAddress } = useWallet();
  const isLiveMode = mode === "testnet";
  const hasLiveWallet = isLiveMode && Boolean(session) && !isFixtureSession;

  const accountQuery = useOrielAccount(activeBeat);
  const positionQuery = useOrielPosition(activeBeat);
  const navQuery = useOrielNav(activeBeat);
  const accountAddress = hasLiveWallet
    ? (derivedOrielAddress ?? accountQuery.data?.address ?? null)
    : null;
  const balancesQuery = useOrielBalances(accountAddress);
  const policyQuery = useOrielAutopilot(accountAddress);

  const preview =
    ORIEL_PREVIEW_ENABLED && !hasLiveWallet ? resolveVaultPreviewSnapshot(devState) : null;
  const position = positionQuery.data ?? null;
  const openPosition = position && position.closeReason === null ? position : null;
  const hasOpenLoan = preview ? preview.hasOpenLoan : openPosition !== null;

  return {
    isLiveMode,
    hasLiveWallet,
    accountAddress,
    hasOpenLoan,
    sharesRaw: preview
      ? preview.sharesRaw
      : (openPosition?.pledgedShares ?? balancesQuery.data?.shares ?? 0n),
    debtRaw: preview ? preview.debtRaw : (openPosition?.debt ?? 0n),
    navRaw: preview ? preview.navRaw : (navQuery.data?.price ?? 0n),
    usdcRaw: preview ? preview.accountUsdcRaw : (balancesQuery.data?.usdc ?? null),
    balancesLoading: hasLiveWallet && balancesQuery.isLoading,
    balancesError: hasLiveWallet && balancesQuery.isError,
    policyQuery,
    protectArmed:
      hasLiveWallet && policyQuery.data
        ? policyQuery.data.enabled && policyQuery.data.helper === PROTECT_HELPER_ADDRESS
        : null,
  };
}
