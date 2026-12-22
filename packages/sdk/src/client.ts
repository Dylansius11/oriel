import { StrKey } from "@stellar/stellar-sdk";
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
    const { manifest, server } = options;
    return createTestnetClient(loadManifest(manifest), server);
  }

  const step = options.step === undefined
    ? fixtureScenario.defaultStep
    : fixtureScenario.steps.find(({ id }) => id === options.step);
  if (!step) throw new RangeError("Unknown fixture beat");
  const { position } = step;
  const missingLoan = fixtureFailure("not-in-fixture", "That loan is not present in this fixture snapshot.");
  const index = fixtureScenario.steps.indexOf(step);
  const reached = (beat: FixtureBeatId) => index >= fixtureScenario.steps.findIndex(({ id }) => id === beat);
  const moveIn = fixtureScenario.steps.find(({ id }) => id === "B02c")?.values.amount;
  const moveOut = fixtureScenario.steps.find(({ id }) => id === "B10")?.values.amount;
  const residual = fixtureScenario.steps.find(({ id }) => id === "B09")?.foreclosure?.sharesUnsold;
  const draw = fixtureScenario.defaultStep.drawn;
  if (moveIn === undefined || moveOut === undefined || residual === undefined || draw === undefined) {
    throw new Error("Fixture balance receipts are incomplete.");
  }
  const movedShares = BigInt(moveIn);
  const returnedShares = BigInt(moveOut);
  return {
    ...fixtureProvenance,
    fixtureScenario,
    getOrielAddress: (owner) => deriveOrielAddress(owner, fixtureManifest),
    async getAccount(owner) {
      if (!StrKey.isValidEd25519PublicKey(owner)) return fixtureFailure("invalid-input", "Expected a Stellar G-address owner.");
      if (owner !== fixtureScenario.owner) return fixtureFailure("not-in-fixture", "This fixture only records Alice's account.");
      return fixtureSuccess({ source: "fixture", address: fixtureScenario.account, deployed: reached("B02b") });
    },
    async getBalances(holder) {
      if (!StrKey.isValidEd25519PublicKey(holder) && !StrKey.isValidContract(holder)) {
        return fixtureFailure("invalid-input", "Expected a Stellar G-address or C-address holder.");
      }
      const isOwner = holder === fixtureScenario.owner;
      const isAccount = holder === fixtureScenario.account;
      const sharesAuthorized = isOwner || (isAccount && reached("B02a"));
      let shares: bigint | null = null;
      let usdc: bigint | null = null;
      if (isOwner) shares = reached("B10") ? returnedShares : reached("B02c") ? 0n : movedShares;
      if (isAccount && sharesAuthorized) {
        shares = reached("B10") ? 0n : reached("B09") ? residual : reached("B02c") ? movedShares : 0n;
        if (reached("B04")) usdc = draw;
      }
      return fixtureSuccess({ source: "fixture", holder, shares, usdc, sharesAuthorized, asOfLedger: step.pool.asOfLedger });
    },
    async getActiveLoan(account) {
      if (!StrKey.isValidContract(account)) return fixtureFailure("invalid-input", "Expected a Stellar C-address account.");
      return fixtureSuccess(position?.account === account && position.closeReason === null
        ? { loanId: position.id, pledged: position.pledgedShares } : null);
    },
    async getAutopilot(account) {
      if (!StrKey.isValidContract(account)) return fixtureFailure("invalid-input", "Expected a Stellar C-address account.");
      return fixtureSuccess(null);
    },
    async getLenderPosition(lp) {
      if (!StrKey.isValidEd25519PublicKey(lp) && !StrKey.isValidContract(lp)) {
        return fixtureFailure("invalid-input", "Expected a Stellar G-address or C-address lender.");
      }
      const { cash, borrows, reserves, lpShareSupply, asOfLedger } = step.pool;
      return fixtureSuccess(lp === fixtureManifest.roles.lp
        ? { lpShares: lpShareSupply, value: cash + borrows - reserves, asOfLedger }
        : { lpShares: 0n, value: 0n, asOfLedger });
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
