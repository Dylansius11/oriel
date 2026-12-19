import { StrKey } from "@stellar/stellar-sdk";
import testnetDeployment from "../../../deployments/testnet.json" with { type: "json" };
import { deriveOrielAddress } from "./address.js";
import type { Health, Loan, OrielSdk, Result } from "./domain.js";
import { type FixtureBeatId, fixtureManifest, fixtureScenario } from "./fixtures.js";
import { loadManifest } from "./manifest.js";
import { decodeRefusal } from "./refusals.js";
import { createTestnetClient, type TestnetClientOptions } from "./testnet.js";

export interface FixtureClientOptions {
  mode: "fixture";
  /** Select a snapshot without mutating the stepper. Defaults to the loan-opening beat. */
  step?: FixtureBeatId;
}

export interface FixtureClient extends OrielSdk<"fixture"> {
  readonly fixtureScenario: typeof fixtureScenario;
}

const fixtureProvenance = { mode: "fixture", source: "fixture" } as const;

function fixtureSuccess<T>(value: T): Result<T, "fixture"> {
  return { ...fixtureProvenance, kind: "success", value };
}

function fixtureFailure(reason: "not-in-fixture" | "invalid-input", message: string) {
  return { ...fixtureProvenance, kind: "failed", reason, stage: "read", message } as const;
}

export function createOrielClient(options: FixtureClientOptions): FixtureClient;
export function createOrielClient(options: TestnetClientOptions): OrielSdk<"testnet">;
export function createOrielClient(options: FixtureClientOptions | TestnetClientOptions): FixtureClient | OrielSdk<"testnet">;
export function createOrielClient(options: FixtureClientOptions | TestnetClientOptions): FixtureClient | OrielSdk<"testnet"> {
  if (options.mode === "testnet") {
    const { manifest = testnetDeployment, server } = options;
    return createTestnetClient(loadManifest(manifest), server);
  }

  const step = options.step === undefined
    ? fixtureScenario.defaultStep
    : fixtureScenario.steps.find(({ id }) => id === options.step);
  if (!step) throw new RangeError("Unknown fixture beat");
  const { position } = step;
  const missingLoan = fixtureFailure("not-in-fixture", "That loan is not present in this fixture snapshot.");
  return {
    ...fixtureProvenance,
    fixtureScenario,
    getOrielAddress: (owner) => deriveOrielAddress(owner, fixtureManifest),
    async getAccount(owner) {
      if (!StrKey.isValidEd25519PublicKey(owner)) return fixtureFailure("invalid-input", "Expected a Stellar G-address owner.");
      if (owner !== fixtureScenario.owner) return fixtureFailure("not-in-fixture", "This fixture only records Alice's account.");
      const index = fixtureScenario.steps.indexOf(step);
      const deployedIndex = fixtureScenario.steps.findIndex(({ id }) => id === "B02b");
      return fixtureSuccess({ source: "fixture", address: fixtureScenario.account, deployed: index >= deployedIndex });
    },
    async getPosition(id) {
      return position && position.id === id.toString() ? fixtureSuccess(position) : missingLoan;
    },
    async getLoan(id) {
      if (!position || position.id !== id.toString()) return missingLoan;
      const { source, account, asset, pledgedShares, closeReason, asOfLedger } = position;
      return fixtureSuccess<Loan<"fixture">>({ source, id: position.id, account, asset, pledgedShares, closeReason, asOfLedger });
    },
    async getHealth(id) {
      if (!position || position.id !== id.toString()) return missingLoan;
      const { source, pledgedShares, effectiveShares, debt, ltvBps, nav, liquidationNav, pauseReason, asOfLedger } = position;
      const status = position.closeReason === null ? position.status : "Closed";
      if (status === "Repaid" || status === "Foreclosed" || status === "ForeclosedBadDebt") {
        throw new Error("Inconsistent fixture close state");
      }
      return fixtureSuccess<Health<"fixture">>({ source, pledgedShares, effectiveShares, debt, ltvBps, status, nav, liquidationNav, pauseReason, asOfLedger });
    },
    async getNav(asset = fixtureManifest.assets.fundShare.contractId) {
      const token = typeof asset === "string" ? asset : asset.token;
      return token === fixtureManifest.assets.fundShare.contractId
        ? fixtureSuccess(step.nav)
        : fixtureFailure("not-in-fixture", "This fixture only records NAV for the demo collateral.");
    },
    async poolState() {
      return fixtureSuccess(step.pool);
    },
    decodeRefusal,
  };
}

export type { TestnetClientOptions } from "./testnet.js";
