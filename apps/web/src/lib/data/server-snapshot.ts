import { createOrielClient, type NavReading, type Pool, type Position } from "@oriel/sdk";
import {
  type FixtureBeatId,
  fixtureManifest,
  fixtureScenario,
} from "@oriel/sdk/fixtures";
import type {
  SerializedBeatSnapshot,
  SerializedFixtureSnapshot,
  SerializedNavReading,
  SerializedPool,
  SerializedPosition,
} from "./snapshot-types";

function serializeNav(nav: NavReading<"fixture">): SerializedNavReading {
  return {
    source: nav.source,
    price: nav.price.toString(),
    timestamp: nav.timestamp.toString(),
    age: nav.age === undefined ? null : nav.age.toString(),
    stale: nav.stale,
    asOfLedger: nav.asOfLedger,
  };
}

function serializePosition(pos: Position<"fixture"> | null): SerializedPosition | null {
  if (!pos) return null;
  return {
    source: pos.source,
    id: pos.id,
    account: pos.account,
    asset: pos.asset,
    pledgedShares: pos.pledgedShares.toString(),
    effectiveShares: pos.effectiveShares === undefined ? null : pos.effectiveShares.toString(),
    debt: pos.debt.toString(),
    ltvBps: pos.ltvBps,
    status: pos.status,
    closeReason: pos.closeReason,
    nav: pos.nav ? serializeNav(pos.nav) : null,
    liquidationNav: pos.liquidationNav === null ? null : pos.liquidationNav.toString(),
    pauseReason: pos.pauseReason,
    asOfLedger: pos.asOfLedger,
  };
}

function serializePool(pool: Pool<"fixture">): SerializedPool {
  return {
    source: pool.source,
    cash: pool.cash.toString(),
    availableCash: pool.availableCash.toString(),
    borrows: pool.borrows.toString(),
    reserves: pool.reserves.toString(),
    lpShareSupply: pool.lpShareSupply.toString(),
    utilizationBps: pool.utilizationBps,
    aprBps: pool.aprBps,
    asOfLedger: pool.asOfLedger,
  };
}

let cachedSnapshotPromise: Promise<SerializedFixtureSnapshot> | null = null;

/**
 * Server-only builder that reads all 12 verified fixture beats directly through
 * @oriel/sdk createOrielClient({ mode: "fixture", step }) and @oriel/sdk/fixtures.
 * Runs exclusively in Node during RSC render so zero @stellar/stellar-sdk or zod
 * bytes are shipped to the browser on initial /app route loads.
 */
export function buildServerFixtureSnapshot(): Promise<SerializedFixtureSnapshot> {
  if (cachedSnapshotPromise) return cachedSnapshotPromise;

  cachedSnapshotPromise = (async () => {
    const beats = {} as Record<FixtureBeatId, SerializedBeatSnapshot>;
    const owner = fixtureScenario.owner;
    const fundAsset = fixtureManifest.assets.fundShare.contractId;

    for (const step of fixtureScenario.steps) {
      const client = createOrielClient({ mode: "fixture", step: step.id });
      const [acctRes, posRes, navRes, poolRes] = await Promise.all([
        client.getAccount(owner),
        client.getPosition("1"),
        client.getNav(fundAsset),
        client.poolState(),
      ]);

      if (acctRes.kind !== "success") {
        throw new Error(`Fixture account failed for beat ${step.id}`);
      }
      if (navRes.kind !== "success") {
        throw new Error(`Fixture NAV failed for beat ${step.id}`);
      }
      if (poolRes.kind !== "success") {
        throw new Error(`Fixture pool failed for beat ${step.id}`);
      }

      beats[step.id] = {
        account: acctRes.value,
        position: posRes.kind === "success" ? serializePosition(posRes.value) : null,
        nav: serializeNav(navRes.value),
        pool: serializePool(poolRes.value),
      };
    }

    return {
      manifest: fixtureManifest,
      scenario: {
        source: fixtureScenario.source,
        runId: fixtureScenario.runId,
        owner: fixtureScenario.owner,
        account: fixtureScenario.account,
        steps: fixtureScenario.steps.map((s) => ({
          id: s.id,
          action: s.action,
          outcome: s.outcome,
          stage: s.stage,
          recordedLedger: s.recordedLedger,
          simulatedInputs: s.simulatedInputs,
        })),
      },
      beats,
    };
  })();

  return cachedSnapshotPromise;
}
