import { xdr } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { decodeRefusal, decodeSimulationRefusal } from "../src/index.js";
import lienSimulation from "./fixtures/lien-active-2026-12-19.json" with { type: "json" };
import observed from "./fixtures/nav-missing-2026-12-19.json" with { type: "json" };

// Checked against docs/technical/SMART-CONTRACT.md section 5, Encoding, errors and auth.
const specified = [
  [100, "oriel-account", "LienActive AccountLocked ApprovalDisabled NotMarket LienExceedsBalance UnknownDelegate NoDelegates InvalidLien InvalidAmount RescueNotAllowed HelperScopeViolation StrategyNotAllowed CapExceeded GuardianRefused QueueNotReady ProtectedBalance UnsupportedContext CollateralFrozen InvalidAccountConfig"],
  [200, "oriel-factory", "InvalidOwner MarketNotBound AlreadyBound NotAdmin InvalidMarket"],
  [300, "oriel-market", "UnknownIssuer AssetDisabled NavStale OverMaxLtv PoolCashLow NotForeclosable LiquidatorNotAllowed CollateralFrozen NotOrielAccount LoanNotFound InvalidAmount LoanAlreadyOpen LoanClosed NotAdmin InvalidConfig ArithmeticLimit LpSharesLow RescueNotAllowed StrategyNotAllowed PoolInsolvent TooFewShares PayoffChanged"],
  [400, "nav-feed", "NotPublisher StepTooLarge NavMissing InvalidNav NotAdmin InvalidConfig"],
  [500, "strategies", "StrategyNotAllowed CapExceeded InvalidAmount StrategyLiquidityLow InvalidConfig"],
] as const;

it("covers every specified contract error number with its name and human guidance", () => {
  for (const [start, contract, names] of specified) {
    for (const [offset, name] of names.split(" ").entries()) {
      const code = start + offset;
      const refusal = decodeRefusal(code);
      expect(refusal).toMatchObject({ kind: "known", code, name, contract });
      expect(refusal.humanTitle).not.toBe("");
      expect(refusal.humanHint).not.toBe("");
    }
  }
});

it("decodes the raw DiagnosticEvent XDR recorded by a testnet read", () => {
  expect(decodeSimulationRefusal({ events: observed.events })).toMatchObject({
    kind: "known", code: 402, name: "NavMissing", contract: "nav-feed",
  });
  expect(decodeSimulationRefusal(observed)).toEqual(decodeRefusal(402));
});

it("decodes LienActive from Bagas's four recorded enforcing simulation events", () => {
  expect(lienSimulation.events).toHaveLength(4);
  expect(decodeSimulationRefusal({ events: lienSimulation.events })).toMatchObject({
    kind: "known", code: 100, name: "LienActive", contract: "oriel-account",
  });
  const events = lienSimulation.events.map((event) => xdr.DiagnosticEvent.fromXDR(event, "base64"));
  expect(decodeSimulationRefusal({ error: lienSimulation.error, events: ["invalid", ...events] })).toEqual(decodeRefusal(100));
});

it("separates unknown contract numbers from undecodable host errors", () => {
  expect(decodeSimulationRefusal({ error: "HostError: Error(Contract, #401)" })).toEqual(decodeRefusal(401));
  expect(decodeSimulationRefusal({ error: "HostError: Error(Contract, #12345)" })).toMatchObject({ code: 12345, kind: "unknown", contract: null });
  expect(decodeSimulationRefusal({ error: "HostError: Error(Auth, InvalidAction)", events: ["invalid"] })).toBeNull();
});
