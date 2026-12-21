import historicalDeployment from "../../../deployments/testnet.json" with { type: "json" };
import receipts from "../../../deployments/testnet-demo-receipts.json" with { type: "json" };
import recordedLienSimulation from "../test/fixtures/lien-active-2026-12-19.json" with { type: "json" };
import type { LoanId, NavReading, Pool, Position } from "./domain.js";
import { loadManifest } from "./manifest.js";
import { decodeRefusal, decodeSimulationRefusal, type Refusal } from "./refusals.js";

const source = "fixture" as const;
/** Historical G2 replay only. Never use these addresses for live transactions. */
export const fixtureManifest = { ...loadManifest(historicalDeployment), source, historical: true } as const;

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
  pool: Pool<"fixture">;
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

function poolRates(cash: bigint, borrows: bigint) {
  const { base_bps, kink_bps, slope1_bps, slope2_bps } = fixtureManifest.params;
  if (borrows === 0n) return { utilizationBps: 0, aprBps: base_bps };
  const total = cash + borrows;
  const bps = 10_000n;
  const utilized = borrows * bps;
  const kink = total * BigInt(kink_bps);
  const numerator = utilized <= kink
    ? BigInt(slope1_bps) * utilized
    : BigInt(slope1_bps) * kink + BigInt(slope2_bps) * (utilized - kink);
  const denominator = total * bps;
  return {
    utilizationBps: Number(utilized / total),
    aprBps: base_bps + Number((numerator + denominator - 1n) / denominator),
  };
}

function buildSteps(): readonly FixtureStep[] {
  let position: Position<"fixture"> | undefined;
  let cash = 0n;
  let borrows = 0n;
  let openingDebt = 0n;
  let reserves = 0n;
  let lpShareSupply = 0n;
  let poolLedger = 0;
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
      case "B01":
        cash = amount("poolCash");
        lpShareSupply = amount("lpShares");
        break;
      case "B04": {
        if (ledger === null) throw new Error("Loan opening requires a landed receipt");
        drawn = amount("draw");
        openingDebt = amount("debt");
        cash -= drawn;
        borrows = drawn;
        reserves = openingDebt - drawn;
        position = {
          source,
          id: value("loanId"),
          account: receipts.aliceOrielAccount,
          asset: fixtureManifest.assets.fundShare.contractId,
          pledgedShares: amount("pledged"),
          effectiveShares: amount("pledged"),
          debt: openingDebt,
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
        const repaid = foreclosure.proceeds - foreclosure.feeCollected;
        // The receipts do not sample virtual accrual at intermediate beats.
        // Reconcile the reserve with the realized interest and fee at settlement.
        const interest = repaid + foreclosure.badDebt - openingDebt;
        const interestReserve = (interest * BigInt(fixtureManifest.params.reserve_bps) + 9_999n) / 10_000n;
        const reserveLoss = foreclosure.badDebt < reserves + interestReserve
          ? foreclosure.badDebt
          : reserves + interestReserve;
        reserves += interestReserve + foreclosure.feeCollected - reserveLoss;
        cash += foreclosure.proceeds;
        borrows = 0n;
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
    // B05 replays the demo receipt, but its refusal evidence is Bagas's recorded
    // enforcing simulation of a separate loan (#2), not the B05 transaction.
    const refusal = beat.beatId === "B05"
      ? decodeSimulationRefusal({ events: recordedLienSimulation.events })
      : raw.refusalCode === undefined ? null : decodeRefusal(Number(raw.refusalCode));
    if (beat.beatId === "B05" && refusal?.code !== 100) {
      throw new Error("Recorded B05 refusal evidence is missing LienActive");
    }
    if (ledger !== null) poolLedger = ledger;
    const pool: Pool<"fixture"> = {
      source,
      cash,
      availableCash: cash > reserves ? cash - reserves : 0n,
      borrows,
      reserves,
      lpShareSupply,
      ...poolRates(cash, borrows),
      asOfLedger: poolLedger,
    };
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
      pool,
      refusal: refusal ? { ...refusal, source } : null,
      foreclosure,
      drawn,
      attemptedNav,
    };
  });
}

const steps = buildSteps();
const defaultStep = steps.find(({ id }) => id === "B04");
if (!defaultStep) throw new Error("Missing default fixture beat");
export const fixtureScenario = {
  source,
  historical: true,
  runId: receipts.runId,
  owner: fixtureManifest.roles.alice,
  account: receipts.aliceOrielAccount,
  steps,
  defaultStep,
} as const;

/** Pool snapshot for the default fixture client (loan opening). */
export const fixturePool = defaultStep.pool;
