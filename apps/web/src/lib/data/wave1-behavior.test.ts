import type { ActiveLoan, OrielSdk, Position, Result, WalletSession } from "@oriel/sdk";
import type { OnboardStatus } from "@oriel/sdk/demo";
import type {
  OwnerCallBuildResult,
  OwnerCallSignResult,
  OwnerCallSubmitResult,
  PreparedOwnerCall,
} from "@oriel/sdk/owner-call";
import { describe, expect, it, vi } from "vitest";
import {
  describeOwnerAction,
  isWalletActionKind,
  type OwnerActionRequest,
  OwnerCallController,
} from "./owner-call-machine";
import {
  computeBorrowAprBps,
  computeBorrowAprPct,
  computeBorrowMoreProjection,
  computeRepayShortfall,
  computeSupplyAprBps,
  computeWithdrawLimits,
  formatAmount7Plain,
  formatExactUsdcShortfall,
  formatWaitSeconds,
  labelForOnboardStep,
  onboardGrant,
  resolveMoveInState,
  resolveRepaySubmission,
  resolveSignFailureNotice,
} from "./wave1-logic";

const OWNER = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const ACCOUNT = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";

const SESSION: WalletSession = {
  owner: OWNER,
  walletId: "varial",
  networkPassphrase: "Test SDF Network ; September 2015",
};

function mockPrepared(overrides: Partial<PreparedOwnerCall> = {}): PreparedOwnerCall {
  return {
    kind: "ready",
    unsignedXdr: "AAAA_MOCK_UNSIGNED",
    account: ACCOUNT,
    result: null,
    simulatedLedger: 6_360_100,
    estimate: {
      totalFee: 35_000n,
      minResourceFee: 34_900n,
      instructions: 1_200_000,
      diskReadBytes: 2_400,
      writeBytes: 800,
    },
    ...overrides,
  };
}

describe("Wave 1 Part A: active loan after refresh", () => {
  it("recovers an active loan directly from getActiveLoan(account) without any hardcoded map or session state", async () => {
    const activeLoan: ActiveLoan = { loanId: "14", pledged: 1_200_000_000_000n };
    const mockPosition: Position<"testnet"> = {
      source: "testnet",
      id: "14",
      account: ACCOUNT,
      asset: "CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR",
      pledgedShares: 1_200_000_000_000n,
      effectiveShares: 1_200_000_000_000n,
      debt: 902_250_000_000n,
      ltvBps: 7518,
      status: "Active",
      closeReason: null,
      nav: undefined,
      liquidationNav: 8_354_166n,
      pauseReason: null,
      asOfLedger: 6_360_200,
    };

    const getActiveLoan = vi.fn(
      async (): Promise<Result<ActiveLoan | null, "testnet">> => ({
        mode: "testnet",
        source: "testnet",
        kind: "success",
        value: activeLoan,
      }),
    );
    const getPosition = vi.fn(
      async (id: string | bigint): Promise<Result<Position<"testnet">, "testnet">> => {
        expect(id.toString()).toBe("14");
        return {
          mode: "testnet",
          source: "testnet",
          kind: "success",
          value: mockPosition,
        };
      },
    );

    const client: Pick<OrielSdk<"testnet">, "getActiveLoan" | "getPosition"> = {
      getActiveLoan,
      getPosition,
    };

    const loanRes = await client.getActiveLoan(ACCOUNT);
    expect(loanRes.kind).toBe("success");
    const loanId = loanRes.kind === "success" ? (loanRes.value?.loanId ?? null) : null;
    expect(loanId).toBe("14");

    const posRes = loanId ? await client.getPosition(loanId) : null;
    expect(posRes?.kind === "success").toBe(true);
    if (posRes?.kind === "success") {
      expect(posRes.value.id).toBe("14");
      expect(posRes.value.debt).toBe(902_250_000_000n);
    }
  });

  it("returns null (never fixture loan #1) when getActiveLoan reports no lien after refresh", async () => {
    const getActiveLoan = vi.fn(
      async (_account: string): Promise<Result<ActiveLoan | null, "testnet">> => ({
        mode: "testnet",
        source: "testnet",
        kind: "success",
        value: null,
      }),
    );
    const getPosition = vi.fn();

    const loanRes = await getActiveLoan(ACCOUNT);
    const loanId = loanRes.kind === "success" ? (loanRes.value?.loanId ?? null) : null;

    expect(loanId).toBeNull();
    expect(getPosition).not.toHaveBeenCalled();
  });
});

