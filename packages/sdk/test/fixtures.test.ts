import { expect, it } from "vitest";
import manifest from "../../../deployments/testnet.json" with { type: "json" };
import receipts from "../../../deployments/testnet-demo-receipts.json" with { type: "json" };
import { fixturePool, fixtureScenario } from "../src/fixtures.js";
import { createOrielClient, decodeSimulationRefusal, deriveOrielAddress, formatAmount7, formatBps, formatNav7, loadManifest, parseAmount7 } from "../src/index.js";
import lienSimulation from "./fixtures/lien-active-2026-12-19.json" with { type: "json" };

it("replays all recorded demo beats in order without live transaction evidence", () => {
  expect(fixtureScenario.steps).toHaveLength(12);
  expect(fixtureScenario.source).toBe("fixture");
  expect(fixtureScenario.historical).toBe(true);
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
  expect(pledgedRefusal.refusal).toEqual({ ...decodeSimulationRefusal({ events: lienSimulation.events }), source: "fixture" });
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
  await expect(active.poolState()).resolves.toEqual({ kind: "success", mode: "fixture", source: "fixture", value: fixturePool });
  await expect(active.getPosition("1")).resolves.toMatchObject({ mode: "fixture", source: "fixture", kind: "success", value: { source: "fixture", status: "Active" } });
  const closed = createOrielClient({ mode: "fixture", step: "B09" });
  await expect(closed.getHealth("1")).resolves.toMatchObject({ kind: "success", value: { source: "fixture", status: "Closed", nav: undefined } });
  await expect(closed.getPosition("2")).resolves.toMatchObject({ source: "fixture", kind: "failed", reason: "not-in-fixture" });
});

it("reconciles pool cash, principal, reserve and rates across the receipt beats", async () => {
  const [deposit, , , , , opened, ...later] = fixtureScenario.steps;
  expect(deposit.pool).toMatchObject({
    cash: 20_000_000_000_000n, availableCash: 20_000_000_000_000n, borrows: 0n,
    reserves: 0n, utilizationBps: 0, aprBps: 200, asOfLedger: 6316881,
  });
  expect(opened.pool).toMatchObject({
    cash: 10_000_000_000_000n, availableCash: 9_975_000_000_000n,
    borrows: 10_000_000_000_000n, reserves: 25_000_000_000n, utilizationBps: 5000, aprBps: 500,
  });
  for (const step of [opened, ...later.slice(0, 4)]) {
    const { cash, borrows, utilizationBps } = step.pool;
    expect(borrows).toBe(opened.drawn);
    expect(utilizationBps).toBe(Number(borrows * 10_000n / (cash + borrows)));
  }
  const [closed, movedOut] = later.slice(4);
  expect(closed.pool).toMatchObject({
    cash: 20_125_250_884_708n, borrows: 0n, reserves: 125_250_096_355n,
    lpShareSupply: deposit.pool.lpShareSupply, utilizationBps: 0, aprBps: 200, asOfLedger: 6316900,
  });
  expect(movedOut.pool).toEqual({ ...closed.pool, asOfLedger: 6316902 });
  for (const step of fixtureScenario.steps) {
    await expect(createOrielClient({ mode: "fixture", step: step.id }).poolState()).resolves.toMatchObject({
      kind: "success", value: step.pool,
    });
  }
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
