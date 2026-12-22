import { projectProtection } from "@oriel/sdk/autopilot";
import { describe, expect, it } from "vitest";
import {
  computeProtectPrefill,
  computeSimulatorNavBounds,
  DEFAULT_PROTECT_WARNING_BPS,
  PROTECT_LIQUIDATION_BPS,
  resolveProtectArmingMode,
  summarizeProtectSimulation,
  USDC_UNIT,
  validateArmProtectInput,
} from "./protect-logic";

const REF_SHARES = 1_200_000n * USDC_UNIT;
const REF_DEBT = 1_002_500n * USDC_UNIT;
const REF_BUFFER = 20_000n * USDC_UNIT;

describe("Wave 2 Protect logic and simulator", () => {
  it("reproduces the SDK reference rescue numbers and lands the survival verdict at $0.9000", () => {
    const atWarning = projectProtection({
      shares: REF_SHARES,
      debt: REF_DEBT,
      nav: 9_550_000n,
      warningBps: DEFAULT_PROTECT_WARNING_BPS,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
      buffer: REF_BUFFER,
      perCall: REF_BUFFER,
      dailyCap: REF_BUFFER,
    });
    expect(atWarning.rescueNav).toBe(9_602_490n);
    expect(atWarning.ltvWithoutBps).toBe(8747);
    expect(atWarning.ltvWithBps).toBe(8573);

    // At $0.9000 with 40,000 buffer (matching sol-autopilot reference 89.13% with Protect)
    const atForeclosure = projectProtection({
      shares: REF_SHARES,
      debt: REF_DEBT,
      nav: 9_000_000n,
      warningBps: DEFAULT_PROTECT_WARNING_BPS,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
      buffer: 40_000n * USDC_UNIT,
      perCall: 40_000n * USDC_UNIT,
      dailyCap: 40_000n * USDC_UNIT,
    });
    expect(atForeclosure.ltvWithoutBps).toBe(9282);
    expect(atForeclosure.ltvWithBps).toBe(8912);

    const summary = summarizeProtectSimulation({
      nav: 9_000_000n,
      debt: REF_DEBT,
      buffer: 40_000n * USDC_UNIT,
      projection: atForeclosure,
      warningBps: DEFAULT_PROTECT_WARNING_BPS,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
    });
    expect(summary.verdict).toBe("saved");
    expect(summary.headline).toBe("The same price drop. One loan is lost, one survives.");
    expect(summary.withoutForeclosed).toBe(true);
    expect(summary.withForeclosed).toBe(false);
    expect(summary.totalSpent).toBe(40_000n * USDC_UNIT);
    expect(summary.bufferRemaining).toBe(0n);
  });

  it("plainly reports both loans foreclosed when NAV drops past Protect's limit", () => {
    const deepNav = 8_500_000n;
    const proj = projectProtection({
      shares: REF_SHARES,
      debt: REF_DEBT,
      nav: deepNav,
      warningBps: DEFAULT_PROTECT_WARNING_BPS,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
      buffer: 40_000n * USDC_UNIT,
      perCall: 20_000n * USDC_UNIT,
      dailyCap: 40_000n * USDC_UNIT,
    });

    const summary = summarizeProtectSimulation({
      nav: deepNav,
      debt: REF_DEBT,
      buffer: 40_000n * USDC_UNIT,
      projection: proj,
      warningBps: DEFAULT_PROTECT_WARNING_BPS,
      liquidationBps: PROTECT_LIQUIDATION_BPS,
    });
    expect(summary.verdict).toBe("both-foreclosed");
    expect(summary.withoutForeclosed).toBe(true);
    expect(summary.withForeclosed).toBe(true);
    expect(summary.headline).toContain("Both loans would be foreclosed");
  });

  it("updates liquidationNavWith immediately when buffer changes", () => {
    const small = projectProtection({
      shares: 120_000n * USDC_UNIT,
      debt: 90_225n * USDC_UNIT,
      nav: 8_200_000n,
      warningBps: 8700,
      liquidationBps: 9000,
      buffer: 2_000n * USDC_UNIT,
      perCall: 2_000n * USDC_UNIT,
      dailyCap: 2_000n * USDC_UNIT,
    });
    const larger = projectProtection({
      shares: 120_000n * USDC_UNIT,
      debt: 90_225n * USDC_UNIT,
      nav: 8_200_000n,
      warningBps: 8700,
      liquidationBps: 9000,
      buffer: 6_000n * USDC_UNIT,
      perCall: 3_000n * USDC_UNIT,
      dailyCap: 6_000n * USDC_UNIT,
    });
    expect(larger.liquidationNavWith).toBeLessThan(small.liquidationNavWith);
    expect(larger.ltvWithBps).toBeLessThan(small.ltvWithBps);
  });

  it("places the survival preset strictly between liquidationNavWith and liquidationNavWithout", () => {
    const shares = 120_000n * USDC_UNIT;
    const debt = 90_225n * USDC_UNIT;
    const buffer = 4_000n * USDC_UNIT;
    const bounds = computeSimulatorNavBounds({
      anchoredNav: 10_000_000n,
      shares,
      debt,
      buffer,
      perCall: 2_000n * USDC_UNIT,
      dailyCap: 4_000n * USDC_UNIT,
      warningBps: 8700,
      liquidationBps: 9000,
    });
    const survival = bounds.presets.find((p) => p.id === "survival");
    expect(survival).toBeDefined();
    const proj = projectProtection({
      shares,
      debt,
      nav: survival?.nav ?? 0n,
      warningBps: 8700,
      liquidationBps: 9000,
      buffer,
      perCall: 2_000n * USDC_UNIT,
      dailyCap: 4_000n * USDC_UNIT,
    });
    expect(proj.ltvWithoutBps).toBeGreaterThanOrEqual(9000);
    expect(proj.ltvWithBps).toBeLessThan(9000);
  });

  it("resolves all four arming modes cleanly", () => {
    const enabledPolicy = {
      enabled: true,
      helper: "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ",
      warningBps: 8700,
      buffer: 4_000n * USDC_UNIT,
      perCall: 2_000n * USDC_UNIT,
      dailyCap: 4_000n * USDC_UNIT,
      daySpent: 0n,
    };
    expect(resolveProtectArmingMode({ hasOpenLoan: false, policy: null })).toBe("unarmed-ready");
    expect(resolveProtectArmingMode({ hasOpenLoan: true, policy: null })).toBe("unarmed-locked");
    expect(resolveProtectArmingMode({ hasOpenLoan: false, policy: enabledPolicy })).toBe(
      "armed-editable",
    );
    expect(resolveProtectArmingMode({ hasOpenLoan: true, policy: enabledPolicy })).toBe(
      "armed-locked",
    );
  });

  it("prefills sensible Protect amounts from real Oriel account USDC while preserving idle funds", () => {
    const fromGrant = computeProtectPrefill(6_000n * USDC_UNIT);
    expect(fromGrant.bufferInput).toBe("4000");
    expect(fromGrant.perCallInput).toBe("2000");
    expect(fromGrant.dailyCapInput).toBe("4000");

    const fromSmaller = computeProtectPrefill(1_500n * USDC_UNIT);
    expect(fromSmaller.bufferInput).toBe("1000");
    expect(fromSmaller.perCallInput).toBe("500");
    expect(fromSmaller.dailyCapInput).toBe("1000");

    const fromZero = computeProtectPrefill(0n);
    expect(fromZero.bufferInput).toBe("4000");
  });

  it("validates Protect arming inputs and reports exact missing USDC shortfall", () => {
    const ok = validateArmProtectInput({
      bufferInput: "4000",
      perCallInput: "2000",
      dailyCapInput: "4000",
      warningBps: 8700,
      accountUsdc: 6_000n * USDC_UNIT,
      hasOpenLoan: false,
      checkBalance: true,
    });
    expect(ok.canSubmit).toBe(true);
    if (ok.canSubmit) {
      expect(ok.request.kind).toBe("arm_protect");
      expect(ok.request.buffer).toBe(4_000n * USDC_UNIT);
    }

    const shortfall = validateArmProtectInput({
      bufferInput: "4000",
      perCallInput: "2000",
      dailyCapInput: "4000",
      warningBps: 8700,
      accountUsdc: 1_750_000_000n, // 175 USDC
      hasOpenLoan: false,
      checkBalance: true,
    });
    expect(shortfall.canSubmit).toBe(false);
    if (!shortfall.canSubmit) {
      expect(shortfall.reason).toBe("insufficient-usdc");
      expect(shortfall.shortfall).toBe(38_250_000_000n);
      expect(shortfall.message).toContain("3,825.00 test USDC");
    }

    const badDaily = validateArmProtectInput({
      bufferInput: "4000",
      perCallInput: "3000",
      dailyCapInput: "2000",
      warningBps: 8700,
      accountUsdc: 6_000n * USDC_UNIT,
      hasOpenLoan: false,
      checkBalance: true,
    });
    expect(badDaily.canSubmit).toBe(false);
    if (!badDaily.canSubmit) expect(badDaily.reason).toBe("daily-below-per-call");

    const locked = validateArmProtectInput({
      bufferInput: "4000",
      perCallInput: "2000",
      dailyCapInput: "4000",
      warningBps: 8700,
      accountUsdc: 6_000n * USDC_UNIT,
      hasOpenLoan: true,
      checkBalance: true,
    });
    expect(locked.canSubmit).toBe(false);
    if (!locked.canSubmit) expect(locked.reason).toBe("loan-open");
  });
});