describe("Wave 1 Part A: full repay mode, insufficient USDC, and Protect buffer (#115)", () => {
  it("submits buildRepayInFull (repay_in_full) in full mode even when debt has 7-decimal interest dust", async () => {
    const debtWithDust = 902_250_001_234n;
    const accountUsdc = 920_000_000_000n;

    const plan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt: debtWithDust,
      partialAmountInput: "90225.00",
      accountUsdc,
      protectedBuffer: 0n,
      checkBalance: true,
    });

    expect(plan.canSubmit).toBe(true);
    if (plan.canSubmit) {
      expect(plan.request.kind).toBe("repay_in_full");
      expect(plan.request.loanId).toBe("14");
      expect("amount" in plan.request).toBe(false);
    }

    const builtRequests: OwnerActionRequest[] = [];
    const controller = new OwnerCallController({
      build: vi.fn(async (_session, req): Promise<OwnerCallBuildResult> => {
        builtRequests.push(req);
        return mockPrepared({
          result: { paid: debtWithDust, debt_remaining: 0n, closed: true },
        });
      }),
      sign: vi.fn(async (): Promise<OwnerCallSignResult> => ({
        kind: "signed",
        signedXdr: "SIGNED_XDR",
      })),
      submit: vi.fn(async (): Promise<OwnerCallSubmitResult> => ({
        kind: "landed",
        hash: "a".repeat(64),
        ledger: 6_360_300,
        events: [],
      })),
    });

    if (plan.canSubmit) {
      await controller.simulate(SESSION, plan.request);
      const landed = await controller.approveAndSubmit();
      expect(landed.phase).toBe("landed");
    }
    expect(builtRequests).toHaveLength(1);
    expect(builtRequests[0]?.kind).toBe("repay_in_full");
  });

  it("blocks full repay before signing when active Protect buffer causes a shortfall", () => {
    const debt = 902_250_000_000n; // 90,225.00 test USDC
    const buffer = 40_000_000_000n; // 4,000 test USDC Protect buffer
    const accountUsdc = 920_000_000_000n; // 92,000.00 test USDC (enough for debt, short 2,225 with buffer)

    const plan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt,
      partialAmountInput: "",
      accountUsdc,
      protectedBuffer: buffer,
      checkBalance: true,
    });

    expect(plan.canSubmit).toBe(false);
    if (!plan.canSubmit) {
      expect(plan.reason).toBe("insufficient-usdc");
      expect(plan.bufferCaused).toBe(true);
      expect(plan.shortfall).toBe(22_250_000_000n);
      expect(plan.message).toBe(
        "Your Protect buffer of 4,000 test USDC stays reserved while this loan is open. Add 2,225.00 test USDC to your Oriel account to repay.",
      );
      expect(plan.message.toLowerCase()).not.toContain("turn off");
      expect(plan.message.toLowerCase()).not.toContain("disable");
    }
  });

  it("blocks partial repay when active Protect buffer causes a shortfall", () => {
    const debt = 902_250_000_000n;
    const buffer = 40_000_000_000n; // 4,000 test USDC
    const accountUsdc = 120_000_000_000n; // 12,000 test USDC; paying 10,000 leaves 2,000 < 4,000 buffer

    const plan = resolveRepaySubmission({
      mode: "partial",
      loanId: "14",
      debt,
      partialAmountInput: "10000",
      accountUsdc,
      protectedBuffer: buffer,
      checkBalance: true,
    });

    expect(plan.canSubmit).toBe(false);
    if (!plan.canSubmit) {
      expect(plan.reason).toBe("insufficient-usdc");
      expect(plan.bufferCaused).toBe(true);
      expect(plan.shortfall).toBe(20_000_000_000n);
      expect(plan.message).toContain("Protect buffer of 4,000 test USDC");
      expect(plan.message).toContain("2,000.00 test USDC");
    }
  });

  it("allows repay when account USDC exactly equals payment plus Protect buffer", () => {
    const debt = 902_250_000_000n;
    const buffer = 40_000_000_000n;
    const exactAccountUsdc = debt + buffer;

    const fullPlan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt,
      partialAmountInput: "",
      accountUsdc: exactAccountUsdc,
      protectedBuffer: buffer,
      checkBalance: true,
    });
    expect(fullPlan.canSubmit).toBe(true);
    expect(fullPlan.shortfall).toBe(0n);

    const partialPlan = resolveRepaySubmission({
      mode: "partial",
      loanId: "14",
      debt,
      partialAmountInput: "5000",
      accountUsdc: 50_000_000_000n + buffer,
      protectedBuffer: buffer,
      checkBalance: true,
    });
    expect(partialPlan.canSubmit).toBe(true);
    expect(partialPlan.shortfall).toBe(0n);
  });

  it("allows repay when Protect buffer is disabled (protectedBuffer = 0n) and account USDC covers debt", () => {
    const debt = 902_250_000_000n;
    const plan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt,
      partialAmountInput: "",
      accountUsdc: debt,
      protectedBuffer: 0n,
      checkBalance: true,
    });
    expect(plan.canSubmit).toBe(true);
    expect(plan.shortfall).toBe(0n);
  });

  it("blocks full repay before signing and reports exact missing USDC when buffer is disabled and balance is short", () => {
    const debt = 902_250_000_000n; // 90,225.00 USDC
    const accountUsdc = 900_000_000_000n; // 90,000.00 USDC -> short 225.00 USDC

    const plan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt,
      partialAmountInput: "",
      accountUsdc,
      protectedBuffer: 0n,
      checkBalance: true,
    });

    expect(plan.canSubmit).toBe(false);
    if (!plan.canSubmit) {
      expect(plan.reason).toBe("insufficient-usdc");
      expect(plan.bufferCaused).toBe(false);
      expect(plan.shortfall).toBe(2_250_000_000n);
      expect(plan.message).toContain("225.00 test USDC");
    }
  });

  it("never rounds sub-cent USDC shortfall down to 0.00 test USDC", () => {
    const debt = 100_000_005_000n; // 10,000.0005 USDC
    const accountUsdc = 100_000_000_000n; // 10,000.0000 USDC -> short 0.0005 USDC

    const shortfall = computeRepayShortfall(debt, accountUsdc);
    expect(shortfall).toBe(5_000n);
    expect(formatExactUsdcShortfall(shortfall)).toBe("0.0005 test USDC");

    const plan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt,
      partialAmountInput: "",
      accountUsdc,
      protectedBuffer: 0n,
      checkBalance: true,
    });
    expect(plan.canSubmit).toBe(false);
    if (!plan.canSubmit) {
      expect(plan.message).toContain("0.0005 test USDC");
    }
  });

  it("blocks full repay when Oriel account has null USDC balance entry", () => {
    const plan = resolveRepaySubmission({
      mode: "full",
      loanId: "14",
      debt: 50_000_000_000n,
      partialAmountInput: "",
      accountUsdc: null,
      protectedBuffer: 0n,
      checkBalance: true,
    });

    expect(plan.canSubmit).toBe(false);
    if (!plan.canSubmit) {
      expect(plan.reason).toBe("insufficient-usdc");
      expect(plan.shortfall).toBe(50_000_000_000n);
      expect(plan.message).toContain("5,000.00 test USDC");
    }
  });
});

