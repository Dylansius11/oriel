import manifestJson from "../../../deployments/testnet.json" with { type: "json" };
import receipts from "../../../deployments/testnet-demo-receipts.json" with { type: "json" };
import type { LoanId, NavReading, Pool, Position } from "./domain.js";
import { loadManifest } from "./manifest.js";
import { decodeRefusal, type Refusal } from "./refusals.js";

const source = "fixture" as const;
export const fixtureManifest = { ...loadManifest(manifestJson), source };

export type FixtureBeatId = "B01" | "B02a" | "B02b" | "B02c" | "B03" | "B04" | "B05" | "B06" | "B07" | "B08" | "B09" | "B10";

export interface FixtureForeclosure {
  source: "fixture";
  loanId: LoanId;
  sharesSold: bigint;
  sharesUnsold: bigint;
  proceeds: bigint;
  feeCollected: bigint;
  badDebt: bigint;
}

// Observed via getTransaction on 2026-12-19 using the manifest's initialNav,
// B06 and B08 hashes. NAV stores the close timestamp of the ledger that marked it.
const navTimestampByLedger = new Map([
  [6316859, 1797607950n],
  [6316893, 1797608120n],
  [6316895, 1797608130n],
]);

export interface FixtureStep {
  source: "fixture";
  id: FixtureBeatId;
  action: string;
  outcome: "success" | "refused";
  stage: "landed" | "landed_failed" | "simulation";
  recordedLedger: number | null;
  simulatedInputs: readonly string[];
  values: Readonly<Record<string, string | undefined>> & { source: "fixture" };
  position: Position<"fixture"> | undefined;
  nav: NavReading<"fixture">;
  refusal: (Refusal & { source: "fixture" }) | null;
  foreclosure: FixtureForeclosure | undefined;
  drawn: bigint | undefined;
  attemptedNav: bigint | undefined;
}

function navAt(price: bigint, ledger: number): NavReading<"fixture"> {
  const timestamp = navTimestampByLedger.get(ledger);
  if (timestamp === undefined) throw new Error(`Missing fixture NAV timestamp for ledger ${ledger}`);
  return { source, price, timestamp, age: undefined, stale: false };
}

function buildSteps(): readonly FixtureStep[] {
  let position: Position<"fixture"> | undefined;
  const initialNav = fixtureManifest.setupTransactions.initialNav;
  let nav = navAt(BigInt(initialNav.price), initialNav.ledger);
  return receipts.beats.map((beat): FixtureStep => {
    const raw: Readonly<Record<string, string | undefined>> = beat.values;
    const ledger = beat.ledger;
    const value = (key: string): string => {
      const result = raw[key];
      if (result === undefined) throw new Error(`Missing ${beat.beatId} fixture field: ${key}`);
      return result;
    };
    const amount = (key: string) => BigInt(value(key));
    let foreclosure: FixtureForeclosure | undefined;
    let drawn: bigint | undefined;
    let attemptedNav: bigint | undefined;
    switch (beat.beatId) {
      case "B04": {
        if (ledger === null) throw new Error("Loan opening requires a landed receipt");
        drawn = amount("draw");
        position = {
          source,
          id: value("loanId"),
          account: receipts.aliceOrielAccount,
          asset: fixtureManifest.assets.fundShare.contractId,
          pledgedShares: amount("pledged"),
          effectiveShares: amount("pledged"),
          debt: amount("debt"),
          ltvBps: Number(value("ltvBps")),
          status: "Active",
          closeReason: null,
          nav,
          liquidationNav: null,
          pauseReason: null,
          asOfLedger: ledger,
        };
        break;
      }
      case "B06":
      case "B08": {
        if (!position || ledger === null) throw new Error("NAV mark requires a landed receipt and an open loan");
        nav = navAt(amount("price"), ledger);
        position = {
          ...position,
          nav,
          ltvBps: Number(value("ltvBps")),
          status: beat.beatId === "B06" ? "AtRisk" : "Foreclosable",
          asOfLedger: ledger,
        };
        break;
      }
      case "B07":
        attemptedNav = amount("attemptedPrice");
        break;
      case "B09": {
        if (!position || ledger === null) throw new Error("Foreclosure requires a landed receipt and an open loan");
        foreclosure = {
          source,
          loanId: value("loanId"),
          sharesSold: amount("sharesSold"),
          sharesUnsold: amount("sharesUnsold"),
          proceeds: amount("proceeds"),
          feeCollected: amount("feeCollected"),
          badDebt: amount("badDebt"),
        };
        const closeReason = foreclosure.badDebt > 0n ? "ForeclosedBadDebt" : "Foreclosed";
        position = {
          ...position,
          pledgedShares: 0n,
          effectiveShares: 0n,
          debt: 0n,
          ltvBps: null,
          status: closeReason,
          closeReason,
          nav: undefined,
          asOfLedger: ledger,
        };
        break;
      }
    }
    const refusal = raw.refusalCode === undefined ? null : { ...decodeRefusal(Number(raw.refusalCode)), source };
    return {
      source,
      id: beat.beatId as FixtureBeatId,
      action: beat.action,
      outcome: refusal ? "refused" : "success",
      stage: beat.stage as FixtureStep["stage"],
      recordedLedger: ledger,
      simulatedInputs: beat.simulatedInputs,
      values: { ...raw, source },
      position,
      nav,
      refusal,
      foreclosure,
      drawn,
      attemptedNav,
    };
  });
}

const steps = buildSteps();
export const fixtureScenario = {
  source,
  runId: receipts.runId,
  owner: fixtureManifest.roles.alice,
  account: receipts.aliceOrielAccount,
  steps,
} as const;

/** The recorded initial deposit snapshot, before any borrow. */
export const fixturePool: Pool<"fixture"> = (() => {
  const deposit = steps.find(({ id }) => id === "B01");
  if (!deposit?.values.poolCash || !deposit.values.lpShares || deposit.recordedLedger === null) {
    throw new Error("Missing fixture pool deposit receipt");
  }
  const cash = BigInt(deposit.values.poolCash);
  return {
    source,
    cash,
    availableCash: cash,
    borrows: 0n,
    reserves: 0n,
    lpShareSupply: BigInt(deposit.values.lpShares),
    utilizationBps: 0,
    aprBps: fixtureManifest.params.base_bps,
    asOfLedger: deposit.recordedLedger,
  };
})();
