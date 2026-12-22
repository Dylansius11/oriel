"use client";

import { useDevStateParam, usePreviewQueryParam } from "../../lib/data/hooks";
import { EarnRouterPanel } from "./autopilot/EarnRouterPanel";
import { useLoanContext } from "./use-loan-context";

/** Strategy limits for idle account USDC, shown under the lending pool on Earn. */
export function EarnStrategies() {
  const devState = useDevStateParam();
  const previewParam = usePreviewQueryParam("earn");
  const { accountAddress, hasOpenLoan, protectArmed } = useLoanContext();

  return (
    <section aria-label="Automatic strategies" className="border border-hairline bg-vellum">
      <EarnRouterPanel
        key={accountAddress ?? "no-account"}
        accountAddress={accountAddress}
        hasOpenLoan={hasOpenLoan}
        protectArmed={protectArmed}
        previewState={previewParam ?? devState}
      />
    </section>
  );
}
