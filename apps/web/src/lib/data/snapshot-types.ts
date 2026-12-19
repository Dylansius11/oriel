import type {
  AccountView,
  DeploymentManifest,
  NavReading,
  Pool,
  Position,
} from "@oriel/sdk";
import type { FixtureBeatId } from "@oriel/sdk/fixtures";

export type { FixtureBeatId };

export interface SerializedNavReading {
  source: "fixture";
  price: string;
  timestamp: string;
  age: string | null;
  stale: boolean | undefined;
  asOfLedger?: number;
}

export interface SerializedPosition {
  source: "fixture";
  id: string;
  account: string;
  asset: string;
  pledgedShares: string;
  effectiveShares: string | null;
  debt: string;
  ltvBps: number | null;
  status: Position<"fixture">["status"];
  closeReason: Position<"fixture">["closeReason"];
  nav: SerializedNavReading | null;
  liquidationNav: string | null;
  pauseReason: Position<"fixture">["pauseReason"];
  asOfLedger: number;
}

export interface SerializedPool {
  source: "fixture";
  cash: string;
  availableCash: string;
  borrows: string;
  reserves: string;
  lpShareSupply: string;
  utilizationBps: number;
  aprBps: number;
  asOfLedger: number;
}

export interface SerializedBeatSnapshot {
  account: AccountView<"fixture">;
  position: SerializedPosition | null;
  nav: SerializedNavReading;
  pool: SerializedPool;
}

export interface ScenarioStepSummary {
  id: FixtureBeatId;
  action: string;
  outcome: "success" | "refused";
  stage: "landed" | "landed_failed" | "simulation";
  recordedLedger: number | null;
  simulatedInputs: readonly string[];
}

export interface SerializedScenario {
  source: "fixture";
  runId: string;
  owner: string;
  account: string;
  steps: readonly ScenarioStepSummary[];
}

export interface SerializedFixtureSnapshot {
  manifest: DeploymentManifest & { source: "fixture" };
  scenario: SerializedScenario;
  beats: Record<FixtureBeatId, SerializedBeatSnapshot>;
}

export interface HydratedBeatSnapshot {
  account: AccountView<"fixture">;
  position: Position<"fixture"> | null;
  nav: NavReading<"fixture">;
  pool: Pool<"fixture">;
}

export interface HydratedFixtureSnapshot {
  manifest: DeploymentManifest & { source: "fixture" };
  scenario: SerializedScenario;
  beats: Record<FixtureBeatId, HydratedBeatSnapshot>;
}

function hydrateNav(raw: SerializedNavReading): NavReading<"fixture"> {
  return {
    source: raw.source,
    price: BigInt(raw.price),
    timestamp: BigInt(raw.timestamp),
    age: raw.age === null ? undefined : BigInt(raw.age),
    stale: raw.stale,
    asOfLedger: raw.asOfLedger,
  };
}

function hydratePosition(raw: SerializedPosition | null): Position<"fixture"> | null {
  if (!raw) return null;
  return {
    source: raw.source,
    id: raw.id,
    account: raw.account,
    asset: raw.asset,
    pledgedShares: BigInt(raw.pledgedShares),
    effectiveShares: raw.effectiveShares === null ? undefined : BigInt(raw.effectiveShares),
    debt: BigInt(raw.debt),
    ltvBps: raw.ltvBps,
    status: raw.status,
    closeReason: raw.closeReason,
    nav: raw.nav ? hydrateNav(raw.nav) : undefined,
    liquidationNav: raw.liquidationNav === null ? null : BigInt(raw.liquidationNav),
    pauseReason: raw.pauseReason,
    asOfLedger: raw.asOfLedger,
  };
}

function hydratePool(raw: SerializedPool): Pool<"fixture"> {
  return {
    source: raw.source,
    cash: BigInt(raw.cash),
    availableCash: BigInt(raw.availableCash),
    borrows: BigInt(raw.borrows),
    reserves: BigInt(raw.reserves),
    lpShareSupply: BigInt(raw.lpShareSupply),
    utilizationBps: raw.utilizationBps,
    aprBps: raw.aprBps,
    asOfLedger: raw.asOfLedger,
  };
}

export function hydrateFixtureSnapshot(
  raw: SerializedFixtureSnapshot,
): HydratedFixtureSnapshot {
  const beats = {} as Record<FixtureBeatId, HydratedBeatSnapshot>;
  for (const [beatId, beat] of Object.entries(raw.beats) as Array<
    [FixtureBeatId, SerializedBeatSnapshot]
  >) {
    beats[beatId] = {
      account: beat.account,
      position: hydratePosition(beat.position),
      nav: hydrateNav(beat.nav),
      pool: hydratePool(beat.pool),
    };
  }
  return {
    manifest: raw.manifest,
    scenario: raw.scenario,
    beats,
  };
}