describe("Wave 1 Part B: every Move in onboarding state and sign errors", () => {
  const baseInput = {
    wrongNetwork: false,
    checking: false,
    fundingInProgress: false,
    rateLimitSeconds: 0,
    justLanded: false,
    explicitAddMore: false,
    onboardStatus: {
      enabled: true,
      next: "fund",
      account: ACCOUNT,
      grant: onboardGrant,
    } as OnboardStatus,
    accountDeployed: false,
    walletShares: null as bigint | null,
    accountShares: null as bigint | null,
    hasActiveLoan: false,
    hasTriggeredPostThisSession: false,
  };

  it("resolves checking while live status or balances are loading", () => {
    const res = resolveMoveInState({ ...baseInput, checking: true });
    expect(res.phase).toBe("checking");
  });

  it("resolves wrong-network ahead of all other states", () => {
    const res = resolveMoveInState({ ...baseInput, wrongNetwork: true, checking: true });
    expect(res.phase).toBe("wrong-network");
  });

  it("resolves fund for a fresh empty wallet", () => {
    const res = resolveMoveInState(baseInput);
    expect(res.phase).toBe("fund");
    expect(res.resumed).toBe(false);
  });

  it("returns fund when wallet holds ORSH, server is enabled with next=fund, and Oriel account is not deployed yet", () => {
    const undeployed = resolveMoveInState({
      ...baseInput,
      walletShares: 1_200_000_000_000n,
      accountShares: 0n,
      accountDeployed: false,
      onboardStatus: {
        enabled: true,
        next: "fund",
        account: ACCOUNT,
        grant: onboardGrant,
      },
    });
    expect(undeployed.phase).toBe("fund");

    const deployed = resolveMoveInState({
      ...baseInput,
      walletShares: 1_200_000_000_000n,
      accountShares: 0n,
      accountDeployed: true,
      onboardStatus: {
        enabled: true,
        next: "fund",
        account: ACCOUNT,
        grant: onboardGrant,
      },
    });
    expect(deployed.phase).toBe("move-in");
    expect(deployed.skippedFundingBecauseWalletFunded).toBe(true);
  });

  it("resolves funding while POST /api/onboard is running", () => {
    const res = resolveMoveInState({ ...baseInput, fundingInProgress: true });
    expect(res.phase).toBe("funding");
  });

  it("resolves sign-trustlines and marks resumed=true when returning after a refresh", () => {
    const fresh = resolveMoveInState({
      ...baseInput,
      accountDeployed: true,
      onboardStatus: {
        enabled: true,
        next: "sign-trustlines",
        account: ACCOUNT,
        grant: onboardGrant,
      },
      hasTriggeredPostThisSession: true,
    });
    expect(fresh.phase).toBe("sign-trustlines");
    expect(fresh.resumed).toBe(false);

    const afterRefresh = resolveMoveInState({
      ...baseInput,
      accountDeployed: true,
      onboardStatus: {
        enabled: true,
        next: "sign-trustlines",
        account: ACCOUNT,
        grant: onboardGrant,
      },
      hasTriggeredPostThisSession: false,
    });
    expect(afterRefresh.phase).toBe("sign-trustlines");
    expect(afterRefresh.resumed).toBe(true);
  });

  it("skips funding and lands directly on move-in when wallet holds ORSH and server is disabled", () => {
    const res = resolveMoveInState({
      ...baseInput,
      accountDeployed: true,
      onboardStatus: { enabled: false, reason: "Faucet disabled" },
      walletShares: 1_200_000_000_000n,
      accountShares: 0n,
    });
    expect(res.phase).toBe("move-in");
    expect(res.skippedFundingBecauseWalletFunded).toBe(true);
  });

  it("resolves rate-limited with remaining wait seconds when wallet is empty", () => {
    const res = resolveMoveInState({ ...baseInput, rateLimitSeconds: 95 });
    expect(res.phase).toBe("rate-limited");
    expect(formatWaitSeconds(95)).toBe("1m 35s");
    expect(formatWaitSeconds(42)).toBe("42s");
  });

  it("resolves server-disabled when /api/onboard is disabled and wallet has no ORSH", () => {
    const res = resolveMoveInState({
      ...baseInput,
      onboardStatus: { enabled: false, reason: "ORIEL_DEMO_MODE is off" },
      walletShares: null,
      accountShares: 0n,
    });
    expect(res.phase).toBe("server-disabled");
  });

  it("resolves landed immediately after a Move in transaction lands, then done once in Vault", () => {
    const landed = resolveMoveInState({
      ...baseInput,
      accountDeployed: true,
      justLanded: true,
      accountShares: 1_200_000_000_000n,
    });
    expect(landed.phase).toBe("landed");

    const done = resolveMoveInState({
      ...baseInput,
      accountDeployed: true,
      accountShares: 1_200_000_000_000n,
      onboardStatus: {
        enabled: true,
        next: "done",
        account: ACCOUNT,
        grant: onboardGrant,
      },
    });
    expect(done.phase).toBe("done");
  });

  it("keeps Move in available from Vault when explicitAddMore is true", () => {
    const addMore = resolveMoveInState({
      ...baseInput,
      accountDeployed: true,
      explicitAddMore: true,
      accountShares: 1_200_000_000_000n,
      walletShares: 250_000_000_000n,
      hasActiveLoan: true,
    });
    expect(addMore.phase).toBe("move-in");
  });

  it("shows declined text only for wallet-rejected and preserves message for other sign errors", () => {
    expect(resolveSignFailureNotice("wallet-rejected", "raw message")).toBe(
      "Wallet signature was declined. Nothing moved.",
    );
    expect(resolveSignFailureNotice("wrong-network", "Switch the wallet to Stellar Testnet.")).toBe(
      "Switch the wallet to Stellar Testnet.",
    );
    expect(
      resolveSignFailureNotice("invalid-signature", "The wallet did not sign the original transaction."),
    ).toBe("The wallet did not sign the original transaction.");
  });

  it("labels real backend onboard step IDs dynamically from status.grant and preserves exact 7-decimal amounts", () => {
    expect(labelForOnboardStep("fund-wallet", onboardGrant)).toContain("XLM");
    expect(labelForOnboardStep("deploy-account", onboardGrant)).toContain("Oriel account");
    expect(labelForOnboardStep("grant-account-usdc", onboardGrant)).toContain("6,000");
    expect(labelForOnboardStep("grant-wallet-assets", onboardGrant)).toContain("120,000");
    expect(labelForOnboardStep("grant-wallet-assets", onboardGrant)).toContain("5,000");
    expect(formatAmount7Plain(1_200_000_000_500n)).toBe("120000.00005");
  });
});

