"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ArtManifest } from "../../../lib/art-catalog";
import { usePreviewQueryParam } from "../../../lib/data/hooks";
import {
  fetchTouchstoneConfig,
  postTouchstoneCheck,
  readClawbackClock,
  runClawbackExecuteSimulation,
} from "../../../lib/data/safeguards/client";
import type { ClawbackClock, TouchstoneStatus } from "../../../lib/data/safeguards/types";
import { FeatureHero } from "../FeatureHero";
import { HowItWorks } from "../HowItWorks";
import { ClawbackClockSection } from "./ClawbackClockSection";
import { OtherProofsList } from "./OtherProofsList";
import { DEV_PREVIEW_NOW, resolveDevShotOverride } from "./shot-overrides";
import { TouchstoneInstrument } from "./TouchstoneInstrument";

const PROOF_STEPS = [
  { title: "Pick a rule", body: "Price checks, issuer freezes and limits are each written into a contract." },
  { title: "Try to break it", body: "Push a bad price or an early payment and read what the contract answers." },
  { title: "Open the receipt", body: "Every recorded result links to the transaction anyone can read on Stellar." },
] as const;

/** The "try to cheat" half of Proof: live contract checks and recorded receipts. */
export function ContractChecks({ manifest }: { manifest: ArtManifest }) {
  const shotParam = usePreviewQueryParam("shot");
  const devOverride = useMemo(() => resolveDevShotOverride(shotParam), [shotParam]);

  const touchstoneQuery = useQuery<TouchstoneStatus>({
    queryKey: ["oriel", "safeguards", "touchstone-config"],
    enabled: !devOverride?.touchstoneConfig,
    staleTime: 30_000,
    queryFn: fetchTouchstoneConfig,
  });

  const clawbackQuery = useQuery<ClawbackClock>({
    queryKey: ["oriel", "safeguards", "clawback-clock"],
    enabled: !devOverride?.clawback,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await readClawbackClock();
      if (res.kind !== "success") {
        throw new Error(res.kind === "failed" ? res.message : res.reason.humanTitle);
      }
      return res.value;
    },
  });

  return (
    <div className="space-y-5">
      <FeatureHero
        manifest={manifest}
        art="A12"
        name="Proof"
        title="Do not trust us. Check."
        lead="Every rule lives in a contract on the Stellar test network. Try to cheat one, watch it say no, then open the receipt."
      />
      <HowItWorks steps={PROOF_STEPS} />

      <TouchstoneInstrument
        key={shotParam ?? "live"}
        config={devOverride?.touchstoneConfig ?? touchstoneQuery.data ?? null}
        configLoading={!devOverride?.touchstoneConfig && touchstoneQuery.isLoading}
        configError={
          !devOverride?.touchstoneConfig && touchstoneQuery.isError
            ? "Could not load /api/touchstone."
            : null
        }
        onCheckQuote={postTouchstoneCheck}
        initialAnswer={devOverride?.touchstoneAnswer}
        initialPoolLabel={devOverride?.touchstonePoolLabel}
        initialSpotPrice={devOverride?.touchstoneSpotPrice}
      />

      <ClawbackClockSection
        key={`cb-${shotParam ?? "live"}`}
        data={devOverride?.clawback ?? clawbackQuery.data ?? null}
        loading={!devOverride?.clawback && clawbackQuery.isLoading}
        error={
          !devOverride?.clawback && clawbackQuery.isError
            ? clawbackQuery.error instanceof Error
              ? clawbackQuery.error.message
              : "Could not read issuer-gate state."
            : null
        }
        onRetry={() => void clawbackQuery.refetch()}
        onSimulateExecute={runClawbackExecuteSimulation}
        initialSimulations={devOverride?.clawbackSims}
        nowUnixOverride={devOverride ? DEV_PREVIEW_NOW : undefined}
      />

      <OtherProofsList />
    </div>
  );
}
