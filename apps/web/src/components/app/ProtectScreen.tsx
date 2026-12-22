"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { useOwnerCallAction, usePreviewQueryParam } from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { useToast } from "../ui/Toast";
import { ProtectSection } from "./autopilot/ProtectSection";
import { FeatureHero } from "./FeatureHero";
import { OwnerCallSheet } from "./OwnerCallSheet";
import { GuardianPanel } from "./safeguards/GuardianPanel";
import { useLoanContext } from "./use-loan-context";

const PROTECT_STEPS = ["Set money aside", "Price drops near your limit", "Loan gets paid down"] as const;

export function ProtectScreen({ manifest }: { manifest: ArtManifest }) {
  const previewParam = usePreviewQueryParam("autopilot");
  const { openModal } = useWallet();
  const { push } = useToast();
  const ownerCall = useOwnerCallAction();
  const loan = useLoanContext();

  return (
    <div className="space-y-5">
      <FeatureHero
        manifest={manifest}
        art="A18"
        title="Stay safe when prices fall."
        lead="Your buffer pays the loan down before your shares are at risk. The helper can never take shares. If the buffer runs out, they can still be taken."
        steps={loan.hasLiveWallet ? undefined : PROTECT_STEPS}
      />

      <section
        id="autopilot"
        aria-label="Automatic repayment"
        className="border border-hairline bg-vellum p-5 sm:p-7"
      >
        <ProtectSection
          key={loan.accountAddress ?? "no-account"}
          isLiveMode={loan.isLiveMode}
          accountAddress={loan.accountAddress}
          hasOpenLoan={loan.hasOpenLoan}
          sharesRaw={loan.sharesRaw}
          debtRaw={loan.debtRaw}
          anchoredNavRaw={loan.navRaw}
          accountUsdcRaw={loan.usdcRaw}
          accountBalancesLoading={loan.balancesLoading}
          accountBalancesError={loan.balancesError}
          policy={loan.policyQuery.data ?? null}
          policyLoading={loan.hasLiveWallet && loan.policyQuery.isLoading}
          policyError={loan.hasLiveWallet && loan.policyQuery.isError}
          onRetryPolicy={() => void loan.policyQuery.refetch()}
          actionBusy={
            ownerCall.state.phase === "building" || ownerCall.state.phase === "submitting"
          }
          previewParam={previewParam}
          onSubmitAction={(request) => {
            if (loan.hasLiveWallet) {
              void ownerCall.simulate(request);
            } else if (loan.isLiveMode) {
              openModal();
            } else {
              push({
                title: "Protect preview",
                description: "Connect a Stellar wallet on testnet to sign Protect rules.",
                tone: "info",
              });
            }
          }}
        />
      </section>

      <GuardianPanel />

      {ownerCall.state.phase !== "idle" && (
        <OwnerCallSheet
          state={ownerCall.state}
          proofHref={null}
          onApprove={() => void ownerCall.approveAndSubmit()}
          onCancel={ownerCall.cancel}
        />
      )}
    </div>
  );
}