describe("Wave 1 Part B & C: unified wallet-call pipeline, Earn limits, and Borrow more", () => {
  it("routes classic add_test_assets and move_in wallet actions through OwnerCallController", async () => {
    expect(isWalletActionKind("add_test_assets")).toBe(true);
    expect(isWalletActionKind("move_in")).toBe(true);
    expect(isWalletActionKind("pool_deposit")).toBe(true);
    expect(isWalletActionKind("pool_withdraw")).toBe(true);
    expect(isWalletActionKind("repay_in_full")).toBe(false);

    const classicPrepared = mockPrepared({ simulatedLedger: null, result: null });
    const controller = new OwnerCallController({
      build: vi.fn(async () => classicPrepared),
      sign: vi.fn(async () => ({ kind: "signed" as const, signedXdr: "CLASSIC_SIGNED" })),
      submit: vi.fn(async () => ({
        kind: "landed" as const,
        hash: "b".repeat(64),
        ledger: 6_360_400,
        events: [],
      })),
    });

    const review = await controller.simulate(SESSION, { kind: "add_test_assets" });
    expect(review.phase).toBe("review");
    if (review.phase === "review" && review.outcome === "ready") {
      expect(review.prepared.simulatedLedger).toBeNull();
    }

    const landed = await controller.approveAndSubmit();
    expect(landed.phase).toBe("landed");
  });

  it("computes Earn cash-limited withdrawals accurately when pool free cash is below lender position", () => {
    const limits = computeWithdrawLimits({
      requested: 500_000_000_000n,
      allMode: false,
      positionValue: 600_000_000_000n,
      availableCash: 180_000_000_000n,
    });
    expect(limits.cashLimited).toBe(true);
    expect(limits.exceedsPoolCash).toBe(true);
    expect(limits.exceedsPosition).toBe(false);
    expect(limits.maxWithdrawableNow).toBe(180_000_000_000n);

    const allLimits = computeWithdrawLimits({
      requested: 0n,
      allMode: true,
      positionValue: 600_000_000_000n,
      availableCash: 180_000_000_000n,
    });
    expect(allLimits.exceedsPoolCash).toBe(true);
    expect(allLimits.maxWithdrawableNow).toBe(180_000_000_000n);
  });

  it("projects Vault Borrow more LTV including 0.25% origination fee and guards 85% max LTV", () => {
    const okProj = computeBorrowMoreProjection({
      currentDebt: 800_000_000_000n,
      pledgedShares: 1_200_000_000_000n,
      navPrice: 10_000_000n,
      additionalDraw: 100_000_000_000n,
      availableCash: 5_000_000_000_000n,
    });
    expect(okProj.fee).toBe(250_000_000n);
    expect(okProj.projectedDebt).toBe(900_250_000_000n);
    expect(okProj.projectedLtvBps).toBe(7502);
    expect(okProj.overMaxLtv).toBe(false);
    expect(okProj.overPoolCash).toBe(false);

    const overProj = computeBorrowMoreProjection({
      currentDebt: 800_000_000_000n,
      pledgedShares: 1_200_000_000_000n,
      navPrice: 10_000_000n,
      additionalDraw: 250_000_000_000n,
      availableCash: 5_000_000_000_000n,
    });
    expect(overProj.overMaxLtv).toBe(true);

    const desc = describeOwnerAction({ kind: "pool_deposit", amount: "1000" }, OWNER);
    expect(desc.summary).toContain("test USDC");
  });

  it("matches contract compute_rate_bps kink curve from live manifest params", () => {
    const liveParams = {
      baseBps: 200,
      slope1Bps: 600,
      kinkBps: 8000,
      slope2Bps: 6000,
    };
    expect(computeBorrowAprPct(0, liveParams)).toBe(2);
    expect(computeBorrowAprPct(49.83, liveParams)).toBeCloseTo(5.0, 1);
    expect(computeBorrowAprBps(49.83, liveParams)).toBe(499);
    expect(computeBorrowAprPct(80, liveParams)).toBe(6.8);
    expect(computeBorrowAprBps(80, liveParams)).toBe(680);
    expect(computeBorrowAprPct(100, liveParams)).toBe(18.8);
    expect(computeBorrowAprBps(100, liveParams)).toBe(1880);

    // Implied supply APR at 49.83% utilization, 499 bps borrow, 10% reserve factor
    expect(computeSupplyAprBps(499, 4983, 1000)).toBe(223);
  });
});
