"use client";

import type { ArtManifest } from "../../lib/art-catalog";
import { useOwnerCallAction, usePreviewQueryParam } from "../../lib/data/hooks";
import { useWallet } from "../../lib/data/wallet-context";
import { useToast } from "../ui/Toast";
import { ProtectSection } from "./autopilot/ProtectSection";
import { FeatureHero } from "./FeatureHero";
import { HowItWorks } from "./HowItWorks";
import { OwnerCallSheet } from "./OwnerCallSheet";
import { GuardianPanel } from "./safeguards/GuardianPanel";
import { useLoanContext } from "./use-loan-context";

const PROTECT_STEPS = [
  { title: "Set money aside", body: "You choose a buffer of test dollars that may only be used to repay your loan." },
  { title: "The price drops", body: "When your loan gets close to the limit, a helper is allowed to step in." },
  { title: "Loan gets smaller", body: "It repays from your buffer. If the buffer runs out, shares can still be taken." },
] as const;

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
        compact={loan.hasLiveWallet}
        name="Protect"
        title="Stay safe when prices fall."
        lead="Your loan can be paid down automatically before your shares are at risk. The helper can never take your shares."
      />
      <HowItWorks steps={PROTECT_STEPS} />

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
