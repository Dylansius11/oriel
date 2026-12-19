import { expect, it } from "vitest";
import manifest from "../../../deployments/testnet.json" with { type: "json" };
import receipts from "../../../deployments/testnet-demo-receipts.json" with { type: "json" };
import { fixtureScenario } from "../src/fixtures.js";
import { createOrielClient, deriveOrielAddress, formatAmount7, formatBps, formatNav7, loadManifest, parseAmount7 } from "../src/index.js";

it("replays all recorded demo beats in order without live transaction evidence", () => {
  expect(fixtureScenario.steps).toHaveLength(12);
  expect(fixtureScenario.source).toBe("fixture");
  for (const [index, step] of fixtureScenario.steps.entries()) {
    const beat = receipts.beats[index];
    expect(step).toMatchObject({ source: "fixture", id: beat.beatId, action: beat.action, stage: beat.stage });
    expect(step.values).toEqual({ ...beat.values, source: "fixture" });
    expect(step.nav.source).toBe("fixture");
    expect(step).not.toHaveProperty("txHash");
    expect(step).not.toHaveProperty("explorerUrl");
  }
});

it("carries the exact borrow, stress refusal, override and foreclosure amounts", () => {
  const [, , , , , opened, pledgedRefusal, warning, shockRefusal, shock, closed, moveOut] = fixtureScenario.steps;
  expect(opened.drawn).toBe(10_000_000_000_000n);
  expect(opened.position).toMatchObject({
    source: "fixture", pledgedShares: 12_000_000_000_000n, debt: 10_025_000_000_000n,
    ltvBps: 8354, status: "Active", closeReason: null, nav: { price: 10_000_000n, timestamp: 1797607950n },
  });
  expect(pledgedRefusal.refusal).toMatchObject({ code: 100, name: "LienActive" });
  expect(warning.position).toMatchObject({ status: "AtRisk", ltvBps: 8747, nav: { price: 9_550_000n, timestamp: 1797608120n } });
  expect(shockRefusal.attemptedNav).toBe(9_000_000n);
  expect(shockRefusal.refusal).toMatchObject({ code: 401, name: "StepTooLarge" });
  expect(shockRefusal.position).toBe(warning.position);
  expect(shock).toMatchObject({
    values: { overrideStep: "true" },
    position: { status: "Foreclosable", ltvBps: 9282, nav: { price: 9_000_000n, timestamp: 1797608130n } },
  });
  expect(closed.position).toMatchObject({ status: "Foreclosed", closeReason: "Foreclosed", debt: 0n, nav: undefined });
  expect(closed.foreclosure).toEqual({
    source: "fixture", loanId: "1", sharesSold: 11_598_225_526_585n, sharesUnsold: 401_774_473_415n,
    proceeds: 10_125_250_884_708n, feeCollected: 100_250_008_760n, badDebt: 0n,
  });
  expect(BigInt(moveOut.values.amount ?? "")).toBe(closed.foreclosure?.sharesUnsold);
});

it("selects an explicit local snapshot and labels successful and absent reads", async () => {
  const active = createOrielClient({ mode: "fixture" });
  expect(active.fixtureScenario).toBe(fixtureScenario);
  await expect(active.getPosition("1")).resolves.toMatchObject({ mode: "fixture", source: "fixture", kind: "success", value: { source: "fixture", status: "Active" } });
  await expect(active.poolState()).resolves.toMatchObject({ kind: "success", value: { source: "fixture", cash: 20_000_000_000_000n } });
  const closed = createOrielClient({ mode: "fixture", step: "B09" });
  await expect(closed.getHealth("1")).resolves.toMatchObject({ kind: "success", value: { source: "fixture", status: "Closed", nav: undefined } });
  await expect(closed.getPosition("2")).resolves.toMatchObject({ source: "fixture", kind: "failed", reason: "not-in-fixture" });
});

it("derives the same Alice Oriel account as the observed factory deployment", () => {
  const deployment = loadManifest(manifest);
  expect(deriveOrielAddress(deployment.roles.alice, deployment)).toBe(receipts.aliceOrielAccount);
  expect(() => deriveOrielAddress(receipts.aliceOrielAccount, deployment)).toThrow(RangeError);
});

it("formats exact decimal units and percentages with no number round-trip", () => {
  expect(formatAmount7(12_000_000_000_000n)).toBe("1200000");
  expect(formatAmount7(11_598_225_526_585n)).toBe("1159822.5526585");
  expect(formatAmount7(-1n)).toBe("-0.0000001");
  expect(formatNav7(9_550_000n)).toBe("0.955");
  expect(formatBps(8354)).toBe("83.54%");
  const maxI128 = (1n << 127n) - 1n;
  expect(parseAmount7(formatAmount7(maxI128))).toBe(maxI128);
  expect(() => parseAmount7(formatAmount7(maxI128 + 1n))).toThrow(RangeError);
  expect(() => parseAmount7("1.00000001")).toThrow(RangeError);
  expect(() => parseAmount7("1e3")).toThrow(RangeError);
});
